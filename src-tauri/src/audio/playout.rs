//! Hands processed audio to a sound device with as little waiting as possible.
//!
//! The device takes a fixed amount every few milliseconds. The audio arrives in
//! chunks, at times that vary, and by a clock that is not quite the device's.
//! In between sits one ring buffer, and [`Playout`] decides what to take from it:
//!
//! * If the ring runs dry, the last milliseconds are mirrored and fade out, so
//!   a gap neither clicks nor sounds like one. What arrived too late is played
//!   next: from then on there is that much more audio in reserve.
//! * If there was audio left over all the time, it is only delay. It is cut out
//!   with a crossfade, in a pause if one comes along.

use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Instant;

use once_cell::sync::Lazy;
use rtrb::{Consumer, Producer, RingBuffer};

/// Mirrored audio that covers a gap.
const COVER_MS: usize = 9;
/// Crossfade back into real audio, and over a cut.
const FADE_MS: usize = 4;
/// Leftovers below this are not worth a cut.
const WORTH_CUTTING_MS: f32 = 1.5;
/// How long audio must be left over before it is cut. Doubles whenever a cut
/// turns out to have been too much.
const PATIENCE_MS: usize = 1_500;
const PATIENCE_MAX_MS: usize = 120_000;
/// This much is always cut after the shortest time.
const TOO_MUCH_MS: usize = 20;
/// How long a cut waits for a pause in the speech.
const PAUSE_WAIT_MS: usize = 3_000;
const PAUSE_PEAK: f32 = 0.01;
/// After this much silence the next audio counts as a new start.
const FORGET_MS: usize = 100;

/// A device that takes little at a time gets this much more in reserve. Its
/// periods are too short to absorb by themselves that audio arrives unevenly.
const CUSHION_MS: usize = 3;
const SHORT_PERIOD_MS: usize = 5;

static CLOCK: Lazy<Instant> = Lazy::new(Instant::now);

/// Microseconds on a clock all audio threads share.
pub fn now_us() -> u64 {
    CLOCK.elapsed().as_micros() as u64
}

/// What the two ends of a playout tell each other and the rest of the app.
#[derive(Default)]
struct Shared {
    /// Audio to keep in reserve, in frames.
    reserve: AtomicU32,
    /// When the newest frame in the ring reached the app.
    captured_us: AtomicU64,
    latency_us: AtomicU32,
    gaps: AtomicU64,
}

/// The end that is filled by the processing thread.
pub struct Feeder {
    ring: Producer<f32>,
    shared: Arc<Shared>,
}

/// Read-only view for statistics.
#[derive(Clone)]
pub struct PlayoutStats(Arc<Shared>);

impl PlayoutStats {
    /// From the microphone's packet arriving to this moment's audio leaving.
    pub fn latency_ms(&self) -> f32 {
        self.0.latency_us.load(Ordering::Relaxed) as f32 / 1000.0
    }

    pub fn gaps(&self) -> u64 {
        self.0.gaps.load(Ordering::Relaxed)
    }
}

impl Feeder {
    /// Queue mono audio, scaled by `gain`, for both channels.
    ///
    /// `captured_us` is when its last frame was recorded, on [`now_us`].
    pub fn push(&mut self, mono: &[f32], gain: f32, captured_us: u64) {
        for &s in mono {
            if self.ring.slots() < 2 {
                break; // nobody listens
            }
            let _ = self.ring.push(s * gain);
            let _ = self.ring.push(s * gain);
        }
        self.shared.captured_us.store(captured_us, Ordering::Relaxed);
    }

    pub fn set_reserve(&self, frames: usize) {
        self.shared.reserve.store(frames as u32, Ordering::Relaxed);
    }

    pub fn stats(&self) -> PlayoutStats {
        PlayoutStats(self.shared.clone())
    }
}

/// The end that belongs to the sound device. Never blocks or allocates.
pub struct Playout {
    ring: Consumer<f32>,
    shared: Arc<Shared>,
    per_ms: usize,
    playing: bool,
    /// Frames since real audio stopped.
    silent: usize,
    /// Frames to hold back before a new start, to build up the reserve.
    wait: Option<usize>,
    /// The most recently played real audio, as a circle.
    history: Vec<[f32; 2]>,
    newest: usize,
    lowest: usize,
    observed: usize,
    /// The same for the last moments only: the least left over, and since when.
    recent: (usize, usize),
    patience: usize,
    /// Surplus to cut, and how long the cut has been waiting for a pause.
    cut: Option<(usize, usize)>,
    since_cut: usize,
}

