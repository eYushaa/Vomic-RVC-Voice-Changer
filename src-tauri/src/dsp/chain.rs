//! The processing chain + seamless effect switching.
//!
//! [`Chain`] is an ordered list of processors with per-node enable and mix.
//! [`ChainEngine`] owns the *active* chain plus the *previous* one and
//! crossfades between them over a short window (~50 ms) whenever a new chain
//! is queued. Because both chains run for the duration of the fade and their
//! outputs are linearly mixed, switching effect voices is click- and pop-free —
//! the core UX requirement.
//!
//! All buffers are allocated when the engine is built / when a chain is built;
//! [`ChainEngine::process`] never allocates.

use super::presets::make_processor;
use super::Processor;
use crate::error::Result;
use crate::types::{ChainModule, ProcessorKind};

/// Default crossfade length in milliseconds.
pub const CROSSFADE_MS: f32 = 50.0;

struct ChainLink {
    id: String,
    kind: ProcessorKind,
    enabled: bool,
    /// Node-level wet amount (0..1) applied on top of the processor's own mix.
    mix: f32,
    processor: Box<dyn Processor>,
    /// Parameters that intensity *morphs* toward a neutral value instead of
    /// wet/dry blending: `(param id, user value, neutral value)`.
    morph: Vec<(String, f32, f32)>,
}

/// How intensity acts on a node.
///
/// Blending a pitch-shifted (or EQ'd) signal with the dry one does not give
/// "half the effect" — it gives comb filtering / a chorus of two voices. For
/// those nodes intensity instead scales the parameter itself toward neutral,
/// so 50 % on a +6 st shift is a clean +3 st. Time-based and colour effects
/// (reverb, delay, modulation, distortion, …) keep a true wet/dry blend, and
/// the safety limiter always runs at full strength.
#[derive(Clone, Copy, PartialEq)]
enum IntensityMode {
    Morph,
    Blend,
    Fixed,
}

fn intensity_mode(kind: ProcessorKind) -> IntensityMode {
    match kind {
        ProcessorKind::PitchShift
        | ProcessorKind::FormantShift
        | ProcessorKind::PeakingEq
        | ProcessorKind::LowShelf
        | ProcessorKind::HighShelf
        | ProcessorKind::Denoise
        | ProcessorKind::Compressor => IntensityMode::Morph,
        ProcessorKind::Limiter => IntensityMode::Fixed,
        _ => IntensityMode::Blend,
    }
}

/// Neutral ("effect off") value of a morphable parameter, if it has one.
fn neutral_of(kind: ProcessorKind, param: &str) -> Option<f32> {
    match (kind, param) {
        (ProcessorKind::PitchShift, "semitones")
        | (ProcessorKind::PitchShift, "detune")
        | (ProcessorKind::PitchShift, "sub") => Some(0.0),
        (ProcessorKind::PitchShift, "formant") => Some(1.0),
        (ProcessorKind::FormantShift, "ratio") => Some(1.0),
        (ProcessorKind::Denoise, "amount") => Some(0.0),
        (ProcessorKind::PeakingEq | ProcessorKind::LowShelf | ProcessorKind::HighShelf, "gain") => {
            Some(0.0)
        }
        (ProcessorKind::Compressor, "ratio") => Some(1.0),
        (ProcessorKind::Compressor, "makeup") => Some(0.0),
        _ => None,
    }
}

impl ChainLink {
    fn apply_morph(&mut self, intensity: f32) {
        for (id, value, neutral) in &self.morph {
            let v = *neutral + (*value - *neutral) * intensity;
            self.processor.set_param(id, v);
        }
    }
}

/// An ordered processing chain.
pub struct Chain {
    links: Vec<ChainLink>,
    block: usize,
    scratch: Vec<f32>,
    /// Intensity the morph parameters were last applied at.
    applied_intensity: f32,
    /// The noise is filtered out before the chain already.
    noise_free: bool,
}

impl Chain {
    /// Build a chain from parsed modules. `prepare` is called on every node.
    pub fn build(modules: &[ChainModule], sample_rate: f32, max_block: usize) -> Result<Self> {
        let block = max_block.max(1);
        let mut links = Vec::with_capacity(modules.len());
        for m in modules {
            let processor = make_processor(m.kind, m, sample_rate, block)?;
            let morph = if intensity_mode(m.kind) == IntensityMode::Morph {
                m.params
                    .iter()
                    .filter_map(|p| neutral_of(m.kind, &p.id).map(|n| (p.id.clone(), p.value, n)))
                    .collect()
            } else {
                Vec::new()
            };
            links.push(ChainLink {
                id: m.id.clone(),
                kind: m.kind,
                enabled: m.enabled,
                mix: m.mix.unwrap_or(1.0).clamp(0.0, 1.0),
                processor,
                morph,
            });
        }
        Ok(Self {
            links,
            block,
            scratch: vec![0.0; block],
            // forces the first `process` to apply the real intensity
            applied_intensity: -1.0,
            noise_free: false,
        })
    }

