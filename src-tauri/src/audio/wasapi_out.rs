//! Playback on Windows without a full buffer in front of the device.
//!
//! Windows collects audio from every program each 10 ms. cpal keeps its buffer
//! filled to the brim, so whatever it is given waits another 22 ms. This thread
//! hands over one period at a time, and only shortly before it is collected, so
//! audio that has just been processed can still make it.
//!
//! Some devices, VB-CABLE among them, can be collected from more often than every
//! 10 ms. That is used where possible: less waiting here, and VB-CABLE passes
//! the audio on sooner too (measured 65 ms from here to a recorder, not 80).
//!
//! VB-CABLE can also be fed without Windows' mixer in between, see [`Direct`].
//! That takes another 30 ms off.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use windows::core::{w, Interface, GUID, PCWSTR};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0};
use windows::Win32::Media::Audio::{
    eCapture, eRender, AudioSessionStateActive, IAudioClient, IAudioClient3, IAudioRenderClient, IAudioSessionManager2,
    IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, AUDCLNT_E_DEVICE_IN_USE, AUDCLNT_SHAREMODE_EXCLUSIVE,
    AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
    AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, DEVICE_STATE_ACTIVE, WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ,
};
use windows::Win32::System::Threading::{
    AvRevertMmThreadCharacteristics, AvSetMmThreadCharacteristicsW, CreateEventW, WaitForSingleObject,
};

use super::devices::Found;
use super::playout::Playout;

const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;
const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;
const PCM: GUID = GUID::from_u128(0x00000001_0000_0010_8000_00aa00389b71);
/// How long before Windows collects a period it is handed over. That moment
/// moves by almost a millisecond, and sleeping is not exact either. Grows if a
/// period is missed.
const MARGIN: Duration = Duration::from_micros(2_500);
const MARGIN_STEP: Duration = Duration::from_micros(750);
const MARGIN_MAX: Duration = Duration::from_micros(7_000);
/// Shorter periods than this would only cost processor time.
const SHORTEST: Duration = Duration::from_micros(2_500);
/// A device with short periods that is still served too late gets this many in
/// advance at most.
const PERIODS_MAX: u32 = 4;
/// Periods after which a skipped collection is not going to be made up for.
const SKIP_FORGOTTEN: u32 = 50;

/// While it exists, Windows runs this thread ahead of ordinary ones.
pub struct ProAudio(HANDLE);

impl ProAudio {
    pub fn new() -> Option<Self> {
        let mut task = 0;
        // SAFETY: plain call; the handle is only given back in `drop`.
        unsafe { AvSetMmThreadCharacteristicsW(w!("Pro Audio"), &mut task) }.ok().map(Self)
    }
}

impl Drop for ProAudio {
    fn drop(&mut self) {
        // SAFETY: the handle came from AvSetMmThreadCharacteristicsW.
        let _ = unsafe { AvRevertMmThreadCharacteristics(self.0) };
    }
}

