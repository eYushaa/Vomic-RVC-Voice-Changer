//! Render every catalog effect over a WAV file, through the engine's own chain.
//!
//! ```text
//! node scripts/export-catalog.mjs catalog.json
//! cargo run --example render_effects -- catalog.json voice.wav out_dir [id,id,…]
//! ```
//!
//! Writes one 24-bit mono WAV per effect and prints level statistics, so effect
//! changes can be compared by ear and by numbers.

use vomic_lib::dsp::chain::ChainEngine;

const BLOCK: usize = 128;

fn read_mono(path: &str) -> (Vec<f32>, u32) {
    let mut r = hound::WavReader::open(path).expect("open wav");
    let spec = r.spec();
    let all: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Float => r.samples::<f32>().map(|s| s.unwrap()).collect(),
        hound::SampleFormat::Int => {
            let k = 1.0 / (1i64 << (spec.bits_per_sample - 1)) as f32;
            r.samples::<i32>().map(|s| s.unwrap() as f32 * k).collect()
        }
    };
    let ch = spec.channels as usize;
    let mono = all.chunks(ch).map(|f| f.iter().sum::<f32>() / ch as f32).collect();
    (mono, spec.sample_rate)
}

fn db(v: f32) -> f32 {
    20.0 * v.max(1e-9).log10()
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() < 3 {
        eprintln!("usage: render_effects <catalog.json> <in.wav> <out_dir> [ids]");
        std::process::exit(2);
    }
    let only: Option<Vec<&str>> = args.get(3).map(|s| s.split(',').collect());
    let catalog: Vec<serde_json::Value> =
        serde_json::from_str(&std::fs::read_to_string(&args[0]).expect("catalog")).expect("json");
    let (input, sr) = read_mono(&args[1]);
    std::fs::create_dir_all(&args[2]).expect("out dir");

    println!("{:<22} {:>7} {:>7} {:>7}", "effect", "rms dB", "peak dB", "xRT");
    std::thread::scope(|scope| {
        let jobs: Vec<_> = catalog
            .iter()
            .filter(|e| only.as_ref().is_none_or(|o| o.contains(&e["id"].as_str().unwrap())))
            .map(|e| {
                let (input, out_dir) = (&input, &args[2]);
                scope.spawn(move || {
                    let id = e["id"].as_str().unwrap();
                    let mut eng = ChainEngine::new(sr as f32, BLOCK);
                    eng.queue_json(&e["chain"].to_string(), 1.0);
                    let mut out = input.clone();
                    let t0 = std::time::Instant::now();
                    for block in out.chunks_mut(BLOCK) {
                        eng.process(block);
                    }
                    let rt = t0.elapsed().as_secs_f32() / (out.len() as f32 / sr as f32);
                    let spec = hound::WavSpec {
                        channels: 1,
                        sample_rate: sr,
                        bits_per_sample: 24,
                        sample_format: hound::SampleFormat::Int,
                    };
                    let mut w = hound::WavWriter::create(format!("{out_dir}/{id}.wav"), spec).unwrap();
                    for s in &out {
                        w.write_sample((s.clamp(-1.0, 1.0) * 8_388_607.0) as i32).unwrap();
                    }
                    w.finalize().unwrap();
                    let rms = (out.iter().map(|v| v * v).sum::<f32>() / out.len() as f32).sqrt();
                    let peak = out.iter().fold(0.0f32, |m, v| m.max(v.abs()));
                    format!("{id:<22} {:>7.1} {:>7.1} {rt:>7.3}", db(rms), db(peak))
                })
            })
            .collect();
        for j in jobs {
            println!("{}", j.join().unwrap());
        }
    });
}