    pub fn is_empty(&self) -> bool {
        self.links.is_empty()
    }

    pub fn len(&self) -> usize {
        self.links.len()
    }

    /// Process a mono block through the chain in order.
    ///
    /// `intensity` (0..1) globally scales each node's wet amount; 0 makes the
    /// chain a pure dry passthrough. Disabled nodes contribute their input.
    pub fn process(&mut self, buf: &mut [f32], intensity: f32) {
        let n = buf.len().min(self.block).min(self.scratch.len());
        if n == 0 {
            return;
        }
        let intensity = intensity.clamp(0.0, 1.0);
        if (intensity - self.applied_intensity).abs() > 1e-4 {
            for link in &mut self.links {
                link.apply_morph(intensity);
            }
            self.applied_intensity = intensity;
        }
        for link in &mut self.links {
            if !link.enabled || (self.noise_free && link.kind == ProcessorKind::Denoise) {
                continue;
            }
            let mode = intensity_mode(link.kind);
            // A fully morphed-out node is exactly neutral: skip the work.
            if mode == IntensityMode::Morph && intensity <= 0.0 {
                continue;
            }
            // stash the dry signal for the node-level mix
            self.scratch[..n].copy_from_slice(&buf[..n]);
            link.processor.process(&mut buf[..n]);
            let wet = match mode {
                IntensityMode::Blend => link.mix * intensity,
                IntensityMode::Morph | IntensityMode::Fixed => link.mix,
            }
            .clamp(0.0, 1.0);
            if wet >= 1.0 {
                continue;
            }
            let dry = 1.0 - wet;
            for i in 0..n {
                buf[i] = self.scratch[i] * dry + buf[i] * wet;
            }
        }
    }

    /// How strong a noise filter the chain contains, if any.
    fn noise_amount(&self) -> Option<f32> {
        let link = self.links.iter().find(|l| l.enabled && l.kind == ProcessorKind::Denoise)?;
        let (_, amount, _) = link.morph.iter().find(|(id, ..)| id == "amount")?;
        Some(amount * self.applied_intensity.max(0.0))
    }

    /// Live-update a single parameter by module id.
    pub fn set_param(&mut self, module_id: &str, param_id: &str, value: f32) {
        let intensity = self.applied_intensity.max(0.0);
        for link in &mut self.links {
            if link.id != module_id {
                continue;
            }
            if let Some(entry) = link.morph.iter_mut().find(|(id, _, _)| id == param_id) {
                entry.1 = value;
                let v = entry.2 + (value - entry.2) * intensity;
                link.processor.set_param(param_id, v);
            } else {
                link.processor.set_param(param_id, value);
            }
        }
    }

    /// Enable/disable a node by module id.
    pub fn set_enabled(&mut self, module_id: &str, enabled: bool) {
        for link in &mut self.links {
            if link.id == module_id {
                link.enabled = enabled;
            }
        }
    }

    /// Set a node's wet mix by module id.
    pub fn set_mix(&mut self, module_id: &str, mix: f32) {
        for link in &mut self.links {
            if link.id == module_id {
                link.mix = mix.clamp(0.0, 1.0);
            }
        }
    }
}

/// Owns the active chain and crossfades to newly-queued chains.
pub struct ChainEngine {
    active: Option<Chain>,
    previous: Option<Chain>,
    pending_json: Option<String>,
    pending_intensity: Option<f32>,
    fade: f32,
    fade_inc: f32,
    sample_rate: f32,
    max_block: usize,
    intensity: f32,
    scratch: Vec<f32>,
    /// Set after the first successful swap.
    switching: bool,
}

impl ChainEngine {
    pub fn new(sample_rate: f32, max_block: usize) -> Self {
        let block = max_block.max(1);
        let fade_samples = ((CROSSFADE_MS / 1000.0) * sample_rate).max(1.0);
        Self {
            active: None,
            previous: None,
            pending_json: None,
            pending_intensity: None,
            fade: 1.0,
            fade_inc: 1.0 / fade_samples,
            sample_rate,
            max_block: block,
            intensity: 1.0,
            scratch: vec![0.0; block],
            switching: false,
        }
    }

