//! Glue between the block-based processing thread and the chunk-based RVC
//! worker.
//!
//! The sidecar returns exactly as many samples as it was given and already
//! joins consecutive chunks seamlessly, so nothing is overlapped here. Converted
//! audio goes on at once; varying inference times are the concern of
//! [`super::playout`], right in front of the sound device.

use std::collections::VecDeque;

/// A block of microphone audio on its way to the RVC worker.
#[derive(Debug, Clone)]
pub struct RvcChunk {
    pub samples: Vec<f32>,
    /// The first so many samples are not new: they replace the newest ones of
    /// the chunk before. Nothing comes back for them.
    pub corrected: usize,
    /// First chunk of a stream: the sidecar must forget earlier audio.
    pub reset: bool,
    /// Which stream this belongs to; late results of an old one are dropped.
    pub stream: u64,
}

/// Chunk lengths, in units of the set length, the worker may be given. A busy
/// worker gets longer ones. There are only a few because the sidecar prepares
/// its networks for each length once (when the model loads).
const GROWTH: [usize; 5] = [16, 8, 4, 2, 1];
/// 16 times is only for chunks up to this long; 8 times is plenty for others.
pub const SHORT_CHUNK_MS: f32 = 20.0;

pub struct RvcStream {
    pending: Vec<f32>,
    /// The better version of what was sent last; see [`Self::push_filtered`].
    better: Vec<f32>,
    /// How much of the newest audio came from the noise filter.
    filtered: usize,
    /// Microphone audio whose conversion has not been handed on yet.
    original: VecDeque<f32>,
    /// How much of its end the noise filter still holds back.
    held: usize,
    converted: VecDeque<f32>,
    stream: u64,
    needs_reset: bool,
    short: usize,
}

impl RvcStream {
    pub fn new(sample_rate: u32) -> Self {
        Self {
            pending: Vec::with_capacity(sample_rate as usize),
            better: Vec::with_capacity(sample_rate as usize / 10),
            filtered: 0,
            original: VecDeque::with_capacity(sample_rate as usize * 2),
            held: 0,
            converted: VecDeque::with_capacity(sample_rate as usize * 2),
            stream: 0,
            needs_reset: true,
            short: (SHORT_CHUNK_MS * sample_rate as f32 / 1000.0) as usize,
        }
    }

    /// Forget everything; the next chunk starts a new stream.
    pub fn restart(&mut self) {
        self.pending.clear();
        self.better.clear();
        self.filtered = 0;
        self.original.clear();
        self.held = 0;
        self.converted.clear();
        self.stream += 1;
        self.needs_reset = true;
    }

    /// Samples taken in whose conversion has not been handed on yet.
    pub fn owed(&self) -> usize {
        self.original.len()
    }

    /// Add microphone audio, `voice` to convert and `original` to remember, and
    /// [`take`](Self::take) a chunk.
    pub fn push_input(
        &mut self,
        voice: &[f32],
        original: &[f32],
        chunk_len: usize,
        worker_ready: bool,
    ) -> Option<RvcChunk> {
        if !voice.is_empty() {
            self.filtered = 0;
        }
        self.pending.extend_from_slice(voice);
        self.original.extend(original);
        self.take(chunk_len, worker_ready)
    }

    /// From now on the voice comes from a noise filter that starts with `wait`
    /// samples of silence, …
    pub fn start_filter(&mut self, wait: usize) {
        self.stop_filter();
        self.original.extend(std::iter::repeat_n(0.0, wait));
        self.held = wait;
    }

    /// … or no longer. What the filter still holds is lost.
    pub fn stop_filter(&mut self) {
        self.original.truncate(self.original.len() - self.held);
        self.held = 0;
    }

    /// Keep what went into the filter.
    pub fn remember(&mut self, original: &[f32]) {
        self.original.extend(original);
        self.held += original.len();
    }