/// A ring for up to two seconds, and its two ends.
pub fn playout(sample_rate: u32) -> (Feeder, Playout) {
    let (tx, rx) = RingBuffer::new(sample_rate as usize * 4);
    let shared = Arc::new(Shared::default());
    let per_ms = (sample_rate as usize / 1000).max(1);
    (
        Feeder { ring: tx, shared: shared.clone() },
        Playout {
            ring: rx,
            shared,
            per_ms,
            playing: false,
            silent: usize::MAX / 2,
            wait: None,
            history: vec![[0.0; 2]; COVER_MS * per_ms],
            newest: 0,
            lowest: usize::MAX,
            observed: 0,
            recent: (usize::MAX, 0),
            patience: PATIENCE_MS * per_ms,
            cut: None,
            since_cut: usize::MAX / 2,
        },
    )
}

impl Playout {
    /// Fill interleaved stereo. `lead_us`: how long until its first frame plays.
    pub fn fill(&mut self, out: &mut [f32], lead_us: u64) {
        let n = out.len() / 2;
        let ready = self.ring.slots() / 2;
        let cushion = if n <= SHORT_PERIOD_MS * self.per_ms { CUSHION_MS * self.per_ms } else { 0 };
        let reserve = self.shared.reserve.load(Ordering::Relaxed) as usize + cushion;
        if n == 0 || ready < n {
            self.cover(out);
            return;
        }
        if !self.playing {
            let fresh = self.silent > FORGET_MS * self.per_ms;
            let wait = self.wait.get_or_insert(if fresh { reserve } else { 0 });
            if *wait > 0 {
                *wait = wait.saturating_sub(n);
                self.cover(out);
                return;
            }
            self.wait = None;
            // Late by a little: the last cut took away what was needed.
            if !fresh && self.since_cut < PATIENCE_MAX_MS * self.per_ms {
                self.patience = (self.patience * 2).min(PATIENCE_MAX_MS * self.per_ms);
            }
        }

        let cut = if self.playing { self.surplus(ready - n, reserve, n) } else { 0 };
        self.take(out, cut);

        let left = self.ring.slots() / 2;
        let ahead = ((left + n) * 1000 / self.per_ms) as u64;
        let captured = self.shared.captured_us.load(Ordering::Relaxed);
        let now = (now_us() + lead_us + ahead).saturating_sub(captured).min(5_000_000) as u32;
        let before = self.shared.latency_us.load(Ordering::Relaxed);
        let smooth = if before == 0 { now } else { before - before / 16 + now / 16 };
        self.shared.latency_us.store(smooth, Ordering::Relaxed);
    }

    /// The device ran empty because it was served too late.
    pub fn missed(&self) {
        self.shared.gaps.fetch_add(1, Ordering::Relaxed);
    }

    /// Nothing to play: let the last audio fade away.
    fn cover(&mut self, out: &mut [f32]) {
        if self.playing {
            self.playing = false;
            self.silent = 0;
            self.shared.gaps.fetch_add(1, Ordering::Relaxed);
            self.forget_level();
        }
        for frame in out.chunks_mut(2) {
            frame.copy_from_slice(&mirrored(&self.history, self.newest, self.silent)[..frame.len()]);
            self.silent = self.silent.saturating_add(1);
        }
    }

    fn forget_level(&mut self) {
        self.lowest = usize::MAX;
        self.observed = 0;
        self.recent = (usize::MAX, 0);
        self.cut = None;
    }

    /// Watch how much audio is left after each period; returns what to cut now.
    fn surplus(&mut self, left: usize, reserve: usize, n: usize) -> usize {
        self.since_cut = self.since_cut.saturating_add(n);
        self.lowest = self.lowest.min(left);
        self.observed += n;
        if let Some((size, waited)) = self.cut {
            // Something was late in the meantime: it was needed after all.
            let size = size.min(self.lowest.saturating_sub(reserve));
            if (size as f32) < WORTH_CUTTING_MS * self.per_ms as f32 {
                self.forget_level();
                return 0;
            }
            if waited < PAUSE_WAIT_MS * self.per_ms && !self.is_pause(n + size) {
                self.cut = Some((size, waited + n));
                return 0;
            }
            self.forget_level();
            self.since_cut = 0;
            return size;
        }
        self.recent = (self.recent.0.min(left), self.recent.1 + n);
        let mut size = self.lowest.saturating_sub(reserve);
        let mut decide = self.observed >= self.patience;
        if self.recent.1 >= PATIENCE_MS * self.per_ms {
            let much = self.recent.0.saturating_sub(reserve);
            if much > TOO_MUCH_MS * self.per_ms {
                (size, decide) = (much, true);
            }
            self.recent = (usize::MAX, 0);
        }
        if decide {
            self.forget_level();
            if size as f32 >= WORTH_CUTTING_MS * self.per_ms as f32 {
                self.lowest = left;
                self.cut = Some((size, 0));
            }
        }
        0
    }