    pub fn set_sample_rate(&mut self, sample_rate: f32, max_block: usize) {
        self.sample_rate = sample_rate;
        self.max_block = max_block.max(1);
        let fade_samples = ((CROSSFADE_MS / 1000.0) * sample_rate).max(1.0);
        self.fade_inc = 1.0 / fade_samples;
        self.scratch = vec![0.0; self.max_block];
        self.active = None;
        self.previous = None;
    }

    /// Queue a new chain (parsed from JSON) for a crossfaded swap.
    pub fn queue_json(&mut self, chain_json: &str, intensity: f32) {
        self.pending_json = Some(chain_json.to_string());
        self.pending_intensity = Some(intensity);
    }

    /// True while a crossfade is in progress.
    pub fn is_switching(&self) -> bool {
        self.switching
    }

    /// Update intensity on the live chain without a swap.
    pub fn set_intensity(&mut self, intensity: f32) {
        self.intensity = intensity.clamp(0.0, 1.0);
    }

    /// Apply a parameter change to the active chain.
    pub fn set_param(&mut self, module_id: &str, param_id: &str, value: f32) {
        if let Some(a) = &mut self.active {
            a.set_param(module_id, param_id, value);
        }
    }

    pub fn set_enabled(&mut self, module_id: &str, enabled: bool) {
        if let Some(a) = &mut self.active {
            a.set_enabled(module_id, enabled);
        }
        if let Some(p) = &mut self.previous {
            p.set_enabled(module_id, enabled);
        }
    }

    /// How strong a noise filter the active chain contains, if any.
    pub fn noise_amount(&self) -> Option<f32> {
        self.active.as_ref()?.noise_amount()
    }

    /// Leave out the chain's noise filters: the noise is gone already.
    pub fn set_noise_free(&mut self, noise_free: bool) {
        for chain in [&mut self.active, &mut self.previous].into_iter().flatten() {
            chain.noise_free = noise_free;
        }
    }

    fn build_pending(&mut self) -> Result<Option<Chain>> {
        let (json, intensity) = match (self.pending_json.take(), self.pending_intensity.take()) {
            (Some(j), Some(i)) => (j, i),
            _ => return Ok(None),
        };
        self.intensity = intensity.clamp(0.0, 1.0);
        let modules: Vec<ChainModule> = if json.trim().is_empty() {
            Vec::new()
        } else {
            serde_json::from_str(&json)?
        };
        Ok(Some(Chain::build(&modules, self.sample_rate, self.max_block)?))
    }

    /// Process a mono block, crossfading between the previous and active chain.
    pub fn process(&mut self, buf: &mut [f32]) {
        // Install a newly-built chain on a block boundary so the swap is atomic.
        if let Some(built) = self.build_pending().unwrap_or(None) {
            // An empty chain ("No Effect") is faded from like any other: the
            // voice was heard through it, and a sudden change would click.
            self.previous = self.active.take();
            self.active = Some(built);
            self.fade = if self.previous.is_some() { 0.0 } else { 1.0 };
            self.switching = self.previous.is_some();
        }

        let n = buf.len().min(self.max_block).min(self.scratch.len());
        if n == 0 {
            return;
        }

        if self.previous.is_none() || self.fade >= 1.0 {
            // steady state: only the active chain runs
            if let Some(a) = &mut self.active {
                a.process(buf, self.intensity);
            }
            self.switching = false;
            return;
        }

        // crossfade: run both chains and mix
        self.scratch[..n].copy_from_slice(&buf[..n]);
        if let Some(p) = &mut self.previous {
            p.process(&mut buf[..n], self.intensity);
        }
        if let Some(a) = &mut self.active {
            a.process(&mut self.scratch[..n], self.intensity);
        }
        for i in 0..n {
            let t = self.fade;
            buf[i] = buf[i] * (1.0 - t) + self.scratch[i] * t;
            self.fade = (self.fade + self.fade_inc).min(1.0);
        }
        if self.fade >= 1.0 {
            self.previous = None;
            self.switching = false;
        }
    }

