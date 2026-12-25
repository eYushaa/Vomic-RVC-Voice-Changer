//! Noise filter: keeps the voice, removes the room (fans, keyboard, traffic…).
//!
//! [`NoiseFilter`] works on 10 ms blocks with the network in
//! [`super::noise_net`]. Frames of 20 ms overlap by half. What the network says
//! about a frame is best once it has heard two more, and four more are there
//! for everything that goes into it. Fewer will do: the network is asked what it
//! would say if the past came back in a mirror, fading, and missing frames are
//! left out. How long to wait is the caller's choice; later, better versions of
//! a block can be had as well. The AI voice wants them, as it hears the last two
//! seconds again for every block.
//!
//! [`Denoise`] wraps it as an ordinary effect for any block length.
//!
//! Nothing allocates after `prepare`.

use super::noise_net::{Advice, Bin, NoiseNet, BINS, FINE, TAPS};
use super::Processor;
use crate::types::ProcessorKind;
use rustfft::{Fft, FftPlanner};
use std::f32::consts::PI;
use std::sync::Arc;

/// Mean square below which a block counts as digital silence (-90 dB).
const SILENCE: f32 = 1e-9;
/// Silent blocks after which the network rests.
const REST_AFTER: u32 = 10;
/// Blocks after which nothing worth mentioning improves any more.
const BEST: usize = 3;
/// Blocks after which nothing changes at all.
const FINAL: usize = 5;
/// Blocks the app waits. Every one of them is heard as delay.
const WAIT: usize = 1;

pub struct NoiseFilter {
    net: NoiseNet,
    fft: Arc<dyn Fft<f32>>,
    ifft: Arc<dyn Fft<f32>>,
    work: Vec<Bin>,
    /// Samples per 10 ms.
    hop: usize,
    window: Vec<f32>,
    frame: Vec<Bin>,
    spectrum: Box<[Bin; BINS]>,
    previous: Vec<f32>,
    /// The last frames as they were heard, and what the network said after each
    /// of them: rings, `now` is the newest place.
    heard: Vec<Vec<Bin>>,
    advice: Vec<Advice>,
    /// Made-up next frames, as many as nobody waits for, and what the network
    /// says to them. Without them a click would be let through at first.
    made_up: Vec<[Bin; BINS]>,
    guesses: Vec<Advice>,
    now: usize,
    out: Vec<f32>,
    /// Blocks between hearing a block and giving its first version.
    wait: usize,
    /// How much of the noise stays (0 = nothing).
    stays: f32,
    silent: u32,
}

impl NoiseFilter {
    /// `wait` is 1 to 5 blocks: 1 is quick, 2 good, more hardly better.
    pub fn new(sample_rate: f32, wait: usize) -> Self {
        // 20 ms frames give bins of 50 Hz at every rate, as the network wants.
        let hop = (sample_rate / 100.0).round().max(16.0) as usize;
        let n = 2 * hop;
        let mut planner = FftPlanner::new();
        let (fft, ifft) = (planner.plan_fft_forward(n), planner.plan_fft_inverse(n));
        let scratch = fft.get_inplace_scratch_len().max(ifft.get_inplace_scratch_len());
        let window = (0..n)
            .map(|i| (PI * (i as f32 + 0.5) / n as f32).sin())
            .map(|s| (0.5 * PI * s * s).sin());
        let ring = FINAL + 3;
        let wait = wait.clamp(1, FINAL);
        let guesses = 3usize.saturating_sub(wait);
        Self {
            net: NoiseNet::new(),
            fft,
            ifft,
            work: vec![Bin::default(); scratch],
            hop,
            window: window.collect(),
            frame: vec![Bin::default(); n],
            spectrum: Box::new([Bin::default(); BINS]),
            previous: vec![0.0; hop],
            heard: vec![vec![Bin::default(); hop + 1]; ring],
            advice: vec![Advice::default(); ring],
            made_up: vec![[Bin::default(); BINS]; guesses],
            guesses: vec![Advice::default(); guesses],
            now: 0,
            out: vec![0.0; hop * (BEST + 1)],
            wait,
            stays: 0.0,
            silent: 0,
        }
    }

    /// Samples per block.
    pub fn hop(&self) -> usize {
        self.hop
    }

    pub fn wait(&self) -> usize {
        self.wait
    }

    /// 0 leaves everything, 1 removes all it can; in between the noise becomes
    /// up to 40 dB quieter.
    pub fn set_amount(&mut self, amount: f32) {
        let amount = amount.clamp(0.0, 1.0);
        self.stays = if amount > 0.995 { 0.0 } else { super::db_to_gain(-40.0 * amount) };
    }

