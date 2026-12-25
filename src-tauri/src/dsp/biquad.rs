//! RBJ-cookbook biquad filters.
//!
//! [`Biquad`] is a single second-order section in transposed-direct-form II
//! (numerically stable, one multiply-accumulate per coefficient). Coefficients
//! are recomputed only when a parameter changes or `prepare` is called, never
//! per sample. [`BiquadCascade`] chains sections for multi-band EQ.

use super::Processor;
use crate::types::ProcessorKind;
use std::f32::consts::PI;

/// The filter shapes the coefficient constructor can produce.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FilterKind {
    Lowpass,
    Highpass,
    Bandpass,
    Peaking,
    LowShelf,
    HighShelf,
}

/// A single biquad section.
#[derive(Debug, Clone, Copy)]
pub struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    // transposed direct form II state
    z1: f32,
    z2: f32,
}

impl Default for Biquad {
    fn default() -> Self {
        Self::bypass()
    }
}

impl Biquad {
    /// Unity passthrough (b0=1, everything else 0).
    pub fn bypass() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
            z1: 0.0,
            z2: 0.0,
        }
    }

    /// Compute RBJ coefficients for `kind` at `freq` Hz / `q` / `gain_db`.
    ///
    /// Peaking and shelf kinds use `gain_db`; the rest ignore it. `q` is the
    /// resonance / bandwidth control; for shelves it maps to slope.
    pub fn design(kind: FilterKind, sample_rate: f32, freq: f32, q: f32, gain_db: f32) -> Self {
        let sr = sample_rate.max(1.0);
        let nyquist = sr * 0.5;
        let f = freq.clamp(1.0, nyquist * 0.999);
        let w0 = 2.0 * PI * f / sr;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let q = q.max(0.0001);
        let alpha = sin_w0 / (2.0 * q);
        let a = 10f32.powf(gain_db / 40.0); // for peaking/shelf

        let (b0, b1, b2, a0, a1, a2) = match kind {
            FilterKind::Lowpass => (
                (1.0 - cos_w0) / 2.0,
                1.0 - cos_w0,
                (1.0 - cos_w0) / 2.0,
                1.0 + alpha,
                -2.0 * cos_w0,
                1.0 - alpha,
            ),
            FilterKind::Highpass => (
                (1.0 + cos_w0) / 2.0,
                -(1.0 + cos_w0),
                (1.0 + cos_w0) / 2.0,
                1.0 + alpha,
                -2.0 * cos_w0,
                1.0 - alpha,
            ),
            FilterKind::Bandpass => (
                alpha,
                0.0,
                -alpha,
                1.0 + alpha,
                -2.0 * cos_w0,
                1.0 - alpha,
            ),
            FilterKind::Peaking => (
                1.0 + alpha * a,
                -2.0 * cos_w0,
                1.0 - alpha * a,
                1.0 + alpha / a,
                -2.0 * cos_w0,
                1.0 - alpha / a,
            ),
            FilterKind::LowShelf => {
                let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;
                (
                    a * ((a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha),
                    2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w0),
                    a * ((a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha),
                    (a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha,
                    -2.0 * ((a - 1.0) + (a + 1.0) * cos_w0),
                    (a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha,
                )
            }
            FilterKind::HighShelf => {
                let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;
                (
                    a * ((a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha),
                    -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w0),
                    a * ((a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha),
                    (a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha,
                    2.0 * ((a - 1.0) - (a + 1.0) * cos_w0),
                    (a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha,
                )
            }
        };

        let inv = 1.0 / a0;
        Self {
            b0: b0 * inv,
            b1: b1 * inv,
            b2: b2 * inv,
            a1: a1 * inv,
            a2: a2 * inv,
            z1: 0.0,
            z2: 0.0,
        }
    }

    /// Take over the coefficients of `next` but keep the filter memory.
    ///
    /// Use this to move a *running* filter: assigning a fresh design clears its
    /// memory, which clicks and, when done every few samples, stops it from
    /// filtering at all.
    #[inline]
    pub fn retune(&mut self, next: Biquad) {
        *self = Self { z1: self.z1, z2: self.z2, ..next };
    }

    #[inline]
    pub fn reset(&mut self) {
        self.z1 = 0.0;
        self.z2 = 0.0;
    }

    /// Process one sample (transposed direct form II).
    #[inline]
    pub fn process_sample(&mut self, x: f32) -> f32 {
        let y = self.b0 * x + self.z1;
        self.z1 = self.b1 * x - self.a1 * y + self.z2;
        self.z2 = self.b2 * x - self.a2 * y;
        y
    }

    /// Complex magnitude response at `freq` Hz (for EQ graph verification).
    pub fn magnitude_at(&self, freq: f32, sample_rate: f32) -> f32 {
        let w = 2.0 * PI * freq / sample_rate.max(1.0);
        let (cw1, sw1) = (w.cos(), w.sin());
        let (cw2, sw2) = ((2.0 * w).cos(), (2.0 * w).sin());
        // H(e^jw) = (b0 + b1 e^-jw + b2 e^-2jw) / (1 + a1 e^-jw + a2 e^-2jw)
        let num_re = self.b0 + self.b1 * cw1 + self.b2 * cw2;
        let num_im = -(self.b1 * sw1 + self.b2 * sw2);
        let den_re = 1.0 + self.a1 * cw1 + self.a2 * cw2;
        let den_im = -(self.a1 * sw1 + self.a2 * sw2);
        let num = (num_re * num_re + num_im * num_im).sqrt();
        let den = (den_re * den_re + den_im * den_im).sqrt().max(1e-12);
        num / den
    }
}

/// A serial cascade of biquad sections — one second-order section per stage.
#[derive(Debug, Clone)]
pub struct BiquadCascade {
    sections: Vec<Biquad>,
}

impl BiquadCascade {
    pub fn new(extra_sections: usize) -> Self {
        Self {
            sections: vec![Biquad::bypass(); extra_sections.max(1)],
        }
    }

    /// Number of sections. A Butterworth-style N-pole filter uses N/2 sections.
    pub fn len(&self) -> usize {
        self.sections.len()
    }

    pub fn is_empty(&self) -> bool {
        self.sections.is_empty()
    }

    /// Overwrite one section's coefficients.
    pub fn set_section(&mut self, index: usize, bq: Biquad) {
        if let Some(slot) = self.sections.get_mut(index) {
            *slot = bq;
        }
    }

    /// Design an `order`-pole Butterworth filter across `order/2` sections.
    /// Odd orders append a single first-order-ish section via a high-Q biquad.
    pub fn design_butterworth(
        &mut self,
        kind: FilterKind,
        sample_rate: f32,
        freq: f32,
        order: usize,
    ) {
        let order = order.max(1);
        let sections = order.div_ceil(2);
        let q_base = (2.0f32).sqrt();
        for i in 0..self.sections.len() {
            if i < sections {
                // Distribute Q across stages following the Butterworth poles.
                let pole = (2 * i + 1) as f32;
                let q = 1.0 / (2.0 * (pole * PI / (2.0 * order as f32)).sin()).max(1e-3);
                let _ = q_base;
                self.sections[i] = Biquad::design(kind, sample_rate, freq, q, 0.0);
            } else {
                self.sections[i] = Biquad::bypass();
            }
        }
    }

    #[inline]
    pub fn reset(&mut self) {
        for s in &mut self.sections {
            s.reset();
        }
    }

    #[inline]
    pub fn process_sample(&mut self, mut x: f32) -> f32 {
        for s in &mut self.sections {
            x = s.process_sample(x);
        }
        x
    }

    pub fn magnitude_at(&self, freq: f32, sample_rate: f32) -> f32 {
        self.sections
            .iter()
            .map(|s| s.magnitude_at(freq, sample_rate))
            .product()
    }
}

/// A single RBJ band wrapped as a [`Processor`] (peaking / shelf / pass EQs).
pub struct EqBand {
    bq: Biquad,
    kind: FilterKind,
    sample_rate: f32,
    freq: f32,
    q: f32,
    gain_db: f32,
}

impl EqBand {
    pub fn new(kind: FilterKind) -> Self {
        Self {
            bq: Biquad::bypass(),
            kind,
            sample_rate: 48000.0,
            freq: 1000.0,
            q: 0.707,
            gain_db: 0.0,
        }
    }

    fn redesign(&mut self) {
        self.bq = Biquad::design(self.kind, self.sample_rate, self.freq, self.q, self.gain_db);
    }
}

impl Processor for EqBand {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.redesign();
    }

    fn process(&mut self, buf: &mut [f32]) {
        for x in buf.iter_mut() {
            *x = self.bq.process_sample(*x);
        }
    }

    fn reset(&mut self) {
        self.bq.reset();
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "frequency" => self.freq = value,
            "q" | "resonance" => self.q = value,
            "gain" => self.gain_db = value,
            _ => return,
        }
        self.redesign();
    }

    fn kind(&self) -> ProcessorKind {
        match self.kind {
            FilterKind::Lowpass => ProcessorKind::Lowpass,
            FilterKind::Highpass => ProcessorKind::Highpass,
            FilterKind::Bandpass => ProcessorKind::Bandpass,
            FilterKind::Peaking => ProcessorKind::PeakingEq,
            FilterKind::LowShelf => ProcessorKind::LowShelf,
            FilterKind::HighShelf => ProcessorKind::HighShelf,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lowpass_is_unity_at_dc() {
        let bq = Biquad::design(FilterKind::Lowpass, 48000.0, 1000.0, 0.707, 0.0);
        let mag = bq.magnitude_at(1.0, 48000.0);
        assert!((mag - 1.0).abs() < 0.05, "dc mag {mag}");
        // well above cutoff it should attenuate
        let mag_hi = bq.magnitude_at(10000.0, 48000.0);
        assert!(mag_hi < 0.2, "hi mag {mag_hi}");
    }

    #[test]
    fn highpass_rejects_dc() {
        let bq = Biquad::design(FilterKind::Highpass, 48000.0, 1000.0, 0.707, 0.0);
        assert!(bq.magnitude_at(1.0, 48000.0) < 0.05);
        assert!((bq.magnitude_at(20000.0, 48000.0) - 1.0).abs() < 0.2);
    }

    #[test]
    fn peaking_boost_at_center() {
        let bq = Biquad::design(FilterKind::Peaking, 48000.0, 1000.0, 1.0, 6.0);
        let center = bq.magnitude_at(1000.0, 48000.0);
        assert!((center - 10f32.powf(6.0 / 20.0)).abs() < 0.05, "center {center}");
    }

    #[test]
    fn shelf_boosts_low_band() {
        let bq = Biquad::design(FilterKind::LowShelf, 48000.0, 200.0, 0.707, 6.0);
        let dc = bq.magnitude_at(20.0, 48000.0);
        assert!(dc > 1.5, "dc {dc}");
    }
}
