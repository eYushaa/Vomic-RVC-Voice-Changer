//! One-pole parameter smoothing.
//!
//! [`SmoothedParam`] turns a time-constant (ms) into a per-sample coefficient
//! and glides toward a target. Attack/release asymmetries are expressed by
//! giving the caller separate smoothing times, exactly as the analysis meter
//! and the gate/compressor envelopes need.

/// A one-pole smoothed scalar.
#[derive(Debug, Clone, Copy)]
pub struct SmoothedParam {
    current: f32,
    target: f32,
    coeff: f32,
}

impl SmoothedParam {
    /// Create a smoother with an exponential time-constant in milliseconds.
    pub fn new(sample_rate: f32, time_ms: f32, initial: f32) -> Self {
        let mut s = Self {
            current: initial,
            target: initial,
            coeff: 0.0,
        };
        s.set_time(sample_rate, time_ms);
        s
    }

    /// Recompute the pole coefficient for a new sample rate / time-constant.
    pub fn set_time(&mut self, sample_rate: f32, time_ms: f32) {
        let t = (time_ms.max(0.0) / 1000.0) * sample_rate.max(1.0);
        self.coeff = if t <= 0.0 {
            1.0
        } else {
            // 1 - exp(-1/tau)
            1.0 - (-1.0 / t).exp()
        };
    }

    /// Aim at a new value; the smoother glides toward it.
    #[inline]
    pub fn set_target(&mut self, target: f32) {
        self.target = target;
    }

    /// Jump immediately (no glide) — used on init/reset only.
    #[inline]
    pub fn snap(&mut self, value: f32) {
        self.current = value;
        self.target = value;
    }

    /// Advance one sample and return the smoothed value.
    #[inline]
    #[allow(clippy::should_implement_trait)]
    pub fn next(&mut self) -> f32 {
        self.current += (self.target - self.current) * self.coeff;
        self.current
    }

    /// Current smoothed value without advancing.
    #[inline]
    pub fn current(&self) -> f32 {
        self.current
    }
}

/// Symmetric attack/release envelope follower (peak detector).
///
/// `next` takes an absolute amplitude and returns a decay-smoothed envelope,
/// using the attack time when the input rises and the release time when it
/// falls — the standard ballistics for gates and compressors.
#[derive(Debug, Clone, Copy)]
pub struct EnvelopeFollower {
    attack: f32,
    release: f32,
    env: f32,
}

impl EnvelopeFollower {
    pub fn new(sample_rate: f32, attack_ms: f32, release_ms: f32) -> Self {
        let mut e = Self {
            attack: 0.0,
            release: 0.0,
            env: 0.0,
        };
        e.set_times(sample_rate, attack_ms, release_ms);
        e
    }

    pub fn set_times(&mut self, sample_rate: f32, attack_ms: f32, release_ms: f32) {
        self.attack = time_coeff(sample_rate, attack_ms);
        self.release = time_coeff(sample_rate, release_ms);
    }

    #[inline]
    pub fn reset(&mut self) {
        self.env = 0.0;
    }

    #[inline]
    pub fn current(&self) -> f32 {
        self.env
    }

    /// Feed an absolute amplitude, return the smoothed envelope.
    #[inline]
    pub fn next(&mut self, input: f32) -> f32 {
        let c = if input > self.env { self.attack } else { self.release };
        self.env = input + (self.env - input) * c;
        self.env
    }
}

/// Convert an exponential time-constant in ms to a one-pole coefficient.
#[inline]
pub fn time_coeff(sample_rate: f32, time_ms: f32) -> f32 {
    let t = (time_ms.max(0.0) / 1000.0) * sample_rate.max(1.0);
    if t <= 0.0 {
        0.0
    } else {
        (-1.0 / t).exp()
    }
}

/// Keeps a processed signal as loud as its reference.
///
/// Both levels are averaged over ~400 ms, so the dynamics of the voice are
/// untouched; only the overall loudness change of an effect is undone. The
/// gain is held while the reference is silent, so pauses are not pumped up.
#[derive(Debug, Clone, Copy)]
pub struct LevelMatch {
    coeff: f32,
    glide: f32,
    age: f32,
    reference: f32,
    wet: f32,
    gain: f32,
    max_gain: f32,
}

impl LevelMatch {
    /// `range_db` limits how far the level may be corrected either way.
    pub fn new(sample_rate: f32, range_db: f32) -> Self {
        Self {
            coeff: 1.0 - time_coeff(sample_rate, 400.0),
            glide: 1.0 - time_coeff(sample_rate, 30.0),
            age: 0.0,
            reference: 0.0,
            wet: 0.0,
            gain: 1.0,
            max_gain: 10f32.powf(range_db.abs() / 20.0),
        }
    }

    pub fn reset(&mut self) {
        self.age = 0.0;
        self.reference = 0.0;
        self.wet = 0.0;
        self.gain = 1.0;
    }

    /// Returns `wet` scaled towards the average level of `reference`.
    #[inline]
    pub fn process(&mut self, reference: f32, wet: f32) -> f32 {
        const GATE: f32 = 3e-6; // about -55 dBFS, as a mean square
        let power = reference * reference;
        if power > GATE || (self.reference > GATE && power > self.reference * 1e-3) {
            // Plain average at first, then exponential: settles quickly.
            self.age += 1.0;
            let c = self.coeff.max(1.0 / self.age);
            self.reference += (power - self.reference) * c;
            self.wet += (wet * wet - self.wet) * c;
        }
        // Wait for ~20 ms of signal before trusting the averages.
        if self.age * self.coeff > 0.05 {
            let want = (self.reference / self.wet.max(1e-12)).sqrt();
            let want = want.clamp(1.0 / self.max_gain, self.max_gain);
            self.gain += (want - self.gain) * self.glide;
        }
        wet * self.gain
    }
}

/// Dry and wet gains for effects that are *added* to the voice.
///
/// A plain `1 - mix` / `mix` blend makes the voice quieter as the effect is
/// turned up. Here the louder of the two always stays at full level.
#[inline]
pub fn blend_gains(mix: f32) -> (f32, f32) {
    let mix = mix.clamp(0.0, 1.0);
    let k = 1.0 / mix.max(1.0 - mix);
    ((1.0 - mix) * k, mix * k)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn level_match_restores_loudness_and_ignores_pauses() {
        let mut m = LevelMatch::new(48_000.0, 24.0);
        let tone = |i: usize| (i as f32 * 0.03).sin() * 0.3;
        let mut out = vec![];
        for i in 0..48_000 {
            out.push(m.process(tone(i), tone(i) * 0.1));
        }
        let peak = out[24_000..].iter().fold(0.0f32, |a, v| a.max(v.abs()));
        assert!((peak / 0.3 - 1.0).abs() < 0.05, "{peak}");
        // Hiss left in a pause must not be raised further.
        let hiss = (0..48_000).map(|_| m.process(0.0, 0.001)).last().unwrap();
        assert!(hiss < 0.0105);
    }

    #[test]
    fn blending_never_lowers_the_louder_part() {
        assert_eq!(blend_gains(0.0), (1.0, 0.0));
        assert_eq!(blend_gains(1.0), (0.0, 1.0));
        assert_eq!(blend_gains(0.5), (1.0, 1.0));
        let (dry, wet) = blend_gains(0.2);
        assert!(dry == 1.0 && (wet - 0.25).abs() < 1e-6);
    }
}
