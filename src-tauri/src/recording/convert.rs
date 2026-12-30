//! Rewrites a recording in another format, sample rate or bit depth, or only a
//! part of it. Works block by block, so an hour of sound needs no more memory
//! than a minute.

use super::waveform::PeakAccumulator;
use crate::audio::resample::StreamResampler;
use crate::error::{Result, VomicError};
use crate::types::AudioFormat;
use hound::{SampleFormat, WavReader, WavSpec, WavWriter};
use std::fs::File;
use std::io::{BufReader, BufWriter};
use std::path::Path;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as DecodeError;
use symphonia::core::formats::FormatReader;
use symphonia::core::io::MediaSourceStream;

/// Frames that are worked on at a time.
const BLOCK: usize = 16_384;
/// Frames the resampler takes at a time.
const CHUNK: usize = 1024;

/// What the new file should be like.
#[derive(Debug, Clone, Copy)]
pub struct Target {
    pub format: AudioFormat,
    pub bit_depth: u16,
    pub sample_rate: u32,
    /// 0 to 1, for the formats that leave something out.
    pub quality: f32,
}

/// What the new file has become; a format may not know every rate and depth.
#[derive(Debug, Clone)]
pub struct Written {
    pub frames: u64,
    pub sample_rate: u32,
    pub bit_depth: u16,
    pub peaks: Vec<f32>,
}

/// Formats this build can write.
pub fn can_write(format: AudioFormat) -> bool {
    match format {
        AudioFormat::Wav => true,
        AudioFormat::Flac | AudioFormat::Mp3 => cfg!(windows),
        AudioFormat::Ogg => false,
    }
}

/// Writes `src`, or the part of it between two moments (in ms), to `dst`.
/// Leaves nothing behind when it fails.
pub fn convert(src: &Path, dst: &Path, target: Target, part: Option<(f64, f64)>) -> Result<Written> {
    let result = write(src, dst, target, part);
    if result.is_err() {
        let _ = std::fs::remove_file(dst);
    }
    result
}

fn write(src: &Path, dst: &Path, target: Target, part: Option<(f64, f64)>) -> Result<Written> {
    if !can_write(target.format) {
        return Err(VomicError::Unsupported(format!(
            "{} cannot be written yet",
            target.format.extension().to_uppercase()
        )));
    }
    let mut source = Source::open(src)?;
    let (rate, channels) = (source.rate, source.channels);
    let (bit_depth, out_rate) = fitting(target);

    let frame_at = |ms: f64| (ms.max(0.0) / 1000.0 * rate as f64).round() as u64;
    let (from, to) = part.map_or((0, u64::MAX), |(start, end)| (frame_at(start), frame_at(end)));
    if from >= to {
        return Err(VomicError::Audio("nothing left of the recording".into()));
    }

    let mut sink = Sink::create(dst, Target { bit_depth, sample_rate: out_rate, ..target }, channels as u16)?;
    let expected = source.frames.unwrap_or(rate as u64 * 60).min(to).saturating_sub(from);
    let mut peaks = PeakAccumulator::new((expected * out_rate as u64 / rate as u64).max(1) as usize);
    let mut rates = (out_rate != rate).then(|| Rates::new(rate, out_rate, channels)).transpose()?;
    let mut frames = 0u64;
    let mut put = |samples: &[f32]| -> Result<()> {
        for frame in samples.chunks_exact(channels) {
            peaks.push(frame.iter().fold(0.0, |most, s| s.abs().max(most)));
        }
        frames += (samples.len() / channels) as u64;
        sink.write(samples)
    };

    let mut at = 0u64;
    let mut block = Vec::new();
    while at < to && source.read(&mut block)? {
        let got = (block.len() / channels) as u64;
        let start = from.clamp(at, at + got) - at;
        let end = to.clamp(at, at + got) - at;
        at += got;
        let wanted = &block[start as usize * channels..end as usize * channels];
        match rates.as_mut() {
            Some(rates) => put(&rates.push(wanted)?)?,
            None => put(wanted)?,
        }
    }
    if let Some(rates) = rates.as_mut() {
        put(&rates.finish()?)?;
    }
    if frames == 0 {
        return Err(VomicError::Audio("nothing left of the recording".into()));
    }
    sink.finish()?;
    Ok(Written { frames, sample_rate: out_rate, bit_depth, peaks: peaks.finish() })
}

