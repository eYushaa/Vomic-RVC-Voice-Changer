//! Pitch, formant and sub-octave shifting for a single voice (TD-PSOLA).
//!
//! The voice is cut into grains of two pitch periods, one around every glottal
//! pulse. Placing the grains closer together or further apart changes the pitch
//! while each grain, and with it the vocal-tract timbre, stays as recorded.
//! Reading a grain faster or slower moves the formants independently.
//!
//! Compared with a phase vocoder this keeps consonants sharp and has no
//! "phasiness" or metallic smear. Unvoiced sounds are copied at their original
//! rate, so breaths and sibilants never turn into tones.
//!
//! Latency is two periods of the lowest supported pitch (75 Hz, ~27 ms).

use super::pitch_track::PitchTracker;
use super::smoothing::LevelMatch;
use super::Processor;
use crate::types::ProcessorKind;
use std::collections::VecDeque;

const RING: usize = 1 << 13;
const MASK: i64 = RING as i64 - 1;
const STEP: usize = 16; // samples between grain updates
const MIN_HZ: f32 = 75.0;
const MAX_MARKS: usize = 64;

#[derive(Clone, Copy)]
struct Mark {
    pos: i64,
    period: f32,
    voiced: bool,
}

/// One stream of output grains.
#[derive(Clone, Copy)]
struct Voice {
    pitch: f32,
    formant: f32,
    gain: f32,
    voiced_only: bool,
}

pub struct PitchShifter {
    sample_rate: f32,
    semitones: f32,
    detune_cents: f32,
    formant: f32,
    sub: f32,
    mix: f32,
    // Gliding copies of the parameters above.
    cur_semitones: f32,
    cur_formant: f32,
    cur_sub: f32,
    /// 0 = delayed original, 1 = grains. Neutral settings are bit-exact.
    active: f32,
    primed: bool,

    tracker: PitchTracker,
    input: Vec<f32>,
    low: Vec<f32>,
    out: Vec<f32>,
    /// Absolute index of the next input sample.
    now: i64,
    marks: VecDeque<Mark>,
    next_main: f64,
    next_sub: f64,
    max_period: f32,
    unvoiced_hop: f32,
    latency: i64,
    window: Vec<f32>,
    level: LevelMatch,
}

impl PitchShifter {
    pub fn new() -> Self {
        let mut s = Self {
            sample_rate: 48_000.0,
            semitones: 0.0,
            detune_cents: 0.0,
            formant: 1.0,
            sub: 0.0,
            mix: 1.0,
            cur_semitones: 0.0,
            cur_formant: 1.0,
            cur_sub: 0.0,
            active: 0.0,
            primed: false,
            tracker: PitchTracker::new(),
            input: vec![0.0; RING],
            low: vec![0.0; RING],
            out: vec![0.0; RING],
            now: 0,
            marks: VecDeque::with_capacity(MAX_MARKS + 1),
            next_main: 0.0,
            next_sub: 0.0,
            max_period: 640.0,
            unvoiced_hop: 240.0,
            latency: 0,
            // Half a Hann window: 1 at the centre, 0 at the edge.
            window: (0..=512)
                .map(|i| 0.5 + 0.5 * (std::f32::consts::PI * i as f32 / 512.0).cos())
                .collect(),
            level: LevelMatch::new(48_000.0, 6.0),
        };
        s.configure(48_000.0);
        s
    }

    /// Delay between input and output in samples.
    pub fn latency(&self) -> usize {
        self.latency as usize
    }

    fn configure(&mut self, sample_rate: f32) {
        // The ring holds enough history for rates up to 192 kHz.
        self.sample_rate = sample_rate.clamp(8_000.0, 192_000.0);
        self.max_period = self.sample_rate / MIN_HZ;
        self.unvoiced_hop = 0.005 * self.sample_rate;
        self.latency = (2.0 * self.max_period) as i64 + 2 * STEP as i64;
        self.tracker.prepare(self.sample_rate);
        self.level = LevelMatch::new(self.sample_rate, 6.0);
        self.clear();
    }

