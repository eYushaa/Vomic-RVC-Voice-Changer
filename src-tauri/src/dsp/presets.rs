//! `ChainModule` → concrete [`Processor`] interpreter.
//!
//! This is the single place that maps a declarative [`ProcessorKind`] to a
//! real DSP object and applies the module's parameters. The frontend's
//! `set_effect(effectId, chainJson, intensity)` flows straight through here,
//! so the exact same JSON the UI renders is what the engine runs.

use super::autowah::AutoWah;
use super::biquad::{EqBand, FilterKind};
use super::bitcrush::Bitcrush;
use super::comms::RadioComms;
use super::delay::Delay;
use super::denoise::Denoise;
use super::distortion::Distortion;
use super::dynamics::{Agc, Compressor, DeEsser, Limiter};
use super::filter_blocks::{
    CathedralFilter, MegaphoneFilter, RadioFilter, SpaceFilter, TelephoneFilter, UnderwaterFilter,
    VintageTape,
};
use super::gate::NoiseGate;
use super::modulation::{Chorus, Flanger, Phaser};
use super::pitch::FormantShifter;
use super::psola::PitchShifter;
use super::reverb::Reverb;
use super::ring_mod::RingMod;
use super::saturation::Saturation;
use super::spatial::Spatial;
use super::sub_synth::SubSynth;
use super::vocoder::Vocoder;
use super::Processor;
use crate::error::Result;
use crate::types::{ChainModule, ProcessorKind};

/// Instantiate a processor for `kind`, prepare it for the run rate, then apply
/// every declared parameter. Returns an error only for an impossible kind.
pub fn make_processor(
    kind: ProcessorKind,
    module: &ChainModule,
    sample_rate: f32,
    max_block: usize,
) -> Result<Box<dyn Processor>> {
    let mut p: Box<dyn Processor> = match kind {
        ProcessorKind::NoiseGate => Box::new(NoiseGate::new()),
        ProcessorKind::Denoise => Box::new(Denoise::new(sample_rate)),
        ProcessorKind::Highpass => Box::new(EqBand::new(FilterKind::Highpass)),
        ProcessorKind::Lowpass => Box::new(EqBand::new(FilterKind::Lowpass)),
        ProcessorKind::Bandpass => Box::new(EqBand::new(FilterKind::Bandpass)),
        ProcessorKind::PeakingEq => Box::new(EqBand::new(FilterKind::Peaking)),
        ProcessorKind::LowShelf => Box::new(EqBand::new(FilterKind::LowShelf)),
        ProcessorKind::HighShelf => Box::new(EqBand::new(FilterKind::HighShelf)),
        ProcessorKind::PitchShift => Box::new(PitchShifter::new()),
        ProcessorKind::FormantShift => Box::new(FormantShifter::new()),
        ProcessorKind::Compressor => Box::new(Compressor::new()),
        ProcessorKind::Limiter => Box::new(Limiter::new()),
        ProcessorKind::DeEsser => Box::new(DeEsser::new()),
        ProcessorKind::Agc => Box::new(Agc::new()),
        ProcessorKind::Saturation => Box::new(Saturation::new()),
        ProcessorKind::Bitcrush => Box::new(Bitcrush::new()),
        ProcessorKind::RingMod => Box::new(RingMod::new()),
        ProcessorKind::Autowah => Box::new(AutoWah::new()),
        ProcessorKind::Distortion => Box::new(Distortion::new()),
        ProcessorKind::Chorus => Box::new(Chorus::new()),
        ProcessorKind::Flanger => Box::new(Flanger::new()),
        ProcessorKind::Phaser => Box::new(Phaser::new()),
        ProcessorKind::Delay => Box::new(Delay::new()),
        ProcessorKind::Reverb => Box::new(Reverb::new()),
        ProcessorKind::Telephone => Box::new(TelephoneFilter::new()),
        ProcessorKind::Megaphone => Box::new(MegaphoneFilter::new()),
        ProcessorKind::Spatial => Box::new(Spatial::new()),
        ProcessorKind::Vocoder => Box::new(Vocoder::new()),
        ProcessorKind::SubSynth => Box::new(SubSynth::new()),
        ProcessorKind::Radio => Box::new(RadioComms::new()),
    };
    p.prepare(sample_rate, max_block);
    for prm in &module.params {
        p.set_param(&prm.id, prm.value);
    }
    Ok(p)
}

/// Build the chain used by the `radio`, `vintage` and similar catalog effects
/// when the frontend only names the block. Not required by the IPC contract but
/// keeps the engine usable from tests and from future native presets.
pub fn make_block(name: &str, sample_rate: f32, max_block: usize) -> Option<Box<dyn Processor>> {
    let mut p: Box<dyn Processor> = match name {
        "radio" => Box::new(RadioFilter::new()),
        "vintage" | "tape" => Box::new(VintageTape::new()),
        "cathedral" => Box::new(CathedralFilter::new()),
        "underwater" => Box::new(UnderwaterFilter::new()),
        "space" => Box::new(SpaceFilter::new()),
        "megaphone" => Box::new(MegaphoneFilter::new()),
        "telephone" => Box::new(TelephoneFilter::new()),
        _ => return None,
    };
    p.prepare(sample_rate, max_block);
    Some(p)
}