/// The bit depth and rate nearest to the wanted ones that the format knows.
fn fitting(target: Target) -> (u16, u32) {
    let depth = match target.bit_depth {
        16 => 16,
        32 => 32,
        _ => 24,
    };
    let rate = target.sample_rate;
    match target.format {
        AudioFormat::Mp3 => (16, if matches!(rate, 32_000 | 44_100 | 48_000) { rate } else { 48_000 }),
        AudioFormat::Flac => (depth.min(24), if matches!(rate, 44_100 | 48_000 | 96_000) { rate } else { 48_000 }),
        _ => (depth, rate.max(8_000)),
    }
}

/* ------------------------------------------------------------------ reading */

struct Source {
    rate: u32,
    channels: usize,
    /// Length, where the file says it.
    frames: Option<u64>,
    kind: Kind,
}

enum Kind {
    Wav(WavReader<BufReader<File>>),
    Packed { format: Box<dyn FormatReader>, decoder: Box<dyn Decoder>, track: u32 },
}

impl Source {
    fn open(path: &Path) -> Result<Self> {
        let is_wav = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("wav"));
        if is_wav {
            let reader = WavReader::open(path).map_err(|e| VomicError::Io(format!("open wav: {e}")))?;
            let spec = reader.spec();
            return Ok(Self {
                rate: spec.sample_rate.max(1),
                channels: spec.channels.max(1) as usize,
                frames: Some(reader.duration() as u64),
                kind: Kind::Wav(reader),
            });
        }
        let bad = |e: DecodeError| VomicError::Audio(format!("read {}: {e}", path.display()));
        let stream = MediaSourceStream::new(Box::new(File::open(path)?), Default::default());
        let mut hint = symphonia::core::probe::Hint::new();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            hint.with_extension(ext);
        }
        let format = symphonia::default::get_probe()
            .format(&hint, stream, &Default::default(), &Default::default())
            .map_err(bad)?
            .format;
        let track = format
            .tracks()
            .iter()
            .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
            .ok_or_else(|| VomicError::Audio("no sound in the file".into()))?;
        let params = track.codec_params.clone();
        let id = track.id;
        let decoder = symphonia::default::get_codecs().make(&params, &DecoderOptions::default()).map_err(bad)?;
        Ok(Self {
            rate: params.sample_rate.unwrap_or(48_000).max(1),
            channels: params.channels.map_or(2, |c| c.count()).max(1),
            frames: params.n_frames,
            kind: Kind::Packed { format, decoder, track: id },
        })
    }

    /// The next samples, side by side per frame. False at the end.
    fn read(&mut self, out: &mut Vec<f32>) -> Result<bool> {
        out.clear();
        match &mut self.kind {
            Kind::Wav(reader) => {
                let spec = reader.spec();
                let most = BLOCK * self.channels;
                let io = |e: hound::Error| VomicError::Io(e.to_string());
                if spec.sample_format == SampleFormat::Float {
                    for s in reader.samples::<f32>().take(most) {
                        out.push(s.map_err(io)?);
                    }
                } else {
                    let full = (1i64 << (spec.bits_per_sample - 1)) as f32;
                    for s in reader.samples::<i32>().take(most) {
                        out.push(s.map_err(io)? as f32 / full);
                    }
                }
                Ok(!out.is_empty())
            }
            Kind::Packed { format, decoder, track } => loop {
                let packet = match format.next_packet() {
                    Ok(packet) => packet,
                    Err(DecodeError::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => return Ok(false),
                    Err(e) => return Err(VomicError::Audio(e.to_string())),
                };
                if packet.track_id() != *track {
                    continue;
                }
                match decoder.decode(&packet) {
                    Ok(sound) if sound.frames() > 0 => {
                        let mut samples = SampleBuffer::<f32>::new(sound.capacity() as u64, *sound.spec());
                        samples.copy_interleaved_ref(sound);
                        out.extend_from_slice(samples.samples());
                        return Ok(true);
                    }
                    Ok(_) => continue,
                    // Windows' MP3 has pieces of pure silence the decoder does not
                    // understand. Left out, everything after them would come too early.
                    Err(DecodeError::DecodeError(_)) => {
                        out.resize(packet.dur() as usize * self.channels, 0.0);
                        return Ok(true);
                    }
                    Err(e) => return Err(VomicError::Audio(e.to_string())),
                }
            },
        }
    }
}

/* ------------------------------------------------------------- another rate */

/// Changes the rate of every channel. The filter looks ahead, so nothing is delayed.
struct Rates {
    each: Vec<StreamResampler>,
    ratio: f64,
    taken: u64,
    given: u64,
}

impl Rates {
    fn new(from: u32, to: u32, channels: usize) -> Result<Self> {
        let each = (0..channels).map(|_| StreamResampler::new(from, to, CHUNK)).collect::<Result<Vec<_>>>()?;
        Ok(Self { each, ratio: to as f64 / from as f64, taken: 0, given: 0 })
    }