    /// Add a block from the noise filter. `better` takes the place of the audio
    /// given last, which the filter knows more about by now. Some of it may have
    /// been sent already: the next chunk then starts with the better version.
    pub fn push_filtered(&mut self, better: &[f32], newest: &[f32]) {
        let better = &better[better.len() - better.len().min(self.filtered)..];
        let kept = self.pending.len().min(better.len());
        let (sent, waiting) = better.split_at(better.len() - kept);
        let start = self.pending.len() - kept;
        self.pending[start..].copy_from_slice(waiting);
        // Both end where the sent audio ends.
        self.better.truncate(self.better.len().saturating_sub(sent.len()));
        self.better.extend_from_slice(sent);
        self.pending.extend_from_slice(newest);
        self.held = self.held.saturating_sub(newest.len());
        self.filtered = (self.filtered + newest.len()).min(self.short * 16);
    }

    /// Returns a chunk once `chunk_len` samples are ready and the worker can
    /// take one.
    ///
    /// While the worker is busy audio keeps collecting instead of being dropped,
    /// and the next chunk is 2, 4, 8 or 16 times as long: it costs hardly more to
    /// convert, so a slow machine catches up by itself without losing words.
    pub fn take(&mut self, chunk_len: usize, worker_ready: bool) -> Option<RvcChunk> {
        let chunk_len = chunk_len.max(1);
        if self.pending.len() < chunk_len {
            return None;
        }
        let growth = &GROWTH[usize::from(chunk_len > self.short)..];
        if !worker_ready {
            let limit = chunk_len * growth[0];
            if self.pending.len() > limit {
                let lost = self.pending.len() - limit;
                let first = self.original.len() - self.held - self.pending.len();
                self.pending.drain(..lost);
                self.original.drain(first..first + lost);
            }
            return None;
        }
        let reset = std::mem::replace(&mut self.needs_reset, false);
        let fits = |k: &&usize| self.pending.len() >= chunk_len * **k;
        let len = chunk_len * growth.iter().find(fits).unwrap_or(&1);
        let corrected = self.better.len();
        Some(RvcChunk {
            samples: self.better.drain(..).chain(self.pending.drain(..len)).collect(),
            corrected,
            reset,
            stream: self.stream,
        })
    }

    /// Take in converted audio.
    pub fn push_converted(&mut self, stream: u64, samples: &[f32]) {
        if stream == self.stream {
            self.converted.extend(samples);
        }
    }

