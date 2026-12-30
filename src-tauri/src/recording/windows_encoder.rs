//! FLAC and MP3 through the encoders Windows brings along (Media Foundation).
//!
//! The "N" editions of Windows come without them. The libraries are therefore
//! looked up when they are needed, so that Vomic itself starts everywhere.

use super::convert::{whole, Target};
use crate::error::{Result, VomicError};
use crate::types::AudioFormat;
use std::ffi::c_void;
use std::path::Path;
use windows::core::{s, w, Interface, GUID, HRESULT, HSTRING, PCSTR, PCWSTR};
use windows::Win32::Media::MediaFoundation::{
    IMFAttributes, IMFCollection, IMFMediaBuffer, IMFMediaType, IMFSample, IMFSinkWriter, MFAudioFormat_FLAC,
    MFAudioFormat_MP3, MFAudioFormat_PCM, MFMediaType_Audio, MFTranscodeContainerType_FLAC,
    MFTranscodeContainerType_MP3, MFT_ENUM_FLAG_ALL, MF_MT_AUDIO_AVG_BYTES_PER_SECOND, MF_MT_AUDIO_BITS_PER_SAMPLE,
    MF_MT_AUDIO_BLOCK_ALIGNMENT, MF_MT_AUDIO_NUM_CHANNELS, MF_MT_AUDIO_SAMPLES_PER_SECOND, MF_MT_MAJOR_TYPE,
    MF_MT_SUBTYPE, MF_TRANSCODE_CONTAINERTYPE, MF_VERSION,
};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32};

type Out = *mut *mut c_void;
/// Bit rates of the lowest and the highest quality.
const MP3_LOWEST: f32 = 96_000.0;
const MP3_HIGHEST: f32 = 320_000.0;

fn failed(what: &str) -> impl Fn(windows::core::Error) -> VomicError + '_ {
    move |e| VomicError::Audio(format!("{what}: {}", e.message()))
}

fn find(library: PCWSTR, name: PCSTR) -> Result<unsafe extern "system" fn() -> isize> {
    let missing = || VomicError::Unsupported("this Windows has no media features, only WAV can be written".into());
    unsafe {
        let library = LoadLibraryExW(library, None, LOAD_LIBRARY_SEARCH_SYSTEM32).map_err(|_| missing())?;
        GetProcAddress(library, name).ok_or_else(missing)
    }
}

/// Calls a function of the library that hands out an object.
macro_rules! make {
    ($library:expr, $name:expr, ($($arg:expr => $ty:ty),*) -> $object:ty) => {{
        let f: unsafe extern "system" fn($($ty,)* Out) -> HRESULT = std::mem::transmute(find($library, $name)?);
        let mut raw = std::ptr::null_mut();
        f($($arg,)* &mut raw).ok().map_err(failed("Windows encoder"))?;
        <$object>::from_raw(raw)
    }};
}

/// Media Foundation is in use on this thread for as long as this exists.
struct Session;

impl Session {
    fn begin() -> Result<Self> {
        unsafe {
            let start: unsafe extern "system" fn(u32, u32) -> HRESULT =
                std::mem::transmute(find(w!("mfplat.dll"), s!("MFStartup"))?);
            // Fails where the thread has been set up another way, which does as well.
            let com = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
            if let Err(e) = start(MF_VERSION, 0).ok() {
                if com {
                    CoUninitialize();
                }
                return Err(failed("Windows encoder")(e));
            }
            COM.with(|c| c.set(com));
            Ok(Self)
        }
    }
}

thread_local!(static COM: std::cell::Cell<bool> = const { std::cell::Cell::new(false) });

impl Drop for Session {
    fn drop(&mut self) {
        unsafe {
            if let Ok(f) = find(w!("mfplat.dll"), s!("MFShutdown")) {
                let stop: unsafe extern "system" fn() -> HRESULT = std::mem::transmute(f);
                let _ = stop();
            }
            if COM.with(|c| c.replace(false)) {
                CoUninitialize();
            }
        }
    }
}

pub struct Encoder {
    // Before the session, so that it is gone when that ends.
    writer: IMFSinkWriter,
    stream: u32,
    bits: u16,
    channels: u16,
    rate: u32,
    frames: u64,
    _session: Session,
}

impl Encoder {
    pub fn create(path: &Path, target: Target, channels: u16) -> Result<Self> {
        let session = Session::begin()?;
        let (kind, container) = match target.format {
            AudioFormat::Mp3 => (MFAudioFormat_MP3, MFTranscodeContainerType_MP3),
            _ => (MFAudioFormat_FLAC, MFTranscodeContainerType_FLAC),
        };
        let (bits, rate) = (target.bit_depth, target.sample_rate);
        let failed = failed("Windows encoder");
        unsafe {
            let output = offered(&kind, target, channels)?;

            let input = make!(w!("mfplat.dll"), s!("MFCreateMediaType"), () -> IMFMediaType);
            let frame = channels as u32 * bits as u32 / 8;
            input.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio).map_err(&failed)?;
            input.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM).map_err(&failed)?;
            for (key, value) in [
                (MF_MT_AUDIO_NUM_CHANNELS, channels as u32),
                (MF_MT_AUDIO_SAMPLES_PER_SECOND, rate),
                (MF_MT_AUDIO_BITS_PER_SAMPLE, bits as u32),
                (MF_MT_AUDIO_BLOCK_ALIGNMENT, frame),
                (MF_MT_AUDIO_AVG_BYTES_PER_SECOND, frame * rate),
            ] {
                input.SetUINT32(&key, value).map_err(&failed)?;
            }