/// A playing device; stops when dropped.
pub struct Output {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for Output {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

/// Play `source` on the output device called `name`. Gives `source` back if
/// the device cannot be used this way.
#[allow(clippy::result_large_err)] // happens once, when a device cannot be opened
pub fn open(name: &str, sample_rate: u32, source: Playout) -> Result<Output, (Playout, String)> {
    let stop = Arc::new(AtomicBool::new(false));
    let (tx, rx) = crossbeam_channel::bounded(1);
    let (name, stopped) = (name.to_string(), stop.clone());
    let mut slot = Some(source);
    let (give, take) = crossbeam_channel::bounded::<Playout>(1);
    let _ = give.send(slot.take().expect("source"));
    let thread = std::thread::Builder::new()
        .name("vomic-audio-out".into())
        .spawn(move || {
            let Ok(source) = take.recv() else { return };
            // SAFETY: COM is initialised for this thread and outlives `device`.
            unsafe {
                let com = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
                let direct = passes_on_direct_audio(&name).then(|| Direct::open(&name, sample_rate));
                if let Some(Err(e)) = &direct {
                    log::info!("\"{name}\" is played through Windows' mixer: {e}");
                }
                let opened = match direct {
                    Some(Ok(direct)) => Ok(Way::Direct(direct)),
                    _ => Device::open(&name, sample_rate).map(Way::Mixer),
                };
                match opened {
                    Ok(way) => {
                        let _ = tx.send(Ok(()));
                        let played = match &way {
                            Way::Direct(device) => device.play(source, &stopped),
                            Way::Mixer(device) => device.play(source, &stopped),
                        };
                        if let Err(e) = played {
                            log::warn!("output \"{name}\" stopped: {e}");
                        }
                    }
                    Err(e) => {
                        let _ = tx.send(Err((source, e.to_string())));
                    }
                }
                if com {
                    CoUninitialize();
                }
            }
        })
        .expect("spawn output thread");
    match rx.recv() {
        Ok(Ok(())) => Ok(Output { stop, thread: Some(thread) }),
        Ok(Err(e)) => Err(e),
        Err(_) => unreachable!("the output thread always answers"),
    }
}

enum Way {
    Direct(Direct),
    Mixer(Device),
}

/// Whether `name` is a cable that is known to gain from [`Direct`].
fn passes_on_direct_audio(name: &str) -> bool {
    let name = name.to_lowercase();
    name.contains("vb-audio") && name.contains("cable")
}

/// VB-CABLE without Windows' mixer, which nobody else can play into meanwhile.
///
/// The cable holds on to a number of samples, not milliseconds. So each one is
/// handed over four times, at four times the rate: they pass sooner, and the
/// recording end, which runs at the normal rate, takes every fourth. What comes
/// out is what went in (measured 84 dB apart from everything else, as with the
/// mixer).
///
/// The delay differs by up to 20 ms with every opening. Opening it again until
/// it is short does not help: the cable keeps what it holds meanwhile and gets
/// slower with each time.
struct Direct {
    client: IAudioClient,
    render: IAudioRenderClient,
    event: HANDLE,
    period: Duration,
    /// Frames of ours per period, and how often each is handed over.
    frames: usize,
    repeat: usize,
    /// Bytes of a sample.
    bytes: usize,
}

impl Drop for Direct {
    fn drop(&mut self) {
        // SAFETY: created in `open`, not used afterwards.
        unsafe {
            let _ = self.client.Stop();
            let _ = CloseHandle(self.event);
        }
    }
}

impl Direct {
    const PERIOD: Duration = Duration::from_millis(3);
    const REPEAT: usize = 4;
    /// (bytes, bits used) of the sample formats to try.
    const FORMATS: [(usize, u16); 3] = [(3, 24), (4, 24), (2, 16)];

    fn open(name: &str, sample_rate: u32) -> windows::core::Result<Self> {
        let mut result = Err(windows::Win32::Foundation::ERROR_NOT_FOUND.into());
        // The recording end only takes exactly every fourth sample at our rate.
        let whole = recording_rate(name)? == Some(sample_rate);
        for endpoint in find(name)? {
            if in_use(&endpoint)? {
                result = Err(AUDCLNT_E_DEVICE_IN_USE.into());
                continue;
            }
            for repeat in [Self::REPEAT, 1].into_iter().skip(usize::from(!whole)) {
                for format in Self::FORMATS {
                    result = Self::open_as(&endpoint, sample_rate, repeat, format);
                    if result.is_ok() {
                        return result;
                    }
                }
            }
        }
        result
    }

    fn open_as(
        endpoint: &IMMDevice,
        sample_rate: u32,
        repeat: usize,
        (bytes, bits): (usize, u16),
    ) -> windows::core::Result<Self> {
        let rate = sample_rate * repeat as u32;
        let mut format = WAVEFORMATEXTENSIBLE {
            Format: WAVEFORMATEX {
                wFormatTag: WAVE_FORMAT_EXTENSIBLE,
                nChannels: 2,
                nSamplesPerSec: rate,
                nAvgBytesPerSec: rate * 2 * bytes as u32,
                nBlockAlign: 2 * bytes as u16,
                wBitsPerSample: 8 * bytes as u16,
                cbSize: 22,
            },
            dwChannelMask: 3,
            SubFormat: PCM,
            ..Default::default()
        };
        format.Samples.wValidBitsPerSample = bits;
        let length = Self::PERIOD.as_nanos() as i64 / 100;
        // SAFETY: COM is initialised on this thread; the calls get valid arguments.
        unsafe {
            let client: IAudioClient = endpoint.Activate(CLSCTX_ALL, None)?;
            client.Initialize(
                AUDCLNT_SHAREMODE_EXCLUSIVE,
                AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
                length,
                length,
                std::ptr::addr_of!(format).cast(),
                None,
            )?;
            let buffer = client.GetBufferSize()? as usize;
            let render: IAudioRenderClient = client.GetService()?;
            let event = CreateEventW(None, false, false, PCWSTR::null())?;
            let device = Self {
                client,
                render,
                event,
                period: Duration::from_micros(buffer as u64 * 1_000_000 / rate as u64),
                frames: buffer / repeat,
                repeat,
                bytes,
            };
            device.client.SetEventHandle(event)?;
            if buffer % repeat != 0 {
                return Err(windows::Win32::Media::Audio::AUDCLNT_E_BUFFER_SIZE_ERROR.into());
            }
            Ok(device)
        }
    }

