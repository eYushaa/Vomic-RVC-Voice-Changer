//! Composite "character" blocks assembled from the primitive processors.
//!
//! Each block is itself a [`Processor`], which keeps the chain builder simple:
//! a single `ChainModule` of kind `telephone` maps to one `TelephoneFilter`
//! that internally runs a bandpass + drive, and so on.

use super::biquad::{Biquad, FilterKind};
use super::delay::Delay;
use super::dynamics::Compressor;
use super::modulation::{Chorus, Flanger};
use super::pitch::FormantShifter;
use super::psola::PitchShifter;
use super::reverb::Reverb;
use super::saturation::{adaa_tanh, Saturation};
use super::smoothing::LevelMatch;
use super::Processor;
use crate::types::ProcessorKind;

/* ---------------------------------------------------------- telephone -- */

pub struct TelephoneFilter {
    hp_a: Biquad,
    hp_b: Biquad,
    lp_a: Biquad,
    lp_b: Biquad,
    res_low: Biquad,
    res_high: Biquad,
    cab: Biquad,
    drive: f32,
    low_cut: f32,
    high_cut: f32,
    sample_rate: f32,
    prev_clip: f32,
    dc_x1: f32,
    dc_y1: f32,
    level: LevelMatch,
}

impl TelephoneFilter {
    pub fn new() -> Self {
        Self {
            hp_a: Biquad::bypass(),
            hp_b: Biquad::bypass(),
            lp_a: Biquad::bypass(),
            lp_b: Biquad::bypass(),
            res_low: Biquad::bypass(),
            res_high: Biquad::bypass(),
            cab: Biquad::bypass(),
            drive: 0.4,
            low_cut: 300.0,
            high_cut: 3400.0,
            sample_rate: 48000.0,
            prev_clip: 0.0,
            dc_x1: 0.0,
            dc_y1: 0.0,
            level: LevelMatch::new(48_000.0, 24.0),
        }
    }
    fn redesign(&mut self) {
        let hp = Biquad::design(FilterKind::Highpass, self.sample_rate, self.low_cut, 0.7, 0.0);
        let lp = Biquad::design(FilterKind::Lowpass, self.sample_rate, self.high_cut, 0.7, 0.0);
        self.hp_a = hp;
        self.hp_b = hp;
        self.lp_a = lp;
        self.lp_b = lp;
        // Classic dual carbon-button handset peaks
        self.res_low = Biquad::design(FilterKind::Peaking, self.sample_rate, 1150.0, 1.5, 4.0);
        self.res_high = Biquad::design(FilterKind::Peaking, self.sample_rate, 2150.0, 1.8, 3.5);
        self.cab = Biquad::design(FilterKind::Lowpass, self.sample_rate, 3600.0, 0.707, 0.0);
    }
}

impl Default for TelephoneFilter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for TelephoneFilter {
    fn prepare(&mut self, sr: f32, _b: usize) {
        self.sample_rate = sr;
        self.level = LevelMatch::new(sr, 24.0);
        self.redesign();
    }
    fn process(&mut self, buf: &mut [f32]) {
        let g = 1.0 + self.drive * 7.0;
        let inv = 1.0 / g.tanh().max(1e-4);
        for x in buf.iter_mut() {
            let mut y = self.hp_a.process_sample(*x);
            y = self.hp_b.process_sample(y);
            y = self.lp_a.process_sample(y);
            y = self.lp_b.process_sample(y);
            y = self.res_low.process_sample(y);
            y = self.res_high.process_sample(y);
            // Carbon-button asymmetry + ADAA tanh + DC block
            let pre = y * g + 0.12 * self.drive * (y * y * g);
            let clipped = adaa_tanh(pre, self.prev_clip) * inv;
            self.prev_clip = pre;
            let dc_free = clipped - self.dc_x1 + 0.996 * self.dc_y1;
            self.dc_x1 = clipped;
            self.dc_y1 = dc_free;
            *x = self.level.process(*x, self.cab.process_sample(dc_free));
        }
    }
    fn reset(&mut self) {
        self.hp_a.reset();
        self.hp_b.reset();
        self.lp_a.reset();
        self.lp_b.reset();
        self.res_low.reset();
        self.res_high.reset();
        self.cab.reset();
        self.prev_clip = 0.0;
        self.dc_x1 = 0.0;
        self.dc_y1 = 0.0;
        self.level.reset();
    }
    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "lowCut" => self.low_cut = value,
            "highCut" => self.high_cut = value,
            "drive" => self.drive = value.clamp(0.0, 1.0),
            _ => return,
        }
        self.redesign();
    }
    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Telephone
    }
}