    pub fn reset(&mut self) {
        self.net.reset();
        self.previous.fill(0.0);
        self.forget();
        self.silent = 0;
    }

    fn forget(&mut self) {
        self.heard.iter_mut().for_each(|v| v.fill(Bin::default()));
        for a in &mut self.advice {
            a.gains.fill(0.0);
            a.taps.fill([Bin::default(); TAPS]);
        }
    }

    /// Take in the next [`hop`](Self::hop) samples. Returns better versions of
    /// the blocks given last, and the first version of the block that is
    /// [`wait`](Self::wait) older than this one.
    pub fn process(&mut self, block: &[f32]) -> (&[f32], &[f32]) {
        let hop = self.hop;
        debug_assert_eq!(block.len(), hop);
        let better = BEST.saturating_sub(self.wait);
        let quiet = block.iter().map(|v| v * v).sum::<f32>() < SILENCE * hop as f32;
        self.silent = if quiet { self.silent.saturating_add(1) } else { 0 };
        self.out.fill(0.0);
        if self.silent > REST_AFTER {
            if self.silent == REST_AFTER + 1 {
                self.forget();
            }
            self.previous.copy_from_slice(block);
        } else {
            self.hear(block);
            // Every block is the end of one frame and the start of the next.
            for age in self.wait - 1..=self.wait + better {
                self.voice(age);
                let (rise, fall) = self.window.split_at(hop);
                // The oldest block comes first.
                if age >= self.wait {
                    let at = (self.wait + better - age) * hop;
                    let y = self.out[at..at + hop].iter_mut().zip(&self.frame[hop..]);
                    y.zip(fall).for_each(|((y, x), w)| *y += x.re * w);
                }
                if age < self.wait + better {
                    let at = (self.wait + better - age - 1) * hop;
                    let y = self.out[at..at + hop].iter_mut().zip(&self.frame[..hop]);
                    y.zip(rise).for_each(|((y, x), w)| *y += x.re * w);
                }
            }
        }
        self.out[..(better + 1) * hop].split_at(better * hop)
    }

    fn hear(&mut self, block: &[f32]) {
        let heard = self.previous.iter().chain(block);
        for ((to, x), w) in self.frame.iter_mut().zip(heard).zip(&self.window) {
            *to = Bin::new(x * w, 0.0);
        }
        self.previous.copy_from_slice(block);
        self.fft.process_with_scratch(&mut self.frame, &mut self.work);
        self.now = (self.now + 1) % self.heard.len();
        let scale = 1.0 / (2 * self.hop) as f32;
        let keep = &mut self.heard[self.now];
        keep.iter_mut().zip(&self.frame).for_each(|(to, from)| *to = from * scale);
        self.spectrum.fill(Bin::default());
        self.spectrum.iter_mut().zip(keep.iter()).for_each(|(to, from)| *to = *from);
        self.net.run(&self.spectrum, &mut self.advice[self.now]);

        let (mut before, mut fade) = (self.now, 1.0);
        for next in &mut self.made_up {
            before = (before + self.heard.len() - 1) % self.heard.len();
            fade *= 0.5;
            let heard = self.heard[before].iter();
            next.iter_mut().zip(heard).for_each(|(to, from)| *to = from * fade);
        }
        if !self.made_up.is_empty() {
            self.net.guess(&self.made_up, &mut self.guesses);
        }
    }

    /// The voice in the frame `age` blocks ago, as samples in `self.frame`.
    fn voice(&mut self, age: usize) {
        let hop = self.hop;
        let (now, ring) = (self.now, self.heard.len());
        let ago = |age: usize| (now + ring - age) % ring;
        let (frames, advice, frame) = (&self.heard, &self.advice, &mut self.frame);
        // Advice is meant for two frames earlier.
        let guesses = &self.guesses;
        let advice = |age: usize| match (age, guesses.len()) {
            (0 | 1, 1..) => &guesses[(1 - age).min(guesses.len() - 1)],
            _ => &advice[ago(age.saturating_sub(2))],
        };
        let (heard, own) = (&frames[ago(age)], advice(age));
        for (k, to) in frame[..=hop].iter_mut().enumerate() {
            // Beyond 24 kHz the highest bins decide.
            *to = heard[k] * own.gains[k.min(BINS - 2)];
        }
        let fine = &mut frame[..FINE.min(hop + 1)];
        fine.fill(Bin::default());
        for t in 0..TAPS {
            let Some(from) = (age + 2).checked_sub(t) else { continue };
            let (heard, gains) = (&frames[ago(from)], &advice(from).gains);
            for (k, to) in fine.iter_mut().enumerate() {
                *to += heard[k] * gains[k] * own.taps[k][t];
            }
        }
        for k in 0..=hop {
            let v = frame[k] + (heard[k] - frame[k]) * self.stays;
            frame[k] = v;
            if k > 0 && k < hop {
                frame[2 * hop - k] = v.conj();
            }
        }
        self.ifft.process_with_scratch(frame, &mut self.work);
    }
}