    /// Hand over `source` until `stop`.
    fn play(&self, mut source: Playout, stop: &AtomicBool) -> windows::core::Result<()> {
        // SAFETY: COM is initialised on this thread; the calls get valid arguments.
        unsafe {
            let _priority = ProAudio::new();
            let mut audio = vec![0.0; self.frames * 2];
            self.write(&mut source, &mut audio)?;
            self.client.Start()?;
            let mut last = Instant::now();
            while !stop.load(Ordering::Relaxed) {
                // One of two buffers has just been played, the other one is next.
                if WaitForSingleObject(self.event, 200) != WAIT_OBJECT_0 {
                    self.client.GetCurrentPadding()?; // fails if the device is gone
                    continue;
                }
                if last.elapsed() > self.period * 5 / 2 {
                    source.missed();
                }
                last = Instant::now();
                self.write(&mut source, &mut audio)?;
            }
            Ok(())
        }
    }

    fn write(&self, source: &mut Playout, audio: &mut [f32]) -> windows::core::Result<()> {
        let n = self.frames * self.repeat;
        source.fill(audio, self.period.as_micros() as u64);
        // SAFETY: WASAPI hands out room for `n` stereo frames of `bytes` each.
        unsafe {
            let data = self.render.GetBuffer(n as u32)?;
            repeat_as_pcm(audio, self.repeat, self.bytes, std::slice::from_raw_parts_mut(data, n * 2 * self.bytes));
            self.render.ReleaseBuffer(n as u32, 0)
        }
    }
}

/// Stereo `audio` as little-endian integers of `bytes` bytes, each frame `repeat` times.
fn repeat_as_pcm(audio: &[f32], repeat: usize, bytes: usize, out: &mut [u8]) {
    for (frame, room) in audio.chunks_exact(2).zip(out.chunks_exact_mut(2 * bytes * repeat)) {
        for copy in room.chunks_exact_mut(2 * bytes) {
            for (sample, to) in frame.iter().zip(copy.chunks_exact_mut(bytes)) {
                let whole = ((sample.clamp(-1.0, 1.0) * 8_388_607.0).round() as i32) << 8;
                to.copy_from_slice(&whole.to_le_bytes()[4 - bytes..]);
            }
        }
    }
}

/// Whether some program is playing on `endpoint` right now. It would fall silent.
fn in_use(endpoint: &IMMDevice) -> windows::core::Result<bool> {
    // SAFETY: COM is initialised on this thread; the calls get valid arguments.
    unsafe {
        let sessions = endpoint.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)?.GetSessionEnumerator()?;
        for i in 0..sessions.GetCount()? {
            if sessions.GetSession(i)?.GetState()? == AudioSessionStateActive {
                return Ok(true);
            }
        }
        Ok(false)
    }
}

/// The rate at the recording end of the cable whose playing end is `name`.
fn recording_rate(name: &str) -> windows::core::Result<Option<u32>> {
    let cable = |name: &str| name.split_once('(').map(|(_, cable)| cable.to_string());
    let ours = cable(name);
    let ends = endpoints(true)?;
    let end = ends.iter().find(|end| ours.is_some() && cable(&end.name) == ours);
    Ok(end.and_then(|end| end.format).map(|(rate, _)| rate))
}

/// What the last [`Device::write`] left behind.
#[derive(Default)]
struct Filled {
    /// Frames in the device's buffer after writing.
    frames: u32,
    /// Periods since a collection was skipped that has not been made up for.
    skipped: Option<u32>,
}

struct Device {
    client: IAudioClient,
    render: IAudioRenderClient,
    event: HANDLE,
    period: Duration,
    /// Frames Windows collects per period, at our rate.
    frames: u32,
    capacity: u32,
}

/// How far ahead of Windows the device is kept.
struct Ahead {
    margin: Duration,
    periods: u32,
}

impl Ahead {
    fn new(period: Duration) -> Self {
        Self { margin: MARGIN.min(period * 6 / 10), periods: 1 }
    }