    fn push(&mut self, samples: &[f32]) -> Result<Vec<f32>> {
        self.taken += (samples.len() / self.each.len()) as u64;
        self.pass(samples)
    }

    /// What is still in the filter.
    fn finish(&mut self) -> Result<Vec<f32>> {
        let due = (self.taken as f64 * self.ratio).round() as u64;
        let mut out = Vec::new();
        let silence = vec![0.0; CHUNK * self.each.len()];
        while self.given < due {
            let before = self.given;
            let mut more = self.pass(&silence)?;
            if self.given > due {
                more.truncate((due - before) as usize * self.each.len());
                self.given = due;
            }
            out.extend(more);
        }
        Ok(out)
    }

    fn pass(&mut self, samples: &[f32]) -> Result<Vec<f32>> {
        let channels = self.each.len();
        let mut sides = Vec::with_capacity(channels);
        for (c, resampler) in self.each.iter_mut().enumerate() {
            let side: Vec<f32> = samples.iter().skip(c).step_by(channels).copied().collect();
            let mut out = Vec::new();
            resampler.push(&side, &mut out)?;
            sides.push(out);
        }
        let frames = sides[0].len();
        self.given += frames as u64;
        Ok((0..frames).flat_map(|i| sides.iter().map(move |side| side[i])).collect())
    }
}

/* ------------------------------------------------------------------ writing */

enum Sink {
    Wav(WavWriter<BufWriter<File>>, u16),
    #[cfg(windows)]
    Windows(super::windows_encoder::Encoder),
}

/// Whole-number samples of the wanted depth.
pub(super) fn whole(sample: f32, bits: u16) -> i32 {
    let full = (1i64 << (bits - 1)) as f32;
    (sample * full).round().clamp(-full, full - 1.0) as i32
}

impl Sink {
    fn create(path: &Path, target: Target, channels: u16) -> Result<Self> {
        match target.format {
            AudioFormat::Wav => {
                let spec = WavSpec {
                    channels,
                    sample_rate: target.sample_rate,
                    bits_per_sample: target.bit_depth,
                    sample_format: if target.bit_depth == 32 { SampleFormat::Float } else { SampleFormat::Int },
                };
                let writer = WavWriter::create(path, spec).map_err(|e| VomicError::Io(format!("wav create: {e}")))?;
                Ok(Self::Wav(writer, target.bit_depth))
            }
            #[cfg(windows)]
            _ => super::windows_encoder::Encoder::create(path, target, channels).map(Self::Windows),
            #[cfg(not(windows))]
            _ => Err(VomicError::Unsupported("only WAV can be written here".into())),
        }
    }

    fn write(&mut self, samples: &[f32]) -> Result<()> {
        match self {
            Self::Wav(writer, bits) => {
                for &s in samples {
                    if *bits == 32 { writer.write_sample(s) } else { writer.write_sample(whole(s, *bits)) }
                        .map_err(|e| VomicError::Io(e.to_string()))?;
                }
                Ok(())
            }
            #[cfg(windows)]
            Self::Windows(encoder) => encoder.write(samples),
        }
    }