/// The noise filter as an effect.
pub struct Denoise {
    filter: NoiseFilter,
    rate: f32,
    waiting: Vec<f32>,
    ready: Vec<f32>,
    at: usize,
}

impl Denoise {
    pub fn new(sample_rate: f32) -> Self {
        let filter = NoiseFilter::new(sample_rate, WAIT);
        let hop = filter.hop();
        Self { filter, rate: sample_rate, waiting: vec![0.0; hop], ready: vec![0.0; hop], at: 0 }
    }

    /// Take in `x` and hand on every block that it completes as
    /// [`NoiseFilter::process`] does. Not to be mixed with `process`.
    pub fn feed(&mut self, x: &[f32], mut each: impl FnMut(&[f32], &[f32])) {
        for v in x {
            self.waiting[self.at] = *v;
            self.at += 1;
            if self.at == self.waiting.len() {
                self.at = 0;
                let (better, newest) = self.filter.process(&self.waiting);
                each(better, newest);
            }
        }
    }

    /// How late the sound comes out of [`Self::feed`], in samples, not counting
    /// the time until a block is full.
    pub fn wait(&self) -> usize {
        self.filter.wait() * self.filter.hop()
    }

    /// How late the sound comes out of `process`, in samples.
    pub fn delay(&self) -> usize {
        self.wait() + self.filter.hop()
    }
}