/* ---------------------------------------------------------- megaphone -- */

pub struct MegaphoneFilter {
    band_a: Biquad,
    band_b: Biquad,
    throat_buf: Vec<f32>,
    throat_write: usize,
    throat_delay: usize,
    drive: f32,
    cab_a: Biquad,
    cab_b: Biquad,
    frequency: f32,
    resonance: f32,
    sample_rate: f32,
    prev_clip: f32,
    dc_x1: f32,
    dc_y1: f32,
    level: LevelMatch,
}

impl MegaphoneFilter {
    pub fn new() -> Self {
        Self {
            band_a: Biquad::bypass(),
            band_b: Biquad::bypass(),
            throat_buf: Vec::new(),
            throat_write: 0,
            throat_delay: 125,
            drive: 0.5,
            cab_a: Biquad::bypass(),
            cab_b: Biquad::bypass(),
            frequency: 1600.0,
            resonance: 0.55,
            sample_rate: 48000.0,
            prev_clip: 0.0,
            dc_x1: 0.0,
            dc_y1: 0.0,
            level: LevelMatch::new(48_000.0, 24.0),
        }
    }
    fn redesign(&mut self) {
        let q = 0.6 + self.resonance * 1.6;
        self.band_a = Biquad::design(FilterKind::Bandpass, self.sample_rate, self.frequency, q, 0.0);
        let f2 = (self.frequency * 2.15).clamp(400.0, self.sample_rate * 0.44);
        self.band_b = Biquad::design(FilterKind::Peaking, self.sample_rate, f2, 1.4, 2.0);
        let cab = Biquad::design(FilterKind::Lowpass, self.sample_rate, 4200.0, 0.707, 0.0);
        self.cab_a = cab;
        self.cab_b = cab;
    }
}

impl Default for MegaphoneFilter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for MegaphoneFilter {
    fn prepare(&mut self, sr: f32, _b: usize) {
        self.sample_rate = sr;
        self.level = LevelMatch::new(sr, 24.0);
        self.throat_delay = ((0.0026 * sr) as usize).max(4);
        self.throat_buf = vec![0.0; self.throat_delay + 4];
        self.throat_write = 0;
        self.redesign();
    }
    fn process(&mut self, buf: &mut [f32]) {
        let g = 1.5 + self.drive * 12.0;
        let inv = 1.0 / g.tanh().max(1e-4);
        let t_len = self.throat_buf.len();
        for x in buf.iter_mut() {
            let mut y = self.band_a.process_sample(*x);
            y = self.band_b.process_sample(y);
            // 2.6 ms conical horn-throat comb resonance
            if t_len > 1 {
                self.throat_buf[self.throat_write] = y;
                let r = (self.throat_write + t_len - self.throat_delay) % t_len;
                y = y * 0.85 + self.throat_buf[r] * 0.22;
                self.throat_write = (self.throat_write + 1) % t_len;
            }
            let pre = y * g + 0.14 * self.drive * (y * y * g);
            let clipped = adaa_tanh(pre, self.prev_clip) * inv;
            self.prev_clip = pre;
            let dc_free = clipped - self.dc_x1 + 0.996 * self.dc_y1;
            self.dc_x1 = clipped;
            self.dc_y1 = dc_free;
            let c1 = self.cab_a.process_sample(dc_free);
            *x = self.level.process(*x, self.cab_b.process_sample(c1));
        }
    }
    fn reset(&mut self) {
        self.band_a.reset();
        self.band_b.reset();
        self.throat_buf.fill(0.0);
        self.throat_write = 0;
        self.cab_a.reset();
        self.cab_b.reset();
        self.prev_clip = 0.0;
        self.dc_x1 = 0.0;
        self.dc_y1 = 0.0;
        self.level.reset();
    }
    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "frequency" => {
                self.frequency = value;
                self.redesign();
            }
            "resonance" => {
                self.resonance = value.clamp(0.0, 1.0);
                self.redesign();
            }
            "drive" => self.drive = value.clamp(0.0, 1.0),
            _ => {}
        }
    }
    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Megaphone
    }
}