    /// Served too late: hand over sooner, then more at a time.
    fn grow(&mut self, period: Duration) {
        let most = MARGIN_MAX.min(period * 9 / 10);
        if self.margin < most {
            self.margin = (self.margin + MARGIN_STEP).min(most);
        } else if period < MARGIN_MAX && self.periods < PERIODS_MAX {
            self.periods += 1;
        }
    }
}

impl Drop for Device {
    fn drop(&mut self) {
        // SAFETY: created in `open`, not used afterwards.
        unsafe {
            let _ = self.client.Stop();
            let _ = CloseHandle(self.event);
        }
    }
}

impl Device {
    fn open(name: &str, sample_rate: u32) -> windows::core::Result<Self> {
        let mut result = Err(windows::Win32::Foundation::ERROR_NOT_FOUND.into());
        for endpoint in find(name)? {
            result = Self::open_endpoint(&endpoint, sample_rate);
            if result.is_ok() {
                break;
            }
        }
        result
    }

    fn open_endpoint(endpoint: &IMMDevice, sample_rate: u32) -> windows::core::Result<Self> {
        // SAFETY: COM is initialised on this thread; the calls get valid arguments.
        unsafe {
            if let Some((client, frames)) = Self::short_periods(endpoint, sample_rate) {
                return Self::finish(client, frames, frames, sample_rate);
            }
            let client: IAudioClient = endpoint.Activate(CLSCTX_ALL, None)?;
            // Windows converts if the device runs at another rate or layout.
            let format = WAVEFORMATEX {
                wFormatTag: WAVE_FORMAT_IEEE_FLOAT,
                nChannels: 2,
                nSamplesPerSec: sample_rate,
                nAvgBytesPerSec: sample_rate * 8,
                nBlockAlign: 8,
                wBitsPerSample: 32,
                cbSize: 0,
            };
            let flags = AUDCLNT_STREAMFLAGS_EVENTCALLBACK
                | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
            client.Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 0, 0, &format, None)?;
            let mut period = 0i64; // 100 ns
            client.GetDevicePeriod(Some(&mut period), None)?;
            let mix = client.GetMixFormat()?;
            let same_rate = (*mix).nSamplesPerSec == sample_rate;
            windows::Win32::System::Com::CoTaskMemFree(Some(mix as *const _));
            let exact = period as u64 * sample_rate as u64;
            // A rate converter takes a few frames more or less each time.
            let exact = exact.div_ceil(10_000_000) as u32;
            Self::finish(client, exact, exact + if same_rate { 0 } else { 32 }, sample_rate)
        }
    }

    /// Open the device with the shortest period it offers, in frames. `None` if
    /// that is no shorter than usual or the device runs in another format: then
    /// Windows would have to convert, which it does not do in this mode.
    fn short_periods(endpoint: &IMMDevice, sample_rate: u32) -> Option<(IAudioClient, u32)> {
        // SAFETY: COM is initialised on this thread; the calls get valid arguments.
        unsafe {
            let client: IAudioClient3 = endpoint.Activate(CLSCTX_ALL, None).ok()?;
            let mix = client.GetMixFormat().ok()?;
            let (rate, channels, bits) = ((*mix).nSamplesPerSec, (*mix).nChannels, (*mix).wBitsPerSample);
            let (mut usual, mut step, mut least, mut most) = (0, 0, 0, 0);
            let opened = (rate == sample_rate && channels == 2 && bits == 32)
                .then(|| client.GetSharedModeEnginePeriod(mix, &mut usual, &mut step, &mut least, &mut most))
                .and_then(windows::core::Result::ok)
                .and_then(|()| shortest(rate, usual, step, least))
                .filter(|&frames| {
                    client
                        .InitializeSharedAudioStream(AUDCLNT_STREAMFLAGS_EVENTCALLBACK, frames, mix, None)
                        .is_ok()
                });
            windows::Win32::System::Com::CoTaskMemFree(Some(mix as *const _));
            Some((client.cast().ok()?, opened?))
        }
    }

    /// `period` is what Windows collects at a time, `frames` what to have ready.
    fn finish(client: IAudioClient, period: u32, frames: u32, rate: u32) -> windows::core::Result<Self> {
        // SAFETY: COM is initialised on this thread; the calls get valid arguments.
        unsafe {
            let event = CreateEventW(None, false, false, PCWSTR::null())?;
            let render = client.SetEventHandle(event).and_then(|()| client.GetService());
            let capacity = client.GetBufferSize();
            match (render, capacity) {
                (Ok(render), Ok(capacity)) => Ok(Self {
                    client,
                    render,
                    event,
                    period: Duration::from_micros(period as u64 * 1_000_000 / rate as u64),
                    frames: frames.min(capacity),
                    capacity,
                }),
                (render, capacity) => {
                    let _ = CloseHandle(event);
                    Err(render.err().or(capacity.err()).expect("one failed"))
                }
            }
        }
    }