    fn is_pause(&mut self, frames: usize) -> bool {
        self.ring.read_chunk(frames * 2).is_ok_and(|c| {
            let (a, b) = c.as_slices();
            a.iter().chain(b).all(|v| v.abs() < PAUSE_PEAK)
        })
    }

    /// Move audio from the ring to `out`, leaving out about `cut` frames.
    fn take(&mut self, out: &mut [f32], cut: usize) {
        let n = out.len() / 2;
        let fade = (FADE_MS * self.per_ms).min(n);
        let Ok(chunk) = self.ring.read_chunk((n + cut) * 2) else { return };
        let (a, b) = chunk.as_slices();
        let at = |i: usize, ch: usize| {
            let i = i * 2 + ch;
            if i < a.len() { a[i] } else { b[i - a.len()] }
        };
        // Of all cuts of nearly that length, the one where the waves match.
        let cut = (cut - cut / 4..=cut)
            .max_by(|&x, &y| {
                let match_at = |c: usize| {
                    let (mut dot, mut energy) = (0.0f32, 1e-9f32);
                    for i in 0..fade.min(n + cut - c) {
                        dot += at(i, 0) * at(i + c, 0);
                        energy += at(i + c, 0) * at(i + c, 0);
                    }
                    dot / energy.sqrt()
                };
                if cut == 0 { std::cmp::Ordering::Equal } else { match_at(x).total_cmp(&match_at(y)) }
            })
            .unwrap_or(cut);
        let resumed = !self.playing;
        let len = self.history.len();
        for (i, frame) in out.chunks_exact_mut(2).enumerate() {
            let g = if i < fade { (i as f32 + 0.5) / fade as f32 } else { 1.0 };
            let old = if resumed && i < fade { mirrored(&self.history, self.newest, self.silent + i) } else { [0.0; 2] };
            for ch in 0..2 {
                let new = at(i + cut, ch);
                frame[ch] = if i >= fade {
                    new
                } else if resumed {
                    old[ch] * (1.0 - g) + new * g
                } else if cut > 0 {
                    at(i, ch) * (1.0 - g) + new * g
                } else {
                    new
                };
            }
        }
        chunk.commit((n + cut) * 2);
        for frame in out.chunks_exact(2) {
            self.newest = (self.newest + 1) % len;
            self.history[self.newest] = [frame[0], frame[1]];
        }
        self.playing = true;
        self.silent = 0;
    }
}