/* -------------------------------------------------------------- radio -- */

pub struct RadioFilter {
    hp: Biquad,
    lp: Biquad,
    comp: Compressor,
    sample_rate: f32,
}

impl RadioFilter {
    pub fn new() -> Self {
        let mut c = Compressor::new();
        c.set_param("threshold", -28.0);
        c.set_param("ratio", 6.0);
        c.set_param("makeup", 6.0);
        Self {
            hp: Biquad::design(FilterKind::Highpass, 48000.0, 180.0, 0.7, 0.0),
            lp: Biquad::design(FilterKind::Lowpass, 48000.0, 11000.0, 0.7, 0.0),
            comp: c,
            sample_rate: 48000.0,
        }
    }
}

impl Default for RadioFilter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for RadioFilter {
    fn prepare(&mut self, sr: f32, b: usize) {
        self.sample_rate = sr;
        self.hp = Biquad::design(FilterKind::Highpass, sr, 180.0, 0.7, 0.0);
        self.lp = Biquad::design(FilterKind::Lowpass, sr, 11000.0, 0.7, 0.0);
        self.comp.prepare(sr, b);
    }
    fn process(&mut self, buf: &mut [f32]) {
        for x in buf.iter_mut() {
            let mut y = self.hp.process_sample(*x);
            y = self.lp.process_sample(y);
            *x = y;
        }
        self.comp.process(buf);
    }
    fn reset(&mut self) {
        self.hp.reset();
        self.lp.reset();
        self.comp.reset();
    }
    fn set_param(&mut self, id: &str, value: f32) {
        self.comp.set_param(id, value);
    }
    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Telephone
    }
}

/* ------------------------------------------------------- vintage tape -- */

pub struct VintageTape {
    flutter: Chorus,
    sat: Saturation,
    lp: Biquad,
    sample_rate: f32,
}

impl VintageTape {
    pub fn new() -> Self {
        let mut c = Chorus::new();
        c.set_param("rate", 0.35);
        c.set_param("depth", 0.25);
        c.set_param("mix", 0.3);
        let mut s = Saturation::new();
        s.set_param("drive", 0.35);
        s.set_param("tone", 0.25);
        Self {
            flutter: c,
            sat: s,
            lp: Biquad::design(FilterKind::Lowpass, 48000.0, 9000.0, 0.7, 0.0),
            sample_rate: 48000.0,
        }
    }
}

impl Default for VintageTape {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for VintageTape {
    fn prepare(&mut self, sr: f32, b: usize) {
        self.sample_rate = sr;
        self.flutter.prepare(sr, b);
        self.sat.prepare(sr, b);
        self.lp = Biquad::design(FilterKind::Lowpass, sr, 9000.0, 0.7, 0.0);
    }
    fn process(&mut self, buf: &mut [f32]) {
        self.flutter.process(buf);
        self.sat.process(buf);
        for x in buf.iter_mut() {
            *x = self.lp.process_sample(*x);
        }
    }
    fn reset(&mut self) {
        self.flutter.reset();
        self.sat.reset();
        self.lp.reset();
    }
    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "wow" => self.flutter.set_param("depth", value),
            "flutter" => self.flutter.set_param("rate", value),
            other => self.sat.set_param(other, value),
        }
    }
    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Saturation
    }
}

/* --------------------------------------------------------- cathedral -- */

pub struct CathedralFilter {
    reverb: Reverb,
    pitch: PitchShifter,
}

impl CathedralFilter {
    pub fn new() -> Self {
        let mut r = Reverb::new();
        r.set_param("size", 0.85);
        r.set_param("decay", 6.0);
        r.set_param("mix", 0.5);
        let mut p = PitchShifter::new();
        p.set_param("semitones", 0.0);
        Self { reverb: r, pitch: p }
    }
}