    /// Hand over `source` until `stop`.
    fn play(&self, mut source: Playout, stop: &AtomicBool) -> windows::core::Result<()> {
        // SAFETY: COM is initialised on this thread; the calls get valid arguments.
        unsafe {
            let _priority = ProAudio::new();
            let mut ahead = Ahead::new(self.period);
            let mut filled = Filled::default();
            self.write(&mut source, &ahead, &mut filled)?;
            self.client.Start()?;
            while !stop.load(Ordering::Relaxed) {
                // The event tells that Windows has just collected a period.
                if WaitForSingleObject(self.event, 200) != WAIT_OBJECT_0 {
                    self.client.GetCurrentPadding()?; // fails if the device is gone
                    continue;
                }
                let due = Instant::now() + self.period.saturating_sub(ahead.margin);
                std::thread::sleep(due.saturating_duration_since(Instant::now()));
                // Already the next event, and nothing was left to collect?
                let collected = WaitForSingleObject(self.event, 0) == WAIT_OBJECT_0;
                if collected && self.client.GetCurrentPadding()? == 0 {
                    source.missed();
                    ahead.grow(self.period);
                    log::debug!("output served too late, now {:?} and {} ahead", ahead.margin, ahead.periods);
                }
                self.write(&mut source, &ahead, &mut filled)?;
            }
            Ok(())
        }
    }

    /// Fill the device's buffer up for the next collection.
    ///
    /// For some devices (VB-CABLE) Windows skips a collection now and then and
    /// takes two periods at once later, mostly the next time. Until it has done
    /// so, two must be there.
    fn write(&self, source: &mut Playout, ahead: &Ahead, last: &mut Filled) -> windows::core::Result<()> {
        // SAFETY: COM is initialised on this thread; the calls get valid arguments.
        unsafe {
            let waiting = self.client.GetCurrentPadding()?;
            last.skipped = match last.skipped {
                None if last.frames > 0 && waiting >= last.frames => Some(0),
                Some(periods) if waiting > 0 && periods < SKIP_FORGOTTEN => Some(periods + 1),
                _ => None,
            };
            let wanted = self.frames * (ahead.periods + u32::from(last.skipped.is_some()));
            let n = wanted.min(self.capacity).saturating_sub(waiting);
            if n > 0 {
                let data = self.render.GetBuffer(n)?;
                // SAFETY: WASAPI hands out room for `n` stereo float frames.
                let out = std::slice::from_raw_parts_mut(data.cast::<f32>(), n as usize * 2);
                source.fill(out, ahead.margin.as_micros() as u64);
                self.render.ReleaseBuffer(n, 0)?;
            }
            last.frames = waiting + n;
            Ok(())
        }
    }
}

/// The shortest period worth using, in frames, if it is shorter than `usual`.
fn shortest(rate: u32, usual: u32, step: u32, least: u32) -> Option<u32> {
    let enough = (SHORTEST.as_micros() as u64 * rate as u64).div_ceil(1_000_000) as u32;
    let frames = enough.max(least).next_multiple_of(step.max(1));
    (least > 0 && frames < usual).then_some(frames)
}

/// Every microphone (`capture`) or output that can be used now.
pub(super) fn endpoints(capture: bool) -> windows::core::Result<Vec<Found>> {
    // SAFETY: COM is initialised first and outlives everything that uses it.
    unsafe {
        let com = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let found = (|| {
            let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let flow = if capture { eCapture } else { eRender };
            let devices = all.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE)?;
            let mut found = Vec::new();
            for i in 0..devices.GetCount()? {
                let device = devices.Item(i)?;
                let title = device.OpenPropertyStore(STGM_READ)?.GetValue(&PKEY_Device_FriendlyName)?;
                let mix = device.Activate::<IAudioClient>(CLSCTX_ALL, None).and_then(|c| c.GetMixFormat());
                let format = mix.ok().map(|mix| {
                    let format = ((*mix).nSamplesPerSec, (*mix).nChannels);
                    windows::Win32::System::Com::CoTaskMemFree(Some(mix as *const _));
                    format
                });
                found.push(Found { name: title.to_string(), format });
            }
            Ok(found)
        })();
        if com {
            CoUninitialize();
        }
        found
    }
}

