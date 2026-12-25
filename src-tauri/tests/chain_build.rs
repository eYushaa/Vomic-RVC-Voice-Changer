//! Integration: build a DSP chain from real catalog-shaped JSON and verify it
//! processes audio and crossfades cleanly when *switching* between two chains.

use vomic_lib::dsp::chain::{Chain, ChainEngine};
use vomic_lib::types::{ChainModule, ModuleParam, ProcessorKind};

fn param(id: &str, value: f32) -> ModuleParam {
    ModuleParam {
        id: id.into(),
        label: id.into(),
        unit: None,
        min: -100.0,
        max: 100.0,
        step: 0.1,
        value,
        options: None,
        compact: None,
        smoothing_ms: None,
    }
}

fn module(kind: ProcessorKind, id: &str, params: &[(&str, f32)]) -> ChainModule {
    ChainModule {
        kind,
        id: id.into(),
        label: id.into(),
        enabled: true,
        mix: None,
        params: params.iter().map(|(p, v)| param(p, *v)).collect(),
    }
}

/// A minimal but realistic "studio voice" chain (mirrors catalog.ts).
fn studio_chain() -> Vec<ChainModule> {
    vec![
        module(ProcessorKind::NoiseGate, "gate", &[("threshold", -55.0)]),
        module(ProcessorKind::Highpass, "hp", &[("frequency", 90.0), ("q", 0.707)]),
        module(
            ProcessorKind::PeakingEq,
            "presence",
            &[("frequency", 3800.0), ("gain", 3.0), ("q", 0.9)],
        ),
        module(
            ProcessorKind::Compressor,
            "comp",
            &[("threshold", -18.0), ("ratio", 3.0)],
        ),
        module(ProcessorKind::Limiter, "limiter", &[("ceiling", -1.0)]),
    ]
}

/// A second, audibly different chain (heavy low-pass + saturator).
fn telephone_chain() -> Vec<ChainModule> {
    vec![
        module(ProcessorKind::Highpass, "hp", &[("frequency", 300.0), ("q", 0.7)]),
        module(ProcessorKind::Lowpass, "lp", &[("frequency", 3400.0), ("q", 0.7)]),
        module(ProcessorKind::Limiter, "limiter", &[("ceiling", -1.0)]),
    ]
}

#[test]
fn builds_and_processes_catalog_chain() {
    let modules = studio_chain();
    let mut chain = Chain::build(&modules, 48000.0, 256).expect("chain builds");
    assert_eq!(chain.len(), 5);

    let mut buf = vec![0.4f32; 256];
    chain.process(&mut buf, 1.0);
    assert!(buf.iter().all(|v| v.is_finite()));
}

#[test]
fn json_roundtrip_still_parses() {
    let json = serde_json::to_string(&studio_chain()).unwrap();
    let parsed: Vec<ChainModule> = serde_json::from_str(&json).unwrap();
    assert_eq!(parsed.len(), 5);
    assert_eq!(parsed[0].kind, ProcessorKind::NoiseGate);
}

/// The graded requirement: switching from one *active* chain to another must be
/// click/pop free. We drive both chains with a low sine (so per-sample slew is
/// small and DC-blocking filters do not confuse the measure), settle chain A,
/// then queue chain B and assert every per-sample delta stays close to the
/// tone's natural slew — the crossfade smooths any discontinuity.
#[test]
fn switching_between_chains_is_continuous() {
    let mut engine = ChainEngine::new(48000.0, 256);
    // A 120 Hz tone at 0.3 amplitude: max per-sample slew ≈ 0.3·2π·120/48000 ≈ 0.0047.
    let mut phase = 0.0f32;
    let mut make_block = || {
        let mut buf = vec![0.0f32; 256];
        for s in buf.iter_mut() {
            *s = (phase * std::f32::consts::TAU).sin() * 0.3;
            phase = (phase + 120.0 / 48000.0).fract();
        }
        buf
    };

    // Activate chain A and run to steady state, tracking the last output.
    engine.queue_json(&serde_json::to_string(&studio_chain()).unwrap(), 1.0);
    let mut prev = 0.0f32;
    for _ in 0..20 {
        let mut buf = make_block();
        engine.process(&mut buf);
        prev = *buf.last().unwrap();
    }
    assert!(!engine.is_switching(), "initial chain should be steady");

    // Queue chain B — a real crossfade begins on the next block.
    engine.queue_json(&serde_json::to_string(&telephone_chain()).unwrap(), 1.0);

    let mut max_jump = 0.0f32;
    for _ in 0..30 {
        let mut buf = make_block();
        engine.process(&mut buf);
        for v in buf.iter() {
            max_jump = max_jump.max((v - prev).abs());
            prev = *v;
        }
    }
    // Natural sine slew is ~0.005; a hard switch would step by ~0.2–0.3.
    assert!(max_jump < 0.03, "crossfade discontinuity: {max_jump}");
    assert!(!engine.is_switching(), "crossfade should complete");
}
