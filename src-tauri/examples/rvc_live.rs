//! Run a WAV file through live AI voice conversion exactly as the engine does:
//! same sidecar client, same worker hand-over, same playback, real time. The
//! microphone delivers and the sound device collects a packet every 10 ms.
//!
//! ```text
//! cargo run --release --example rvc_live -- python.exe python/rvc_service.py \
//!     voice.pth voice.index in.wav out.wav [transpose] [chunk ms] [crossfade ms] [phase ms]
//! ```

use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use vomic_lib::audio::playout::{now_us, playout};
use vomic_lib::audio::rvc_stream::{RvcChunk, RvcStream};
use vomic_lib::rvc::RvcClient;
use vomic_lib::types::{InferenceDevice, Precision, RvcSettings};

/// How long before it plays a period is handed over (see `wasapi_out.rs`).
const MARGIN_MS: f64 = 2.5;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    if a.len() < 6 {
        eprintln!("usage: rvc_live <python> <rvc_service.py> <pth> <index> <in.wav> <out.wav> [st] [chunk ms] [crossfade ms]");
        std::process::exit(2);
    }
    let number = |i: usize, default: f32| a.get(i).map_or(default, |s| s.parse().expect("number"));
    let base = RvcSettings::default();
    let settings = RvcSettings {
        transpose: number(6, 0.0),
        chunk_ms: number(7, base.chunk_ms),
        crossfade_ms: number(8, base.crossfade_ms),
        device: InferenceDevice::Cuda,
        precision: Precision::Fp16,
        gpu_first: std::env::var_os("VOMIC_GPU_FIRST").is_some(),
        ..base
    };
    let mut wav = hound::WavReader::open(&a[4]).expect("open wav");
    let spec = wav.spec();
    assert_eq!((spec.channels, spec.bits_per_sample), (1, 16), "need 16-bit mono");
    let input: Vec<f32> = wav.samples::<i16>().map(|s| s.unwrap() as f32 / 32768.0).collect();
    let sr = spec.sample_rate;

    let client = Arc::new(RvcClient::new());
    let script = PathBuf::from(&a[1]);
    client.configure(PathBuf::from(&a[0]), script.clone(), script.parent().map(Into::into));
    client
        .load_model(&a[2], Some(a[3].as_str()), &settings, |p, phase, msg| {
            println!("{:>3.0}% {phase} {}", p * 100.0, msg.unwrap_or(""))
        })
        .expect("load model");

    let (in_tx, in_rx) = crossbeam_channel::bounded::<RvcChunk>(1);
    let (out_tx, out_rx) = crossbeam_channel::bounded::<RvcChunk>(4);
    let (worker, cfg) = (client.clone(), settings.clone());
    let thread = std::thread::spawn(move || {
        let mut ms = Vec::new();
        for mut chunk in in_rx {
            let t = Instant::now();
            chunk.samples = worker.convert(&chunk.samples, sr, &cfg, chunk.reset, chunk.corrected).expect("convert");
            ms.push(t.elapsed().as_secs_f32() * 1000.0);
            let _ = out_tx.try_send(chunk);
        }
        ms.sort_by(f32::total_cmp);
        ms
    });

    let chunk_len = (settings.chunk_ms / 1000.0 * sr as f32) as usize;
    // The device collects this long after the microphone delivers.
    let phase = number(9, 5.0) as f64 / 1000.0;
    let packet = sr as usize / 100;
    let (mut feeder, mut device) = playout(sr);
    let mut stream = RvcStream::new(sr);
    let mut out = Vec::with_capacity(input.len());
    let (mut voice, mut original, mut period) = (vec![0.0; 128], vec![0.0; 128], vec![0.0; packet * 2]);
    let start = Instant::now();
    let (mut arrived, mut played) = (0, 0);
    while (played + 1) * packet <= input.len() {
        let now = start.elapsed().as_secs_f64();
        let block = if now >= (arrived + 1) as f64 * 0.01 && (arrived + 1) * packet <= input.len() {
            arrived += 1;
            &input[(arrived - 1) * packet..arrived * packet]
        } else {
            &[]
        };
        if let Some(chunk) = stream.push_input(block, block, chunk_len, !in_tx.is_full()) {
            let _ = in_tx.try_send(chunk);
        }
        while let Ok(c) = out_rx.try_recv() {
            stream.push_converted(c.stream, &c.samples);
        }
        loop {
            let n = stream.pop(&mut voice, &mut original);
            if n == 0 {
                break;
            }
            feeder.push(&voice[..n], 1.0, now_us());
        }
        // Period `played` is heard from 10 ms * played + phase on.
        if now >= played as f64 * 0.01 + phase - MARGIN_MS / 1000.0 {
            let gaps = feeder.stats().gaps();
            device.fill(&mut period, 0);
            if feeder.stats().gaps() > gaps {
                println!("gap at {:.2} s", played as f64 * 0.01);
            }
            out.extend(period.chunks(2).map(|f| f[0]));
            played += 1;
        }
        std::thread::sleep(Duration::from_micros(300));
    }
    // In the file, what is heard at time t is at t.
    let lead = (phase * sr as f64) as usize;
    out.splice(0..0, std::iter::repeat(0.0).take(lead));
    drop(in_tx);
    let ms = thread.join().unwrap();
    println!(
        "{} chunks, round trip ms: median {:.0}, p95 {:.0}, max {:.0}; gaps while playing: {}",
        ms.len(),
        ms[ms.len() / 2],
        ms[ms.len() * 95 / 100],
        ms[ms.len() - 1],
        feeder.stats().gaps()
    );
    let mut w = hound::WavWriter::create(&a[5], spec).expect("create wav");
    out.iter().for_each(|s| w.write_sample((s.clamp(-1.0, 1.0) * 32767.0) as i16).unwrap());
    w.finalize().unwrap();
    client.shutdown();
}