impl Processor for Denoise {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        if sample_rate != self.rate {
            let stays = self.filter.stays;
            *self = Self::new(sample_rate);
            self.filter.stays = stays;
        }
    }

    fn process(&mut self, buf: &mut [f32]) {
        for v in buf {
            self.waiting[self.at] = std::mem::replace(v, self.ready[self.at]);
            self.at += 1;
            if self.at == self.waiting.len() {
                self.at = 0;
                let (_, newest) = self.filter.process(&self.waiting);
                self.ready.copy_from_slice(newest);
            }
        }
    }

    fn reset(&mut self) {
        self.filter.reset();
        self.ready.fill(0.0);
        self.at = 0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        if id == "amount" {
            self.filter.set_amount(value);
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Denoise
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 1.5 s at 48 kHz: a voice with fan and keyboard noise, the same cleaned by
    /// the original network, and the voice alone.
    fn recording() -> [Vec<f32>; 3] {
        let all: Vec<f32> = include_bytes!("../../tests/data/noise_filter.i16")
            .chunks_exact(2)
            .map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32767.0)
            .collect();
        let n = all.len() / 3;
        [0, 1, 2].map(|i| all[i * n..(i + 1) * n].to_vec())
    }

    /// How far `x` stands above its difference from `y`, in dB.
    fn likeness(x: &[f32], y: &[f32]) -> f32 {
        let power = |v: f32, w: f32| v + w * w;
        let apart = x.iter().zip(y).map(|(a, b)| a - b).fold(1e-12, power);
        10.0 * (x.iter().copied().fold(0.0, power) / apart).log10()
    }

    /// All first versions, and what remains of them once they were bettered.
    fn run(filter: &mut NoiseFilter, x: &[f32]) -> (Vec<f32>, Vec<f32>) {
        let (mut first, mut last) = (Vec::new(), Vec::new());
        for block in x.chunks_exact(filter.hop()) {
            let (better, newest) = filter.process(block);
            first.extend_from_slice(newest);
            last.truncate(last.len() - better.len().min(last.len()));
            last.extend_from_slice(&better[better.len() - better.len().min(first.len() - newest.len())..]);
            last.extend_from_slice(newest);
        }
        let late = filter.wait() * filter.hop();
        (first.split_off(late), last.split_off(late))
    }

    #[test]
    fn does_what_the_original_network_does() {
        let [noisy, original, voice] = recording();
        let (done, _) = run(&mut NoiseFilter::new(48_000.0, FINAL), &noisy);
        let same = likeness(&original[..done.len()], &done);
        let before = likeness(&voice, &noisy);
        println!("same {same:.1} dB; voice {before:.1} -> {:.1}", likeness(&voice, &done));
        assert!(same > 35.0, "{same}");
        for (wait, better) in [(1, 2.5), (2, 3.5), (3, 4.0)] {
            let (first, last) = run(&mut NoiseFilter::new(48_000.0, wait), &noisy);
            let [first, last] = [first, last].map(|x| likeness(&voice, &x));
            println!("after {wait}: {first:.1}, bettered {last:.1}");
            assert!(first > before + better && last >= first, "{wait}: {first} {last}");
        }
    }

    /// A click in a pause is gone at once, not only when it is bettered.
    #[test]
    fn lets_no_click_through() {
        let mut filter = NoiseFilter::new(48_000.0, WAIT);
        let mut seed = 1u32;
        let clicks: Vec<f32> = (0..96_000)
            .map(|i| {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let noise = (seed >> 16) as f32 / 32_768.0 - 1.0;
                noise * (0.0005 + 0.3 * (-((i % 14_500) as f32) / 150.0).exp())
            })
            .collect();
        let (first, _) = run(&mut filter, &clicks);
        let power = |x: &[f32]| x.iter().map(|v| v * v).sum::<f32>();
        let left = 10.0 * (power(&first[24_000..]) / power(&clicks[24_000..])).log10();
        println!("{left:.1} dB of the clicks are left");
        assert!(left < -20.0, "{left}");
    }

    /// It shares a thread with the audio: there must be plenty of time left.
    #[test]
    fn is_quick() {
        let [noisy, ..] = recording();
        let mut filter = NoiseFilter::new(48_000.0, WAIT);
        let mut times: Vec<f32> = noisy
            .chunks_exact(480)
            .map(|block| {
                let started = std::time::Instant::now();
                filter.process(block);
                started.elapsed().as_secs_f32() * 1000.0
            })
            .collect();
        times.sort_by(f32::total_cmp);
        println!("median {:.2} ms, slowest {:.2} ms per 10 ms", times[75], times[149]);
        // Other tests keep the processor busy meanwhile.
        assert!(cfg!(debug_assertions) || times[15] < 5.0);
    }

    #[test]
    fn as_an_effect_it_does_the_same_for_any_block_length() {
        let [noisy, ..] = recording();
        let (same, _) = run(&mut NoiseFilter::new(48_000.0, WAIT), &noisy);
        let mut effect = Denoise::new(48_000.0);
        let mut x = noisy;
        for block in x.chunks_mut(333) {
            effect.process(block);
        }
        let late = effect.delay();
        assert!(likeness(&same[..x.len() - late], &x[late..]) > 60.0);
    }

    #[test]
    fn amount_limits_how_much_is_removed() {
        let mut x = 1u32;
        let hiss: Vec<f32> = std::iter::repeat_with(|| {
            x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (x >> 16) as f32 / 65536.0 * 0.02 - 0.01
        })
        .take(48_000)
        .collect();
        let level = |v: &[f32]| 10.0 * (v.iter().map(|s| s * s).sum::<f32>() / v.len() as f32).log10();
        let removed = |amount: f32| {
            let mut f = NoiseFilter::new(48_000.0, 2);
            f.set_amount(amount);
            level(&hiss) - level(&run(&mut f, &hiss).0[24_000..])
        };
        let [none, some, all] = [0.0, 0.25, 1.0].map(removed);
        println!("{none:.1} {some:.1} {all:.1} dB quieter");
        assert!(none.abs() < 0.1 && (some - 10.0).abs() < 1.5 && all > 30.0);
    }

    #[test]
    fn other_sample_rates_work_too() {
        for rate in [16_000.0, 44_100.0, 96_000.0] {
            let mut f = NoiseFilter::new(rate, 2);
            let tone = |i: usize| (i as f32 * 0.03).sin() * 0.1;
            let x: Vec<f32> = (0..rate as usize).map(tone).collect();
            f.set_amount(0.0);
            assert!(likeness(&x[..x.len() - 2 * f.hop()], &run(&mut f, &x).0) > 40.0, "{rate}");
        }
    }

    #[test]
    fn rests_in_silence_and_wakes_up() {
        let [noisy, ..] = recording();
        let mut f = NoiseFilter::new(48_000.0, 2);
        let (done, _) = run(&mut f, &vec![0.0; 48_000]);
        assert!(done.iter().all(|v| v.abs() < 1e-6));
        let (done, _) = run(&mut f, &noisy);
        assert!(done.iter().any(|v| v.abs() > 0.05));
    }
}