    fn clear(&mut self) {
        self.input.fill(0.0);
        self.low.fill(0.0);
        self.out.fill(0.0);
        self.tracker.reset();
        self.level.reset();
        // Start with a full (silent) history so no index is ever negative.
        self.now = RING as i64;
        self.marks.clear();
        self.marks.push_back(Mark {
            pos: self.now - self.max_period as i64 - 2 * self.unvoiced_hop as i64,
            period: self.unvoiced_hop,
            voiced: false,
        });
        self.next_main = (self.now - self.max_period as i64) as f64;
        self.next_sub = self.next_main;
        self.cur_semitones = self.semitones;
        self.cur_formant = self.formant;
        self.cur_sub = self.sub;
        self.active = if self.is_neutral() { 0.0 } else { 1.0 };
        self.primed = false;
    }

    fn is_neutral(&self) -> bool {
        self.semitones.abs() < 1e-3
            && self.detune_cents.abs() < 0.05
            && (self.formant - 1.0).abs() < 1e-3
            && self.sub < 1e-3
    }

    #[inline]
    fn at(buf: &[f32], i: i64) -> f32 {
        buf[(i & MASK) as usize]
    }

    /// Similarity (-1..1) of the waveform around two positions.
    fn similarity(&self, a: i64, b: i64, half: i64) -> f32 {
        let (mut ab, mut aa, mut bb) = (0.0f32, 1e-9f32, 1e-9f32);
        let mut i = -half;
        while i <= half {
            let (x, y) = (Self::at(&self.low, a + i), Self::at(&self.low, b + i));
            ab += x * y;
            aa += x * x;
            bb += y * y;
            i += 2;
        }
        ab / (aa * bb).sqrt()
    }

    /// Place analysis marks up to one maximum period behind the input.
    fn update_marks(&mut self) {
        let limit = self.now - self.max_period as i64 - 4; // 4: interpolation
        while let Some(last) = self.marks.back().copied() {
            let voiced = self.tracker.voiced();
            let mark = if voiced {
                let period = (self.sample_rate / self.tracker.hz()).min(self.max_period);
                let p = period as i64;
                let (from, to) = if last.voiced {
                    (last.pos + p - p / 6, last.pos + p + p / 6)
                } else {
                    (last.pos + p / 2, last.pos + p / 2 + p)
                };
                if to > limit {
                    break;
                }
                // Loudest point of the low-passed wave: the glottal pulse.
                let peak = (from..=to).fold(1e-6f32, |m, i| m.max(Self::at(&self.low, i).abs()));
                let score = |i: i64| {
                    let pulse = Self::at(&self.low, i).abs() / peak;
                    if last.voiced {
                        self.similarity(last.pos, i, p / 2) + 0.15 * pulse
                    } else {
                        pulse
                    }
                };
                let (mut pos, mut best) = (from, f32::MIN);
                let mut i = from;
                while i <= to {
                    let s = score(i);
                    if s > best {
                        (pos, best) = (i, s);
                    }
                    i += 4;
                }
                for i in (pos - 3).max(from)..=(pos + 3).min(to) {
                    let s = score(i);
                    if s > best {
                        (pos, best) = (i, s);
                    }
                }
                Mark { pos, period, voiced }
            } else {
                let pos = last.pos + self.unvoiced_hop as i64;
                if pos > limit {
                    break;
                }
                Mark { pos, period: self.unvoiced_hop, voiced }
            };
            if self.marks.len() >= MAX_MARKS {
                self.marks.pop_front();
            }
            self.marks.push_back(mark);
        }
    }

    fn nearest_mark(&self, pos: f64) -> Mark {
        let mut best = *self.marks.back().expect("never empty");
        for m in self.marks.iter().rev() {
            if (m.pos as f64 - pos).abs() <= (best.pos as f64 - pos).abs() {
                best = *m;
            } else {
                break;
            }
        }
        best
    }

    /// Emit all grains whose centre is due and return the next centre.
    fn emit(&mut self, mut centre: f64, voice: Voice) -> f64 {
        let limit = (self.now - self.max_period as i64) as f64;
        while centre <= limit {
            let mark = self.nearest_mark(centre);
            let spacing = if mark.voiced { mark.period / voice.pitch } else { mark.period };
            if mark.voiced || !voice.voiced_only {
                // Fewer or shorter grains carry less energy.
                let gain = (spacing * voice.formant / mark.period).sqrt().clamp(0.5, 2.0);
                self.add_grain(centre, mark, voice.formant, gain * voice.gain);
            }
            centre += spacing.max(16.0) as f64;
        }
        centre
    }