    /// Hand on converted audio and what it was made from. Returns how many
    /// samples there were.
    pub fn pop(&mut self, voice: &mut [f32], original: &mut [f32]) -> usize {
        let n = self.converted.len().min(voice.len());
        for i in 0..n {
            voice[i] = self.converted.pop_front().unwrap_or(0.0).clamp(-1.0, 1.0);
            original[i] = self.original.pop_front().unwrap_or(0.0);
        }
        n
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SR: u32 = 48_000;
    const CHUNK: usize = 7680; // 160 ms

    fn push(st: &mut RvcStream, n: usize, ready: bool) -> Option<RvcChunk> {
        let x = vec![0.1; n];
        st.push_input(&x, &x, CHUNK, ready)
    }

    #[test]
    fn chunk_lengths_are_powers_of_two_of_the_set_length() {
        let mut st = RvcStream::new(SR);
        assert!(push(&mut st, CHUNK * 3 + 100, false).is_none());
        let lens = [0, 0].map(|n| push(&mut st, n, true).unwrap().samples.len());
        assert_eq!(lens, [CHUNK * 2, CHUNK]);
        assert!(push(&mut st, 0, true).is_none(), "the rest must wait");
        assert!(push(&mut st, CHUNK * 19, false).is_none());
        assert_eq!(push(&mut st, 0, true).unwrap().samples.len(), CHUNK * 8);
    }

    #[test]
    fn short_chunks_may_grow_sixteenfold() {
        let mut st = RvcStream::new(SR);
        let x = vec![0.1; 480 * 20];
        assert!(st.push_input(&x, &x, 480, false).is_none());
        assert_eq!(st.push_input(&[], &[], 480, true).unwrap().samples.len(), 480 * 16);
    }

    /// However chunks are cut, the sidecar ends up with the best version.
    #[test]
    fn filtered_audio_is_bettered_after_it_was_sent() {
        for (busy_every, chunk) in [(1, 480), (3, 480), (7, 480), (1, 960), (5, 960)] {
            let mut st = RvcStream::new(SR);
            // Every block is right in its third version.
            let version = |k: usize, v: usize| vec![k as f32 + 0.25 * (2 - v) as f32; 480];
            let mut heard: Vec<f32> = Vec::new();
            for k in 2..100 {
                st.remember(&version(k, 2));
                st.push_filtered(&[version(k - 2, 2), version(k - 1, 1)].concat(), &version(k, 0));
                if let Some(c) = st.take(chunk, k % busy_every == 0) {
                    assert!(c.corrected <= 960);
                    heard.truncate(heard.len() - c.corrected);
                    heard.extend(&c.samples);
                }
            }
            let sure = heard.len() - 960;
            assert!(sure > 480 * 70);
            assert!(heard[..sure].iter().enumerate().all(|(i, v)| *v == (i / 480 + 2) as f32));
        }
    }

    /// The filter is late; the original waits for it, also when it is switched
    /// on and off again.
    #[test]
    fn the_original_waits_for_the_filter() {
        let mut st = RvcStream::new(SR);
        let block = |k: usize| vec![k as f32 / 100.0; 480];
        let mut pairs = Vec::new();
        for k in 1..60 {
            let filtering = (20..40).contains(&k);
            match k {
                20 => st.start_filter(480),
                40 => st.stop_filter(),
                _ => {}
            }
            let chunk = if filtering {
                st.remember(&block(k));
                let late = if k == 20 { vec![0.0; 480] } else { block(k - 1) };
                st.push_filtered(&[], &late);
                st.take(480, k % 3 > 0)
            } else {
                st.push_input(&block(k), &block(k), 480, k % 3 > 0)
            };
            if let Some(c) = chunk {
                st.push_converted(c.stream, &c.samples);
            }
            let (mut voice, mut original) = ([0.0; 4800], [0.0; 4800]);
            let n = st.pop(&mut voice, &mut original);
            pairs.extend(voice[..n].iter().copied().zip(original[..n].iter().copied()));
        }
        assert!(pairs.len() > 480 * 55);
        assert!(pairs.iter().all(|(voice, original)| voice == original));
    }

    #[test]
    fn results_of_an_old_stream_are_ignored() {
        let mut st = RvcStream::new(SR);
        let c = push(&mut st, CHUNK, true).unwrap();
        assert!(c.reset);
        st.restart();
        st.push_converted(c.stream, &c.samples);
        assert_eq!(st.pop(&mut [0.0; 64], &mut [0.0; 64]), 0);
        assert!(push(&mut st, CHUNK, true).unwrap().reset);
    }

    /// The original stays in step with the voice, even when audio is lost
    /// because the worker hangs.
    #[test]
    fn the_original_belongs_to_the_converted_audio() {
        let mut st = RvcStream::new(SR);
        let ramp = |r: std::ops::Range<usize>| r.map(|i| i as f32 / 1e6).collect::<Vec<_>>();
        let x = ramp(0..CHUNK);
        let first = st.push_input(&x, &x, CHUNK, true).unwrap();
        let x = ramp(CHUNK..CHUNK * 12);
        assert!(st.push_input(&x, &x, CHUNK, false).is_none());
        let second = st.push_input(&[], &[], CHUNK, true).unwrap();
        for c in [first, second] {
            st.push_converted(c.stream, &c.samples); // an echo
        }
        let (mut voice, mut original, mut total) = (vec![0.0; 500], vec![0.0; 500], 0);
        loop {
            let n = st.pop(&mut voice, &mut original);
            if n == 0 {
                break;
            }
            assert_eq!(voice[..n], original[..n]);
            total += n;
        }
        assert_eq!((total, st.owed()), (CHUNK * 9, 0));
    }
}