impl Default for CathedralFilter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for CathedralFilter {
    fn prepare(&mut self, sr: f32, b: usize) {
        self.reverb.prepare(sr, b);
        self.pitch.prepare(sr, b);
    }
    fn process(&mut self, buf: &mut [f32]) {
        self.pitch.process(buf);
        self.reverb.process(buf);
    }
    fn reset(&mut self) {
        self.reverb.reset();
        self.pitch.reset();
    }
    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "semitones" => self.pitch.set_param("semitones", value),
            other => self.reverb.set_param(other, value),
        }
    }
    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Reverb
    }
}

/* --------------------------------------------------------- underwater -- */

pub struct UnderwaterFilter {
    lp: Biquad,
    formant: FormantShifter,
    sample_rate: f32,
}

impl UnderwaterFilter {
    pub fn new() -> Self {
        let mut f = FormantShifter::new();
        f.set_param("ratio", 0.85);
        Self {
            lp: Biquad::design(FilterKind::Lowpass, 48000.0, 1200.0, 0.7, 0.0),
            formant: f,
            sample_rate: 48000.0,
        }
    }
}

impl Default for UnderwaterFilter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for UnderwaterFilter {
    fn prepare(&mut self, sr: f32, b: usize) {
        self.sample_rate = sr;
        self.lp = Biquad::design(FilterKind::Lowpass, sr, 1200.0, 0.7, 0.0);
        self.formant.prepare(sr, b);
    }
    fn process(&mut self, buf: &mut [f32]) {
        for x in buf.iter_mut() {
            *x = self.lp.process_sample(*x);
        }
        self.formant.process(buf);
    }
    fn reset(&mut self) {
        self.lp.reset();
        self.formant.reset();
    }
    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "cutoff" => {
                self.lp = Biquad::design(FilterKind::Lowpass, self.sample_rate, value, 0.7, 0.0);
            }
            "ratio" => self.formant.set_param("ratio", value),
            _ => {}
        }
    }
    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Lowpass
    }
}

/* -------------------------------------------------------------- space -- */

pub struct SpaceFilter {
    delay: Delay,
    reverb: Reverb,
    flanger: Flanger,
}

impl SpaceFilter {
    pub fn new() -> Self {
        let mut d = Delay::new();
        d.set_param("time", 420.0);
        d.set_param("feedback", 0.55);
        d.set_param("mix", 0.4);
        d.set_param("pingPong", 1.0);
        let mut r = Reverb::new();
        r.set_param("size", 0.9);
        r.set_param("decay", 5.0);
        r.set_param("mix", 0.5);
        let mut f = Flanger::new();
        f.set_param("mix", 0.2);
        Self {
            delay: d,
            reverb: r,
            flanger: f,
        }
    }
}

impl Default for SpaceFilter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for SpaceFilter {
    fn prepare(&mut self, sr: f32, b: usize) {
        self.delay.prepare(sr, b);
        self.reverb.prepare(sr, b);
        self.flanger.prepare(sr, b);
    }
    fn process(&mut self, buf: &mut [f32]) {
        self.flanger.process(buf);
        self.delay.process(buf);
        self.reverb.process(buf);
    }
    fn reset(&mut self) {
        self.delay.reset();
        self.reverb.reset();
        self.flanger.reset();
    }
    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "time" | "feedback" | "mix" => self.delay.set_param(id, value),
            "size" | "decay" => self.reverb.set_param(id, value),
            _ => {}
        }
    }
    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Delay
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn telephone_band_limits() {
        let mut t = TelephoneFilter::new();
        t.prepare(48000.0, 512);
        let mut buf = vec![0.5f32; 4096];
        t.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite() && v.abs() <= 1.0));
    }

    #[test]
    fn all_blocks_finite() {
        let sr = 48000.0;
        let mut blocks: Vec<Box<dyn Processor>> = vec![
            Box::new(MegaphoneFilter::new()),
            Box::new(RadioFilter::new()),
            Box::new(VintageTape::new()),
            Box::new(CathedralFilter::new()),
            Box::new(UnderwaterFilter::new()),
            Box::new(SpaceFilter::new()),
        ];
        for b in blocks.iter_mut() {
            b.prepare(sr, 512);
            let mut buf = vec![0.2f32; 4096];
            b.process(&mut buf);
            assert!(buf.iter().all(|v| v.is_finite()));
        }
    }
}