/// All devices called `name`; VB-CABLE has two, and one may be taken.
fn find(name: &str) -> windows::core::Result<Vec<IMMDevice>> {
    // SAFETY: COM is initialised on this thread; the calls get valid arguments.
    unsafe {
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let devices = all.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        let mut found = Vec::new();
        for i in 0..devices.GetCount()? {
            let device = devices.Item(i)?;
            let title = device.OpenPropertyStore(STGM_READ)?.GetValue(&PKEY_Device_FriendlyName)?;
            if title.to_string() == name {
                found.push(device);
            }
        }
        Ok(found)
    }
}

#[cfg(test)]
mod tests {
    use super::super::playout::{now_us, playout};
    use super::*;

    #[test]
    fn short_periods_are_used_where_a_device_has_them() {
        assert_eq!(shortest(48_000, 480, 1, 128), Some(128)); // VB-CABLE
        assert_eq!(shortest(48_000, 480, 480, 480), None); // most USB devices
        assert_eq!(shortest(48_000, 480, 16, 48), Some(128)); // not below 2.5 ms
        assert_eq!(shortest(48_000, 480, 0, 0), None);
    }

    #[test]
    fn each_frame_is_repeated_as_whole_numbers() {
        let mut out = [0u8; 2 * 2 * 2 * 3];
        repeat_as_pcm(&[1.0, -0.5, 0.0, -2.0], 2, 3, &mut out);
        let one = [0xff, 0xff, 0x7f, 0x00, 0x00, 0xc0]; // 8388607, -4194304
        let two = [0, 0, 0, 0x01, 0x00, 0x80]; // 0, -8388607
        assert_eq!(out, [one, one, two, two].concat()[..]);
        let mut out = [0u8; 4];
        repeat_as_pcm(&[1.0, -0.5], 1, 2, &mut out);
        assert_eq!(out, [0xff, 0x7f, 0x00, 0xc0]);
    }

    #[test]
    fn only_the_cable_is_taken_over() {
        assert!(passes_on_direct_audio("CABLE Input (VB-Audio Virtual Cable)"));
        assert!(!passes_on_direct_audio("Voicemeeter Input (VB-Audio Voicemeeter VAIO)"));
        assert!(!passes_on_direct_audio("Hoparlör (USB Audio Device)"));
    }

    #[test]
    fn a_late_device_is_served_earlier_step_by_step() {
        let short = Duration::from_micros(2_666);
        let mut ahead = Ahead::new(short);
        for _ in 0..20 {
            assert!(ahead.margin < short);
            ahead.grow(short);
        }
        assert_eq!(ahead.periods, PERIODS_MAX);
        let long = Duration::from_millis(10);
        let mut ahead = Ahead::new(long);
        assert_eq!(ahead.margin, MARGIN);
        (0..20).for_each(|_| ahead.grow(long));
        assert_eq!((ahead.margin, ahead.periods), (MARGIN_MAX, 1));
    }

    /// Plays silence for 20 s, delivered in 10 ms packets like a microphone's.
    /// `VOMIC_TEST_OUTPUT="CABLE Input (VB-Audio Virtual Cable)" cargo test --lib real_device -- --ignored --nocapture`
    #[test]
    #[ignore = "needs a sound device"]
    fn real_device_is_served_in_time() {
        let name = std::env::var("VOMIC_TEST_OUTPUT").expect("VOMIC_TEST_OUTPUT");
        let (mut feeder, source) = playout(48_000);
        let stats = feeder.stats();
        let _output = open(&name, 48_000, source).map_err(|(_, e)| e).unwrap();
        let start = Instant::now();
        let mut early = 0;
        for k in 1..=2000u32 {
            let due = start + Duration::from_millis(10) * k;
            std::thread::sleep(due.saturating_duration_since(Instant::now()));
            feeder.push(&[0.0; 480], 1.0, now_us());
            if k % 200 == 0 {
                println!("{:4.0} s: {:.1} ms, {} gaps", k / 100, stats.latency_ms(), stats.gaps());
            }
            if k == 1000 {
                early = stats.gaps();
            }
        }
        assert!(stats.gaps() - early <= 1, "{} gaps in 10 s", stats.gaps() - early);
        assert!(stats.latency_ms() < 25.0);
    }
}