    fn add_grain(&mut self, centre: f64, mark: Mark, formant: f32, gain: f32) {
        let half = (mark.period / formant).min(self.max_period);
        let to_table = (self.window.len() - 1) as f32 / half;
        let first = (centre - half as f64).ceil() as i64;
        let last = (centre + half as f64).floor() as i64;
        for i in first..=last {
            let offset = (i as f64 - centre) as f32;
            let w = offset.abs() * to_table;
            let k = (w as usize).min(self.window.len() - 2);
            let window = self.window[k] + (self.window[k + 1] - self.window[k]) * (w - k as f32);

            let src = offset * formant;
            let base = src.floor();
            let t = src - base;
            let j = mark.pos + base as i64;
            let (a, b, c, d) = (
                Self::at(&self.input, j - 1),
                Self::at(&self.input, j),
                Self::at(&self.input, j + 1),
                Self::at(&self.input, j + 2),
            );
            // Cubic (Catmull-Rom) interpolation.
            let v = b
                + 0.5
                    * t
                    * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)));
            self.out[(i & MASK) as usize] += v * window * gain;
        }
    }

    fn update(&mut self) {
        let glide = 1.0 - (-(STEP as f32) / (0.024 * self.sample_rate)).exp();
        self.cur_semitones += (self.semitones - self.cur_semitones) * glide;
        self.cur_formant += (self.formant - self.cur_formant) * glide;
        self.cur_sub += (self.sub - self.cur_sub) * glide;

        self.update_marks();
        let pitch =
            2f32.powf((self.cur_semitones + self.detune_cents / 100.0) / 12.0).clamp(0.25, 4.0);
        self.next_main = self.emit(
            self.next_main,
            Voice { pitch, formant: self.cur_formant, gain: 1.0, voiced_only: false },
        );
        self.next_sub = if self.cur_sub > 1e-3 {
            let voice = Voice {
                pitch: pitch * 0.5,
                formant: (self.cur_formant * 0.85).max(0.5),
                gain: self.cur_sub * 0.7,
                voiced_only: true,
            };
            self.emit(self.next_sub, voice)
        } else {
            self.next_main
        };
    }
}