            // The only one that wants the place for the object first.
            let create: unsafe extern "system" fn(Out, u32) -> HRESULT =
                std::mem::transmute(find(w!("mfplat.dll"), s!("MFCreateAttributes"))?);
            let mut raw = std::ptr::null_mut();
            create(&mut raw, 1).ok().map_err(&failed)?;
            let wishes = IMFAttributes::from_raw(raw);
            wishes.SetGUID(&MF_TRANSCODE_CONTAINERTYPE, &container).map_err(&failed)?;
            let name = HSTRING::from(path.as_os_str());
            let writer = make!(w!("mfreadwrite.dll"), s!("MFCreateSinkWriterFromURL"),
                (PCWSTR(name.as_ptr()) => PCWSTR, std::ptr::null_mut() => *mut c_void, wishes.as_raw() => *mut c_void)
                -> IMFSinkWriter);
            let stream = writer.AddStream(&output).map_err(&failed)?;
            writer.SetInputMediaType(stream, &input, None).map_err(&failed)?;
            writer.BeginWriting().map_err(&failed)?;
            Ok(Self { writer, stream, bits, channels, rate, frames: 0, _session: session })
        }
    }

    pub fn write(&mut self, samples: &[f32]) -> Result<()> {
        if samples.is_empty() {
            return Ok(());
        }
        let width = self.bits as usize / 8;
        let bytes: Vec<u8> =
            samples.iter().flat_map(|&s| whole(s, self.bits).to_le_bytes().into_iter().take(width)).collect();
        let frames = (samples.len() / self.channels as usize) as u64;
        // In units of 100 ns.
        let time = |frame: u64| (frame * 10_000_000 / self.rate as u64) as i64;
        let failed = failed("Windows encoder");
        unsafe {
            let buffer = make!(w!("mfplat.dll"), s!("MFCreateMemoryBuffer"), (bytes.len() as u32 => u32) -> IMFMediaBuffer);
            let mut place = std::ptr::null_mut();
            buffer.Lock(&mut place, None, None).map_err(&failed)?;
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), place, bytes.len());
            buffer.Unlock().map_err(&failed)?;
            buffer.SetCurrentLength(bytes.len() as u32).map_err(&failed)?;

            let sample = make!(w!("mfplat.dll"), s!("MFCreateSample"), () -> IMFSample);
            sample.AddBuffer(&buffer).map_err(&failed)?;
            sample.SetSampleTime(time(self.frames)).map_err(&failed)?;
            sample.SetSampleDuration(time(self.frames + frames) - time(self.frames)).map_err(&failed)?;
            self.writer.WriteSample(self.stream, &sample).map_err(&failed)?;
        }
        self.frames += frames;
        Ok(())
    }

    pub fn finish(self) -> Result<()> {
        unsafe { self.writer.Finalize() }.map_err(failed("Windows encoder"))
    }
}

/// The encoder setting that comes nearest to what is wanted.
fn offered(kind: &GUID, target: Target, channels: u16) -> Result<IMFMediaType> {
    let all = unsafe {
        make!(w!("mf.dll"), s!("MFTranscodeGetAudioOutputAvailableTypes"),
            (kind as *const GUID => *const GUID, MFT_ENUM_FLAG_ALL.0 as u32 => u32, std::ptr::null_mut() => *mut c_void)
            -> IMFCollection)
    };
    let bytes = (MP3_LOWEST + (MP3_HIGHEST - MP3_LOWEST) * target.quality.clamp(0.0, 1.0)) / 8.0;
    let mut best: Option<(u32, IMFMediaType)> = None;
    for i in 0..unsafe { all.GetElementCount() }.map_err(failed("Windows encoder"))? {
        let Ok(offer) = unsafe { all.GetElement(i) }.and_then(|o| o.cast::<IMFMediaType>()) else { continue };
        let value = |key: &GUID| unsafe { offer.GetUINT32(key) }.unwrap_or(0);
        if value(&MF_MT_AUDIO_NUM_CHANNELS) != channels as u32
            || value(&MF_MT_AUDIO_SAMPLES_PER_SECOND) != target.sample_rate
        {
            continue;
        }
        let off = if target.format == AudioFormat::Mp3 {
            value(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND).abs_diff(bytes as u32)
        } else if value(&MF_MT_AUDIO_BITS_PER_SAMPLE) == target.bit_depth as u32 {
            0
        } else {
            continue;
        };
        if best.as_ref().map_or(true, |(least, _)| off < *least) {
            best = Some((off, offer));
        }
    }
    best.map(|(_, offer)| offer)
        .ok_or_else(|| VomicError::Unsupported("Windows has no encoder for these settings".into()))
}