    fn finish(self) -> Result<()> {
        match self {
            Self::Wav(writer, _) => writer.finalize().map_err(|e| VomicError::Io(e.to_string())),
            #[cfg(windows)]
            Self::Windows(encoder) => encoder.finish(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    const RATE: u32 = 48_000;

    fn folder() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vomic-convert-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// Three seconds of a tone, silent in the middle second.
    fn take(dir: &Path) -> PathBuf {
        let path = dir.join("take.wav");
        let spec = WavSpec { channels: 2, sample_rate: RATE, bits_per_sample: 24, sample_format: SampleFormat::Int };
        let mut writer = WavWriter::create(&path, spec).unwrap();
        for i in 0..RATE * 3 {
            let loud = if i / RATE == 1 { 0.0 } else { 0.5 };
            let v = whole((i as f32 / RATE as f32 * 440.0 * std::f32::consts::TAU).sin() * loud, 24);
            writer.write_sample(v).unwrap();
            writer.write_sample(v).unwrap();
        }
        writer.finalize().unwrap();
        path
    }

    fn all(path: &Path) -> (u32, usize, Vec<f32>) {
        let mut source = Source::open(path).unwrap();
        let (mut out, mut block) = (Vec::new(), Vec::new());
        while source.read(&mut block).unwrap() {
            out.extend_from_slice(&block);
        }
        (source.rate, source.channels, out)
    }

    fn target(format: AudioFormat, bit_depth: u16, sample_rate: u32) -> Target {
        Target { format, bit_depth, sample_rate, quality: 1.0 }
    }

    #[cfg(windows)]
    #[test]
    fn flac_holds_exactly_what_was_recorded() {
        let dir = folder();
        let src = take(&dir);
        for bits in [16, 24] {
            let dst = dir.join(format!("take{bits}.flac"));
            let written = convert(&src, &dst, target(AudioFormat::Flac, bits, RATE), None).unwrap();
            assert_eq!(&std::fs::read(&dst).unwrap()[..4], b"fLaC");
            assert_eq!((written.frames, written.bit_depth), (RATE as u64 * 3, bits));
            let (rate, channels, sound) = all(&dst);
            let (_, _, before) = all(&src);
            assert_eq!((rate, channels, sound.len()), (RATE, 2, before.len()));
            let off = sound.iter().zip(&before).fold(0.0f32, |most, (a, b)| most.max((a - b).abs()));
            assert!(off <= 0.6 / (1u32 << (bits - 1)) as f32, "{bits} bit: {off}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn mp3_is_small_and_sounds_the_same() {
        let dir = folder();
        let src = take(&dir);
        let mut sizes = Vec::new();
        for (quality, rate) in [(0.0, RATE), (1.0, RATE), (0.8, 44_100), (0.8, 96_000)] {
            let dst = dir.join(format!("take{}-{rate}.mp3", sizes.len()));
            let written = convert(&src, &dst, Target { quality, ..target(AudioFormat::Mp3, 24, rate) }, None).unwrap();
            assert_eq!(written.sample_rate, rate.min(48_000), "MP3 goes up to 48 kHz");
            sizes.push(std::fs::metadata(&dst).unwrap().len());
            let (got, channels, sound) = all(&dst);
            assert_eq!((got, channels), (written.sample_rate, 2));
            let level = |from: f32, to: f32| {
                let at = |s: f32| (s * got as f32) as usize * 2;
                let part = &sound[at(from)..at(to)];
                (part.iter().map(|s| s * s).sum::<f32>() / part.len() as f32).sqrt()
            };
            assert!((level(0.2, 0.9) - 0.354).abs() < 0.02, "{}", level(0.2, 0.9));
            assert!(level(1.2, 1.9) < 0.01, "{}", level(1.2, 1.9));
            assert!((level(2.04, 2.07) - 0.354).abs() < 0.02, "back in time: {}", level(2.04, 2.07));
        }
        assert!(sizes[0] * 2 < sizes[1], "{sizes:?}");
        assert!(sizes[1] * 5 < std::fs::metadata(&src).unwrap().len(), "{sizes:?}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn another_rate_keeps_length_and_place() {
        let dir = folder();
        let src = take(&dir);
        for rate in [44_100, 96_000] {
            let dst = dir.join(format!("take{rate}.wav"));
            let written = convert(&src, &dst, target(AudioFormat::Wav, 32, rate), None).unwrap();
            assert_eq!(written.frames, rate as u64 * 3);
            let (_, _, sound) = all(&dst);
            let left: Vec<f32> = sound.iter().step_by(2).copied().collect();
            let off = left[2000..rate as usize - 2000].iter().enumerate().fold(0.0f32, |most, (i, s)| {
                let t = (i + 2000) as f32 / rate as f32;
                most.max((s - (t * 440.0 * std::f32::consts::TAU).sin() * 0.5).abs())
            });
            assert!(off < 0.02, "{rate}: {off}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_part_of_any_format_can_be_cut_out() {
        let dir = folder();
        let src = take(&dir);
        let dst = dir.join("part.wav");
        let written = convert(&src, &dst, target(AudioFormat::Wav, 24, RATE), Some((1000.0, 2000.0))).unwrap();
        assert_eq!(written.frames, RATE as u64);
        assert!(written.peaks.iter().all(|&p| p < 0.001), "the silent second");
        assert!(convert(&src, &dst, target(AudioFormat::Wav, 24, RATE), Some((9000.0, 9500.0))).is_err());
        assert!(!dst.exists(), "nothing is left of a failed one");
        #[cfg(windows)]
        {
            let packed = dir.join("take.flac");
            convert(&src, &packed, target(AudioFormat::Flac, 24, RATE), None).unwrap();
            let part = dir.join("part.flac");
            let written = convert(&packed, &part, target(AudioFormat::Flac, 24, RATE), Some((500.0, 1500.0))).unwrap();
            assert_eq!(written.frames, RATE as u64);
            let half = written.peaks.len() / 2;
            assert!(written.peaks[half / 2] > 0.4 && written.peaks[half + half / 2] < 0.001);
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