impl Default for PitchShifter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for PitchShifter {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.configure(sample_rate);
    }

    fn process(&mut self, buf: &mut [f32]) {
        self.primed = true;
        let fade = 1.0 / (0.02 * self.sample_rate);
        let target = if self.is_neutral() { 0.0 } else { 1.0 };
        for x in buf.iter_mut() {
            let slot = (self.now & MASK) as usize;
            self.input[slot] = *x;
            self.low[slot] = self.tracker.push(*x);
            self.now += 1;
            if self.now % STEP as i64 == 0 {
                self.update();
            }

            let read = self.now - 1 - self.latency;
            let dry = Self::at(&self.input, read);
            let grains = std::mem::take(&mut self.out[(read & MASK) as usize]);
            let wet = self.level.process(dry, grains);
            self.active += (target - self.active).clamp(-fade, fade);
            *x = dry + (wet - dry) * self.active * self.mix;
        }
    }

    fn reset(&mut self) {
        self.clear();
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "semitones" => self.semitones = value.clamp(-24.0, 24.0),
            "detune" => self.detune_cents = value.clamp(-50.0, 50.0),
            "formant" => self.formant = value.clamp(0.5, 1.8),
            "sub" => self.sub = value.clamp(0.0, 1.0),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => return,
        }
        if !self.primed {
            // Not running yet: start at the requested sound instead of gliding.
            self.cur_semitones = self.semitones;
            self.cur_formant = self.formant;
            self.cur_sub = self.sub;
            self.active = if self.is_neutral() { 0.0 } else { 1.0 };
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::PitchShift
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    const SR: f32 = 48_000.0;

    /// A buzzy vowel: harmonics of `f0` shaped by one formant at `formant` Hz.
    fn vowel(f0: f32, formant: f32, n: usize) -> Vec<f32> {
        (0..n)
            .map(|i| {
                let t = i as f32 / SR;
                (1..=24)
                    .map(|h| {
                        let f = f0 * h as f32;
                        let g = (-((f - formant) / 250.0).powi(2)).exp() + 0.05;
                        g * (TAU * f * t).cos()
                    })
                    .sum::<f32>()
                    * 0.08
            })
            .collect()
    }

    fn shift(params: &[(&str, f32)], input: &[f32]) -> Vec<f32> {
        let mut p = PitchShifter::new();
        p.prepare(SR, 128);
        for (id, v) in params {
            p.set_param(id, *v);
        }
        let mut out = input.to_vec();
        for b in out.chunks_mut(128) {
            p.process(b);
        }
        out
    }

    fn pitch_of(x: &[f32]) -> f32 {
        let mut t = PitchTracker::new();
        t.prepare(SR);
        x.iter().for_each(|v| {
            t.push(*v);
        });
        assert!(t.voiced());
        t.hz()
    }

    /// Magnitude at one frequency.
    fn tone(x: &[f32], f: f32) -> f32 {
        let (mut re, mut im) = (0.0f32, 0.0f32);
        for (i, v) in x.iter().enumerate() {
            let p = TAU * f * i as f32 / SR;
            let w = 0.5 - 0.5 * (TAU * i as f32 / x.len() as f32).cos();
            re += v * w * p.cos();
            im += v * w * p.sin();
        }
        (re * re + im * im).sqrt() / x.len() as f32
    }

    #[test]
    fn shifts_pitch_up_and_down() {
        let x = vowel(150.0, 700.0, 24_000);
        for st in [-7.0f32, -3.5, 3.5, 7.5, 12.0] {
            let want = 150.0 * 2f32.powf(st / 12.0);
            let got = pitch_of(&shift(&[("semitones", st)], &x));
            assert!((got / want - 1.0).abs() < 0.02, "{st} st: {got} vs {want}");
        }
    }

    #[test]
    fn keeps_the_formant_when_only_pitch_moves() {
        let y = shift(&[("semitones", 12.0)], &vowel(150.0, 900.0, 24_000));
        let y = &y[9_600..];
        // New harmonics sit at 300 Hz steps; 900 Hz must stay the strongest.
        assert!(tone(y, 900.0) > 2.0 * tone(y, 1_500.0));
        assert!(tone(y, 900.0) > 2.0 * tone(y, 1_800.0));
        assert!(tone(y, 900.0) > tone(y, 300.0));
    }

    #[test]
    fn moves_the_formant_when_only_the_formant_moves() {
        let y = shift(&[("formant", 1.5)], &vowel(150.0, 900.0, 24_000));
        assert!((pitch_of(&y) / 150.0 - 1.0).abs() < 0.02);
        let y = &y[9_600..];
        assert!(tone(y, 1_350.0) > 1.5 * tone(y, 900.0));
    }

    #[test]
    fn neutral_settings_only_delay() {
        let x = vowel(120.0, 700.0, 9_600);
        let y = shift(&[("semitones", 0.0), ("formant", 1.0)], &x);
        let mut p = PitchShifter::new();
        p.prepare(SR, 128);
        let lat = p.latency();
        assert!(x[..9_600 - lat].iter().zip(&y[lat..]).all(|(a, b)| a == b));
    }

    #[test]
    fn noise_keeps_its_level_and_stays_noise() {
        let mut seed = 7u32;
        let x: Vec<f32> = (0..48_000)
            .map(|_| {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                0.2 * ((seed >> 16) as f32 / 32_768.0 - 1.0)
            })
            .collect();
        let y = shift(&[("semitones", 7.0)], &x);
        let rms = |v: &[f32]| (v.iter().map(|s| s * s).sum::<f32>() / v.len() as f32).sqrt();
        let db = 20.0 * (rms(&y[24_000..]) / rms(&x[24_000..])).log10();
        assert!(db.abs() < 1.5, "{db} dB");
    }

    #[test]
    fn output_is_bounded_for_any_setting() {
        let x = vowel(82.0, 600.0, 12_000);
        for sr in [44_100.0, 96_000.0, 192_000.0] {
            let mut p = PitchShifter::new();
            p.prepare(sr, 128);
            for (id, v) in [("semitones", -24.0), ("formant", 0.5), ("sub", 1.0)] {
                p.set_param(id, v);
            }
            let mut y = x.clone();
            p.process(&mut y);
            p.set_param("semitones", 24.0);
            p.set_param("formant", 1.8);
            p.process(&mut y);
            assert!(y.iter().all(|v| v.is_finite() && v.abs() < 4.0));
        }
    }
}