    /// Clear all state (e.g. on stop).
    pub fn reset(&mut self) {
        if let Some(a) = &mut self.active {
            // reset nodes via a no-op process boundary is not sufficient;
            // rebuild next queue. Drop references instead.
            let _ = a;
        }
        self.active = None;
        self.previous = None;
        self.fade = 1.0;
        self.switching = false;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{ModuleParam, ProcessorKind};

    fn gain_module() -> ChainModule {
        ChainModule {
            kind: ProcessorKind::Limiter,
            id: "lim".into(),
            label: "Limiter".into(),
            enabled: true,
            mix: Some(1.0),
            params: vec![ModuleParam {
                id: "ceiling".into(),
                label: "Ceiling".into(),
                unit: Some("dB".into()),
                min: -12.0,
                max: 0.0,
                step: 0.1,
                value: -1.0,
                options: None,
                compact: None,
                smoothing_ms: None,
            }],
        }
    }

    #[test]
    fn chain_builds_and_processes() {
        let modules = vec![gain_module()];
        let mut chain = Chain::build(&modules, 48000.0, 256).unwrap();
        let mut buf = vec![0.5f32; 256];
        chain.process(&mut buf, 1.0);
        assert!(buf.iter().all(|v| v.is_finite()));
    }

    #[test]
    fn empty_chain_is_passthrough() {
        let mut chain = Chain::build(&[], 48000.0, 256).unwrap();
        let mut buf = vec![0.3f32; 128];
        chain.process(&mut buf, 1.0);
        assert!((buf[0] - 0.3).abs() < 1e-6);
    }

    #[test]
    fn no_effect_changes_nothing_and_is_left_without_a_click() {
        let mut eng = ChainEngine::new(48000.0, 256);
        eng.queue_json("[]", 1.0);
        for k in 0..40 {
            let voice: Vec<f32> = (0..256).map(|i| ((k * 256 + i) as f32 * 0.07).sin()).collect();
            let mut buf = voice.clone();
            eng.process(&mut buf);
            assert_eq!(buf, voice);
        }

        // The limiter starts with silence in its look-ahead.
        eng.queue_json(&serde_json::to_string(&[gain_module()]).unwrap(), 1.0);
        let mut last = 0.5f32;
        for _ in 0..20 {
            let mut buf = vec![0.5f32; 256];
            eng.process(&mut buf);
            for v in buf {
                assert!((v - last).abs() < 0.05, "{last} {v}");
                last = v;
            }
        }
    }

    #[test]
    fn crossfade_is_continuous() {
        // Engine starts dry, then crossfades to a limiter chain. The limiter
        // has a ~2 ms look-ahead delay, so we prime the pipeline with a few
        // blocks (DC 0.5) *before* measuring, ensuring the delay line is full.
        let mut eng = ChainEngine::new(48000.0, 256);
        let modules = vec![gain_module()];
        let json = serde_json::to_string(&modules).unwrap();
        eng.queue_json(&json, 1.0);

        // prime: let the look-ahead line and the crossfade fully settle
        for _ in 0..12 {
            let mut buf = vec![0.5f32; 256];
            eng.process(&mut buf);
        }
        assert!(!eng.is_switching(), "crossfade should have completed");

        // now measure continuity of a steady DC stream
        let mut prev_last = 0.5f32;
        let mut max_jump = 0.0f32;
        for _ in 0..20 {
            let mut buf = vec![0.5f32; 256];
            eng.process(&mut buf);
            for v in buf.iter() {
                max_jump = max_jump.max((v - prev_last).abs());
                prev_last = *v;
            }
        }
        // DC through a limiter with ceiling -1 dB (0.891 > 0.5) passes intact.
        assert!(max_jump < 0.05, "jump {max_jump}");
    }

    fn pitch_module(semitones: f32) -> ChainModule {
        ChainModule {
            kind: ProcessorKind::PitchShift,
            id: "pitch".into(),
            label: "Pitch".into(),
            enabled: true,
            mix: Some(1.0),
            params: vec![ModuleParam {
                id: "semitones".into(),
                label: "Shift".into(),
                unit: Some("st".into()),
                min: -12.0,
                max: 12.0,
                step: 0.1,
                value: semitones,
                options: None,
                compact: None,
                smoothing_ms: None,
            }],
        }
    }

    #[test]
    fn intensity_zero_is_dry() {
        // Morph nodes fade to neutral, so intensity 0 is bit-exact dry.
        let modules = vec![pitch_module(7.0)];
        let mut chain = Chain::build(&modules, 48000.0, 256).unwrap();
        let mut buf = vec![0.5f32; 256];
        chain.process(&mut buf, 0.0);
        assert!((buf[0] - 0.5).abs() < 1e-6, "{}", buf[0]);
    }

    #[test]
    fn live_param_change_is_tracked_for_morph() {
        let modules = vec![pitch_module(2.0)];
        let mut chain = Chain::build(&modules, 48000.0, 256).unwrap();
        let mut buf = vec![0.1f32; 256];
        chain.process(&mut buf, 0.5);
        chain.set_param("pitch", "semitones", 6.0);
        assert_eq!(chain.links[0].morph[0].1, 6.0);
    }
}