/// The history, whose newest frame is at `newest`, played backwards and fading
/// out: its `i`th frame.
fn mirrored(history: &[[f32; 2]], newest: usize, i: usize) -> [f32; 2] {
    let len = history.len();
    if i >= len {
        return [0.0; 2];
    }
    let gain = 0.5 + 0.5 * (std::f32::consts::PI * i as f32 / len as f32).cos();
    history[(newest + len - i) % len].map(|v| v * gain)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SR: u32 = 48_000;
    const PERIOD: usize = 480;

    fn sine(i: usize) -> f32 {
        0.5 * (std::f32::consts::TAU * 200.0 * i as f32 / SR as f32).sin()
    }

    /// One 10 ms packet arrives per period, except where `late(k)` periods
    /// delay it. Returns the left channel, the playout and what is in the ring.
    fn run(periods: usize, packet: impl Fn(usize) -> f32, late: impl Fn(usize) -> usize) -> (Vec<f32>, PlayoutStats, usize) {
        let (mut feeder, mut play) = playout(SR);
        let (mut out, mut sent) = (Vec::new(), 0);
        let mut buf = vec![0.0; PERIOD * 2];
        for now in 0..periods {
            while sent + late(sent) <= now {
                let block: Vec<f32> = (sent * PERIOD..(sent + 1) * PERIOD).map(&packet).collect();
                feeder.push(&block, 1.0, now_us());
                sent += 1;
            }
            play.fill(&mut buf, 0);
            out.extend(buf.chunks(2).map(|f| f[0]));
        }
        let left = play.ring.slots() / 2;
        (out, feeder.stats(), left)
    }

    fn max_jump(x: &[f32]) -> f32 {
        x.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0, f32::max)
    }

    // The sine itself moves at most 0.0131 per sample.
    const SMOOTH: f32 = 0.03;

    #[test]
    fn audio_on_time_passes_unchanged_and_without_delay() {
        let (out, stats, left) = run(300, sine, |_| 0);
        assert_eq!((stats.gaps(), left), (0, 0));
        assert!(out[PERIOD..].iter().enumerate().all(|(i, v)| (v - sine(i + PERIOD)).abs() < 1e-6));
    }

    #[test]
    fn a_late_packet_is_covered_and_nothing_is_lost() {
        let (out, stats, left) = run(100, sine, |k| usize::from(k >= 20));
        assert_eq!((stats.gaps(), left), (1, 0));
        assert!(max_jump(&out) < SMOOTH, "jump {}", max_jump(&out));
        // Later on it plays exactly one period behind.
        let i = 60 * PERIOD;
        assert!((out[i] - sine(i - PERIOD)).abs() < 1e-6);
    }

    #[test]
    fn repeated_lateness_causes_one_gap_only() {
        let (_, stats, _) = run(2000, sine, |k| usize::from(k > 10 && k % 7 == 0 || k > 10 && k % 7 == 1));
        assert!(stats.gaps() <= 2, "gaps {}", stats.gaps());
    }

    #[test]
    fn delay_from_a_slow_moment_is_cut_out_again() {
        // The worker stalls once for 200 ms, then delivers everything at once.
        let late = |k: usize| if (50..70).contains(&k) { 70 - k } else { 0 };
        let (out, stats, left) = run(1200, sine, late);
        assert_eq!(stats.gaps(), 1);
        assert!(left < PERIOD, "left {left}");
        assert!(max_jump(&out) < SMOOTH, "jump {}", max_jump(&out));
    }

    /// Even if cuts have turned out wrong before.
    #[test]
    fn delay_stays_small_when_the_device_keeps_missing_periods() {
        let (mut feeder, mut play) = playout(SR);
        play.patience = PATIENCE_MAX_MS * play.per_ms;
        let mut buf = vec![0.0; PERIOD * 2];
        for k in 0..6000 {
            feeder.push(&[0.3; PERIOD], 1.0, now_us());
            if k % 100 != 0 {
                play.fill(&mut buf, 0);
            }
            assert!(play.ring.slots() / 2 <= 12 * PERIOD, "{} at {k}", play.ring.slots() / 2);
        }
    }

    #[test]
    fn a_cut_waits_for_a_pause() {
        let late = |k: usize| if (50..70).contains(&k) { 70 - k } else { 0 };
        // Speech with a pause from 3.0 s to 3.5 s.
        let voice = |i: usize| if (300 * PERIOD..350 * PERIOD).contains(&i) { 0.0 } else { sine(i) };
        let (out, _, left) = run(420, voice, late);
        assert!(left < PERIOD, "left {left}");
        let pause = out[250 * PERIOD..].iter().filter(|v| **v == 0.0).count();
        assert!(pause < 35 * PERIOD, "the pause was shortened, not the speech: {pause}");
    }

    /// 10 ms packets that come up to 2 ms late, collected 128 frames at a time.
    #[test]
    fn a_device_with_short_periods_rides_out_small_delays() {
        let (mut feeder, mut play) = playout(SR);
        let (mut out, mut sent) = (Vec::new(), 0);
        let mut buf = vec![0.0; 128 * 2];
        for k in 0..3750 {
            let now = k * 128;
            while sent * PERIOD + (sent * 37 % 97) <= now {
                let block: Vec<f32> = (sent * PERIOD..(sent + 1) * PERIOD).map(sine).collect();
                feeder.push(&block, 1.0, now_us());
                sent += 1;
            }
            play.fill(&mut buf, 0);
            out.extend(buf.chunks(2).map(|f| f[0]));
        }
        assert_eq!(feeder.stats().gaps(), 0);
        assert!(max_jump(&out[PERIOD * 2..]) < SMOOTH);
        assert!(play.ring.slots() / 2 < PERIOD * 2);
    }

    #[test]
    fn a_reserve_is_built_up_and_kept() {
        let (mut feeder, mut play) = playout(SR);
        feeder.set_reserve(PERIOD);
        let mut buf = vec![0.0; PERIOD * 2];
        for k in 0..600 {
            feeder.push(&[0.3; PERIOD], 1.0, now_us());
            play.fill(&mut buf, 0);
            assert_eq!(play.playing, k > 0);
        }
        assert_eq!(play.ring.slots() / 2, PERIOD);
    }
}
