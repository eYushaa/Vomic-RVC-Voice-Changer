//! DPDFNet-2 at 48 kHz, hand-written for one 10 ms frame at a time.
//!
//! Network and weights: Ceva-IP, Apache-2.0, <https://github.com/ceva-ip/DPDFNet>,
//! which builds on DeepFilterNet. `assets/noise_filter.bin` was made from the
//! published model by `python/scripts/pack_noise_filter.py`.
//!
//! The published model answers four frames late, but only because it waits
//! before it applies what it worked out. This one says at once what it worked
//! out ([`Advice`]); [`super::denoise`] decides how long to wait.
//!
//! Everything is kept as (frequency, channel), so that the 64 channels of one
//! frequency lie side by side and are worked on eight at a time.
//!
//! Nothing here allocates once the network is built.

use std::sync::OnceLock;

/// Bins of 50 Hz up to 24 kHz.
pub const BINS: usize = 481;
/// Bins (up to 4.8 kHz) that are rebuilt from [`TAPS`] frames.
pub const FINE: usize = 96;
pub const TAPS: usize = 5;
/// Bins the encoder looks at in detail.
const WIDE: usize = 480;
const CH: usize = 64;
const EMB: usize = 512;
const HIDDEN: usize = 256;
/// Most outputs that are worked out together.
const PANEL: usize = 64;
const SMALL_PANEL: usize = 16;

/// One bin: real and imaginary part.
pub type Bin = rustfft::num_complex::Complex<f32>;

static PACKED: &[u8] = include_bytes!("../../assets/noise_filter.bin");

/// What the network makes of the sound up to now. It is meant for the frame
/// before the previous one.
#[derive(Clone)]
pub struct Advice {
    /// How much of each bin is voice.
    pub gains: [f32; BINS],
    /// For each of the lower bins: factors for the frames from two before to
    /// two after, once their gains are applied.
    pub taps: [[Bin; TAPS]; FINE],
}

impl Default for Advice {
    fn default() -> Self {
        Self { gains: [0.0; BINS], taps: [[Bin::default(); TAPS]; FINE] }
    }
}

/* ----------------------------------------------------------- arithmetic -- */

/// The inner loops, twice: with AVX2 and FMA, as nearly every PC since 2013
/// has them, and plainly. Lengths must be multiples of eight.
mod math {
    use super::{OnceLock, PANEL, SMALL_PANEL};

    #[cfg(target_arch = "x86_64")]
    fn wide() -> bool {
        static WIDE: OnceLock<bool> = OnceLock::new();
        *WIDE.get_or_init(|| is_x86_feature_detected!("avx2") && is_x86_feature_detected!("fma"))
    }

    macro_rules! choose {
        ($name:ident($($arg:expr),*)) => {{
            #[cfg(target_arch = "x86_64")]
            if wide() {
                // SAFETY: the processor was asked just now.
                return unsafe { avx2::$name($($arg),*) };
            }
            plain::$name($($arg),*)
        }};
    }

    /// `y += x · w`, for as many outputs as `y` has (a panel).
    pub fn panel(w: &[f32], x: &[f32], y: &mut [f32]) {
        debug_assert!(w.len() == x.len() * y.len() && (y.len() == PANEL || y.len() == SMALL_PANEL));
        choose!(panel(w, x, y))
    }

    /// The same for weights of one byte and a scale per input.
    pub fn small_panel(w: &[i8], scale: &[f32], x: &[f32], y: &mut [f32]) {
        debug_assert!(w.len() == x.len() * y.len() && scale.len() == x.len() && y.len() == PANEL);
        choose!(small_panel(w, scale, x, y))
    }

    /// `y += a · b`, value by value.
    pub fn add_product(y: &mut [f32], a: &[f32], b: &[f32]) {
        debug_assert!(y.len() == a.len() && y.len() == b.len());
        choose!(add_product(y, a, b))
    }

    /// Negative values become zero.
    pub fn relu(x: &mut [f32]) {
        choose!(relu(x))
    }

    /// Bring the values to mean 0 and variance 1, then scale, shift and add `x`.
    pub fn normalise(y: &mut [f32], scale: &[f32], shift: &[f32], x: &[f32]) {
        debug_assert!(y.len() == x.len() && y.len() == scale.len() && y.len() == shift.len());
        choose!(normalise(y, scale, shift, x))
    }

    /// The end of a recurrent step: `gates` holds what to keep and what to hear
    /// of the past, both before the sigmoid.
    pub fn step(h: &mut [f32], gates: &[f32], new: &[f32], past: &[f32]) {
        debug_assert!(gates.len() == 2 * h.len() && new.len() == h.len() && past.len() == h.len());
        choose!(step(h, gates, new, past))
    }

    pub mod plain {
        pub fn panel(w: &[f32], x: &[f32], y: &mut [f32]) {
            for (w, x) in w.chunks_exact(y.len()).zip(x) {
                y.iter_mut().zip(w).for_each(|(y, w)| *y += w * x);
            }
        }

        pub fn small_panel(w: &[i8], scale: &[f32], x: &[f32], y: &mut [f32]) {
            for ((w, x), scale) in w.chunks_exact(y.len()).zip(x).zip(scale) {
                y.iter_mut().zip(w).for_each(|(y, w)| *y += *w as f32 * (x * scale));
            }
        }

        pub fn add_product(y: &mut [f32], a: &[f32], b: &[f32]) {
            y.iter_mut().zip(a.iter().zip(b)).for_each(|(y, (a, b))| *y += a * b);
        }

        pub fn relu(x: &mut [f32]) {
            x.iter_mut().for_each(|v| *v = v.max(0.0));
        }

        pub fn normalise(y: &mut [f32], scale: &[f32], shift: &[f32], x: &[f32]) {
            let n = y.len() as f32;
            let mean = y.iter().sum::<f32>() / n;
            let spread = y.iter().map(|v| (v - mean) * (v - mean)).sum::<f32>() / n;
            let k = 1.0 / (spread + 1e-5).sqrt();
            for (i, y) in y.iter_mut().enumerate() {
                *y = (*y - mean) * k * scale[i] + shift[i] + x[i];
            }
        }

        pub fn step(h: &mut [f32], gates: &[f32], new: &[f32], past: &[f32]) {
            let sigmoid = |x: f32| 1.0 / (1.0 + (-x).exp());
            let (keep, hear) = gates.split_at(h.len());
            for (i, h) in h.iter_mut().enumerate() {
                let new = (new[i] + sigmoid(hear[i]) * past[i]).tanh();
                *h = new + sigmoid(keep[i]) * (*h - new);
            }
        }
    }

    /// # Safety
    /// The processor must have AVX2 and FMA; the lengths must fit as the safe
    /// versions above demand.
    #[cfg(target_arch = "x86_64")]
    mod avx2 {
        use std::arch::x86_64::*;

        /// Sums stay in registers of their own: in an array they would be
        /// fetched from memory and stored again every time.
        macro_rules! sums {
            ($y:ident, $w:ident, $times:ident, $n:expr, $load:expr, $($s:ident $k:expr),*) => {
                let to = $y.as_mut_ptr();
                $(let mut $s = _mm256_loadu_ps(to.add($k * 8));)*
                let mut from = $w.as_ptr();
                for j in 0..$n {
                    let x = $times(j);
                    $($s = _mm256_fmadd_ps(x, $load(from.add($k * 8)), $s);)*
                    from = from.add($y.len());
                }
                $(_mm256_storeu_ps(to.add($k * 8), $s);)*
            };
        }

        #[target_feature(enable = "avx2,fma")]
        pub unsafe fn panel(w: &[f32], x: &[f32], y: &mut [f32]) {
            // SAFETY: `w` holds `x.len()` rows as long as `y`.
            unsafe {
                let times = |j: usize| _mm256_broadcast_ss(&*x.as_ptr().add(j));
                let load = |p: *const f32| _mm256_loadu_ps(p);
                if y.len() == super::PANEL {
                    sums!(y, w, times, x.len(), load, a 0, b 1, c 2, d 3, e 4, f 5, g 6, h 7);
                } else {
                    sums!(y, w, times, x.len(), load, a 0, b 1);
                }
            }
        }

        #[target_feature(enable = "avx2,fma")]
        pub unsafe fn small_panel(w: &[i8], scale: &[f32], x: &[f32], y: &mut [f32]) {
            // SAFETY: `w` holds `x.len()` rows as long as `y`.
            unsafe {
                let times = |j: usize| _mm256_set1_ps(*x.as_ptr().add(j) * *scale.as_ptr().add(j));
                let load = |p: *const i8| {
                    _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(_mm_loadl_epi64(p as *const __m128i)))
                };
                sums!(y, w, times, x.len(), load, a 0, b 1, c 2, d 3, e 4, f 5, g 6, h 7);
            }
        }

        #[target_feature(enable = "avx2,fma")]
        pub unsafe fn add_product(y: &mut [f32], a: &[f32], b: &[f32]) {
            for i in (0..y.len()).step_by(8) {
                // SAFETY: all are equally long, a multiple of eight.
                unsafe {
                    let to = y.as_mut_ptr().add(i);
                    let (a, b) = (_mm256_loadu_ps(a.as_ptr().add(i)), _mm256_loadu_ps(b.as_ptr().add(i)));
                    _mm256_storeu_ps(to, _mm256_fmadd_ps(a, b, _mm256_loadu_ps(to)));
                }
            }
        }

        #[target_feature(enable = "avx2,fma")]
        pub unsafe fn relu(x: &mut [f32]) {
            for i in (0..x.len()).step_by(8) {
                // SAFETY: the length is a multiple of eight.
                unsafe {
                    let at = x.as_mut_ptr().add(i);
                    _mm256_storeu_ps(at, _mm256_max_ps(_mm256_loadu_ps(at), _mm256_setzero_ps()));
                }
            }
        }

        #[target_feature(enable = "avx2,fma")]
        fn total(v: __m256) -> f32 {
            let v = _mm_add_ps(_mm256_castps256_ps128(v), _mm256_extractf128_ps::<1>(v));
            let v = _mm_add_ps(v, _mm_movehl_ps(v, v));
            _mm_cvtss_f32(_mm_add_ss(v, _mm_shuffle_ps::<1>(v, v)))
        }

        #[target_feature(enable = "avx2,fma")]
        pub unsafe fn normalise(y: &mut [f32], scale: &[f32], shift: &[f32], x: &[f32]) {
            let (n, share) = (y.len(), 1.0 / y.len() as f32);
            // SAFETY: all are equally long, a multiple of eight.
            unsafe {
                let (to, at) = (y.as_mut_ptr(), |v: &[f32], i: usize| _mm256_loadu_ps(v.as_ptr().add(i)));
                let mut sum = _mm256_setzero_ps();
                for i in (0..n).step_by(8) {
                    sum = _mm256_add_ps(sum, _mm256_loadu_ps(to.add(i)));
                }
                let mean = _mm256_set1_ps(total(sum) * share);
                let mut sum = _mm256_setzero_ps();
                for i in (0..n).step_by(8) {
                    let v = _mm256_sub_ps(_mm256_loadu_ps(to.add(i)), mean);
                    sum = _mm256_fmadd_ps(v, v, sum);
                }
                let k = _mm256_set1_ps(1.0 / (total(sum) * share + 1e-5).sqrt());
                for i in (0..n).step_by(8) {
                    let v = _mm256_mul_ps(_mm256_sub_ps(_mm256_loadu_ps(to.add(i)), mean), k);
                    let v = _mm256_fmadd_ps(v, at(scale, i), _mm256_add_ps(at(shift, i), at(x, i)));
                    _mm256_storeu_ps(to.add(i), v);
                }
            }
        }

        /// e^x to seven digits: 2^n times a polynomial for the rest.
        #[target_feature(enable = "avx2,fma")]
        fn exp(x: __m256) -> __m256 {
            let one = |v: f32| _mm256_set1_ps(v);
            let x = _mm256_max_ps(_mm256_min_ps(x, one(87.0)), one(-87.0));
            let n = _mm256_round_ps::<{ _MM_FROUND_TO_NEAREST_INT | _MM_FROUND_NO_EXC }>(_mm256_mul_ps(
                x,
                one(std::f32::consts::LOG2_E),
            ));
            let r = _mm256_fnmadd_ps(n, one(0.693_359_4), x);
            let r = _mm256_fnmadd_ps(n, one(-2.121_944_4e-4), r);
            let mut p = one(1.0 / 720.0);
            for c in [1.0 / 120.0, 1.0 / 24.0, 1.0 / 6.0, 0.5, 1.0, 1.0] {
                p = _mm256_fmadd_ps(p, r, one(c));
            }
            let power = _mm256_slli_epi32::<23>(_mm256_add_epi32(_mm256_cvtps_epi32(n), _mm256_set1_epi32(127)));
            _mm256_mul_ps(p, _mm256_castsi256_ps(power))
        }

        #[target_feature(enable = "avx2,fma")]
        pub unsafe fn step(h: &mut [f32], gates: &[f32], new: &[f32], past: &[f32]) {
            let (n, one) = (h.len(), _mm256_set1_ps(1.0));
            let sigmoid = |x| _mm256_div_ps(one, _mm256_add_ps(one, exp(_mm256_sub_ps(_mm256_setzero_ps(), x))));
            for i in (0..n).step_by(8) {
                // SAFETY: the lengths fit, all multiples of eight.
                unsafe {
                    let at = |v: &[f32], i: usize| _mm256_loadu_ps(v.as_ptr().add(i));
                    let (keep, hear) = (sigmoid(at(gates, i)), sigmoid(at(gates, n + i)));
                    let new = _mm256_fmadd_ps(hear, at(past, i), at(new, i));
                    // tanh x = 1 - 2 / (e^2x + 1)
                    let twice = exp(_mm256_add_ps(new, new));
                    let new = _mm256_sub_ps(one, _mm256_div_ps(_mm256_set1_ps(2.0), _mm256_add_ps(twice, one)));
                    let old = _mm256_loadu_ps(h.as_ptr().add(i));
                    let v = _mm256_fmadd_ps(keep, _mm256_sub_ps(old, new), new);
                    _mm256_storeu_ps(h.as_mut_ptr().add(i), v);
                }
            }
        }
    }
}

fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + (-x).exp())
}

/* --------------------------------------------------------------- weights -- */

/// Reads the packed weights front to back.
struct Reader(&'static [u8]);

impl Reader {
    fn bytes(&mut self, n: usize) -> &'static [u8] {
        let (now, rest) = self.0.split_at(n);
        self.0 = rest;
        now
    }

    fn floats(&mut self, n: usize) -> Vec<f32> {
        self.bytes(n * 4).chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect()
    }
}

/// Weights in panels: for some outputs side by side, all inputs one after the
/// other.
fn panels<T: Copy + Default>(w: &[T], inp: usize, out: usize, wide: usize) -> Vec<T> {
    let mut to = Vec::with_capacity(inp * out.next_multiple_of(wide));
    for first in (0..out).step_by(wide) {
        for row in w.chunks_exact(out) {
            to.extend((first..first + wide).map(|o| row.get(o).copied().unwrap_or_default()));
        }
    }
    to
}

/* ---------------------------------------------------------------- layers -- */

enum Weights {
    Full(Vec<f32>),
    Small { scale: Vec<f32>, bytes: Vec<i8> },
}

/// Every output hears every input. Outputs are rounded up to whole panels; the
/// surplus stays zero.
struct Dense {
    panel: usize,
    weights: Weights,
    bias: Vec<f32>,
}

impl Dense {
    fn new(w: &[f32], bias: &[f32], inp: usize, out: usize) -> Self {
        let panel = if out % PANEL == 0 { PANEL } else { SMALL_PANEL };
        let mut bias = bias.to_vec();
        bias.resize(out.next_multiple_of(panel), 0.0);
        Self { panel, weights: Weights::Full(panels(w, inp, out, panel)), bias }
    }

    fn read(r: &mut Reader, inp: usize, out: usize) -> Self {
        let w = r.floats(inp * out);
        let bias = r.floats(out);
        Self::new(&w, &bias, inp, out)
    }

    fn read_small(r: &mut Reader, inp: usize, out: usize) -> Self {
        let scale = r.floats(inp);
        let bytes: Vec<i8> = r.bytes(inp * out).iter().map(|b| *b as i8).collect();
        let weights = Weights::Small { scale, bytes: panels(&bytes, inp, out, PANEL) };
        Self { panel: PANEL, weights, bias: r.floats(out) }
    }

    fn run(&self, x: &[f32], y: &mut [f32]) {
        y.copy_from_slice(&self.bias);
        let size = self.panel * x.len();
        for (k, y) in y.chunks_exact_mut(self.panel).enumerate() {
            match &self.weights {
                Weights::Full(w) => math::panel(&w[k * size..(k + 1) * size], x, y),
                Weights::Small { scale, bytes } => {
                    math::small_panel(&bytes[k * size..(k + 1) * size], scale, x, y);
                }
            }
        }
    }
}

/// Fully connected in independent groups.
struct Grouped {
    inp: usize,
    out: usize,
    groups: Vec<Dense>,
}

impl Grouped {
    fn read(r: &mut Reader, groups: usize, inp: usize, out: usize) -> Self {
        let (w, bias) = (r.floats(groups * inp * out), r.floats(groups * out));
        let each = w.chunks_exact(inp * out).zip(bias.chunks_exact(out));
        Self { inp, out, groups: each.map(|(w, b)| Dense::new(w, b, inp, out)).collect() }
    }

    fn run(&self, x: &[f32], y: &mut [f32]) {
        let mut wide = [0.0; 2 * PANEL];
        for ((g, x), y) in self.groups.iter().zip(x.chunks_exact(self.inp)).zip(y.chunks_exact_mut(self.out)) {
            let wide = &mut wide[..g.bias.len()];
            g.run(x, wide);
            y.copy_from_slice(&wide[..self.out]);
        }
    }

    fn run_relu(&self, x: &[f32], y: &mut [f32]) {
        self.run(x, y);
        math::relu(y);
    }
}

/// A recurrent layer's weights; `N` values are remembered.
struct Gru<const N: usize> {
    gates: Dense,
    new: Dense,
    past: Dense,
}

impl<const N: usize> Gru<N> {
    fn read(r: &mut Reader) -> Self {
        let read = if N == HIDDEN { Dense::read_small } else { Dense::read };
        Self { gates: read(r, 2 * N, 2 * N), new: read(r, N, N), past: read(r, N, N) }
    }

    fn run(&self, x: &[f32], h: &mut [f32]) {
        let (mut both, mut gates) = ([0.0; 2 * HIDDEN], [0.0; 2 * HIDDEN]);
        let (mut new, mut past) = ([0.0; HIDDEN], [0.0; HIDDEN]);
        both[..N].copy_from_slice(x);
        both[N..2 * N].copy_from_slice(h);
        self.gates.run(&both[..2 * N], &mut gates[..2 * N]);
        self.new.run(x, &mut new[..N]);
        self.past.run(h, &mut past[..N]);
        math::step(h, &gates[..2 * N], &new[..N], &past[..N]);
    }
}

/// Three neighbouring frequencies, each channel for itself.
struct Each(Vec<f32>);

impl Each {
    fn read(r: &mut Reader) -> Self {
        Self(r.floats(3 * CH))
    }

    /// Adds what lies around frequency `at` of `x` to `y`.
    fn add(&self, x: &[f32], at: usize, y: &mut [f32]) {
        for (k, w) in self.0.chunks_exact(CH).enumerate() {
            let from = (at + k).wrapping_sub(1).wrapping_mul(CH);
            if from < x.len() {
                math::add_product(y, w, &x[from..from + CH]);
            }
        }
    }
}

/// Fewer frequencies: each channel for itself, then all together.
struct Narrow {
    each: Each,
    across: Dense,
    stride: usize,
}

impl Narrow {
    fn read(r: &mut Reader, stride: usize) -> Self {
        Self { each: Each::read(r), across: Dense::read(r, CH, CH), stride }
    }

    fn run(&self, x: &[f32], y: &mut [f32]) {
        for (f, y) in y.chunks_exact_mut(CH).enumerate() {
            let mut between = [0.0; CH];
            self.each.add(x, f * self.stride, &mut between);
            self.across.run(&between, y);
            math::relu(y);
        }
    }
}

/// The encoder's values of the same frequencies join in, scaled per channel.
struct Shortcut {
    scale: Vec<f32>,
    bias: Vec<f32>,
}

impl Shortcut {
    fn read(r: &mut Reader) -> Self {
        Self { scale: r.floats(CH), bias: r.floats(CH) }
    }

    fn add(&self, from: &[f32], y: &mut [f32]) {
        const ONES: [f32; CH] = [1.0; CH];
        for (x, y) in from.chunks_exact(CH).zip(y.chunks_exact_mut(CH)) {
            let mut v = [0.0; CH];
            v.copy_from_slice(&self.bias);
            math::add_product(&mut v, &self.scale, x);
            math::relu(&mut v);
            math::add_product(y, &v, &ONES);
        }
    }
}

/// Two or three frequencies out of each one.
struct Widen {
    skip: Shortcut,
    parts: Vec<Each>,
    across: Dense,
}

impl Widen {
    fn read(r: &mut Reader, parts: usize) -> Self {
        let skip = Shortcut::read(r);
        Self { skip, parts: (0..parts).map(|_| Each::read(r)).collect(), across: Dense::read(r, CH, CH) }
    }

    /// `x` is changed on the way.
    fn run(&self, from: &[f32], x: &mut [f32], y: &mut [f32]) {
        self.skip.add(from, x);
        for (i, y) in y.chunks_exact_mut(CH).enumerate() {
            let mut between = [0.0; CH];
            let n = self.parts.len();
            self.parts[i % n].add(x, i / n, &mut between);
            self.across.run(&between, y);
            math::relu(y);
        }
    }
}

struct Settle {
    scale: Vec<f32>,
    shift: Vec<f32>,
}

/// Listens along the frequencies in both directions, then along time.
struct TwoWay {
    ways: [Gru<CH>; 2],
    join: Dense,
    settle: Settle,
    time: Gru<CH>,
    mix: Dense,
    settle_time: Settle,
}

impl TwoWay {
    fn read(r: &mut Reader) -> Self {
        let settle = |r: &mut Reader| Settle { scale: r.floats(CH), shift: r.floats(CH) };
        Self {
            ways: [Gru::read(r), Gru::read(r)],
            join: Dense::read(r, 2 * CH, CH),
            settle: settle(r),
            time: Gru::read(r),
            mix: Dense::read(r, CH, CH),
            settle_time: settle(r),
        }
    }

    /// `state` remembers `CH` values per frequency; `both` is room for the two ways.
    fn run(&self, x: &mut [f32], state: &mut [f32], both: &mut [f32]) {
        let count = x.len() / CH;
        for (way, gru) in self.ways.iter().enumerate() {
            let mut h = [0.0; CH];
            for i in 0..count {
                let f = if way == 0 { i } else { count - 1 - i };
                gru.run(&x[f * CH..(f + 1) * CH], &mut h);
                both[(2 * f + way) * CH..][..CH].copy_from_slice(&h);
            }
        }
        let lines = x.chunks_exact_mut(CH).zip(both.chunks_exact(2 * CH));
        for ((x, both), h) in lines.zip(state.chunks_exact_mut(CH)) {
            let mut y = [0.0; CH];
            self.join.run(both, &mut y);
            math::normalise(&mut y, &self.settle.scale, &self.settle.shift, x);
            self.time.run(&y, h);
            self.mix.run(h, x);
            math::normalise(x, &self.settle_time.scale, &self.settle_time.shift, &y);
        }
    }
}

/* --------------------------------------------------------------- network -- */

struct Encoder {
    bins: Dense,
    narrow: [Narrow; 3],
    fine: Dense,
    fine_narrow: Narrow,
    bins_ways: [TwoWay; 2],
    fine_ways: [TwoWay; 2],
    bins_from: Grouped,
    fine_from: Grouped,
    into: Grouped,
    gru: Gru<HIDDEN>,
    from: Grouped,
}

struct GainDecoder {
    into: Grouped,
    grus: [Gru<HIDDEN>; 2],
    from: Grouped,
    spread: Grouped,
    widen: [Widen; 3],
    skip: Shortcut,
    last: Each,
    bias: Vec<f32>,
}

struct TapDecoder {
    into: Grouped,
    grus: [Gru<HIDDEN>; 2],
    skip: Grouped,
    from: Grouped,
    /// Straight from the last five frames of the encoder's fine half.
    direct: Dense,
}

/// Values per frame that the encoder's two halves start with.
const HEARD: usize = 3;
const REMEMBERED: usize = 5;

#[derive(Clone)]
struct Memory {
    loudness: Vec<f32>,
    level: Vec<f32>,
    /// Last frames, oldest first.
    bins: Vec<f32>,
    fine: Vec<f32>,
    fine_wide: Vec<f32>,
    bins_time: [Vec<f32>; 2],
    fine_time: [Vec<f32>; 2],
    grus: [[f32; HIDDEN]; 5],
}

impl Memory {
    /// Like `clone_from`, but without a new place in memory.
    fn copy_from(&mut self, from: &Self) {
        let pairs = [
            (&mut self.loudness, &from.loudness),
            (&mut self.level, &from.level),
            (&mut self.bins, &from.bins),
            (&mut self.fine, &from.fine),
            (&mut self.fine_wide, &from.fine_wide),
        ];
        let times = self.bins_time.iter_mut().zip(&from.bins_time);
        let times = times.chain(self.fine_time.iter_mut().zip(&from.fine_time));
        pairs.into_iter().chain(times).for_each(|(to, from)| to.copy_from_slice(from));
        self.grus = from.grus;
    }
}

struct Scratch {
    e0: Vec<f32>,
    e1: Vec<f32>,
    e2: Vec<f32>,
    e3: Vec<f32>,
    x3: Vec<f32>,
    c1: Vec<f32>,
    ways: Vec<f32>,
    emb: Vec<f32>,
    d3: Vec<f32>,
    d2: Vec<f32>,
    d1: Vec<f32>,
    d0: Vec<f32>,
}

pub struct NoiseNet {
    first_loudness: Vec<f32>,
    first_level: Vec<f32>,
    loudness_scale: Vec<f32>,
    enc: Encoder,
    gain: GainDecoder,
    tap: TapDecoder,
    m: Memory,
    /// What was really heard, while it listens to guesses.
    real: Memory,
    s: Scratch,
}

impl NoiseNet {
    pub fn new() -> Self {
        let r = &mut Reader(PACKED);
        let (first_loudness, first_level) = (r.floats(BINS), r.floats(FINE));
        let loudness_scale = r.floats(BINS).iter().map(|v| 1.0 / v).collect();
        let enc = Encoder {
            bins: Dense::read(r, 3 * HEARD, CH),
            narrow: [3, 2, 2].map(|stride| Narrow::read(r, stride)),
            fine: Dense::read(r, 6 * HEARD, CH),
            fine_narrow: Narrow::read(r, 2),
            bins_ways: [TwoWay::read(r), TwoWay::read(r)],
            fine_ways: [TwoWay::read(r), TwoWay::read(r)],
            bins_from: Grouped::read(r, 32, 80, 16),
            fine_from: Grouped::read(r, 32, 96, 16),
            into: Grouped::read(r, 16, 64, 16),
            gru: Gru::read(r),
            from: Grouped::read(r, 16, 16, 32),
        };
        let gain = GainDecoder {
            into: Grouped::read(r, 16, 32, 16),
            grus: [Gru::read(r), Gru::read(r)],
            from: Grouped::read(r, 16, 16, 32),
            spread: Grouped::read(r, 32, 16, 80),
            widen: [2, 2, 3].map(|parts| Widen::read(r, parts)),
            skip: Shortcut::read(r),
            last: Each::read(r),
            bias: r.floats(1),
        };
        let tap = TapDecoder {
            into: Grouped::read(r, 8, 64, 32),
            grus: [Gru::read(r), Gru::read(r)],
            skip: Grouped::read(r, 16, 32, 16),
            from: Grouped::read(r, 16, 16, 60),
            direct: Dense::read(r, REMEMBERED * CH, 2 * TAPS),
        };
        debug_assert!(r.0.is_empty());
        let z = |n: usize| vec![0.0f32; n];
        let m = Memory {
            loudness: z(BINS),
            level: z(FINE),
            bins: z(HEARD * (WIDE + 2)),
            fine: z(HEARD * 2 * (FINE + 2)),
            fine_wide: z(REMEMBERED * FINE * CH),
            bins_time: [z(WIDE / 12 * CH), z(WIDE / 12 * CH)],
            fine_time: [z(FINE / 2 * CH), z(FINE / 2 * CH)],
            grus: [[0.0; HIDDEN]; 5],
        };
        let mut net = Self {
            first_loudness,
            first_level,
            loudness_scale,
            enc,
            gain,
            tap,
            real: m.clone(),
            m,
            s: Scratch {
                e0: z(WIDE * CH),
                e1: z(WIDE / 3 * CH),
                e2: z(WIDE / 6 * CH),
                e3: z(WIDE / 12 * CH),
                x3: z(WIDE / 12 * CH),
                c1: z(FINE / 2 * CH),
                ways: z(FINE * CH),
                emb: z(EMB),
                d3: z(WIDE / 12 * CH),
                d2: z(WIDE / 6 * CH),
                d1: z(WIDE / 3 * CH),
                d0: z(WIDE * CH),
            },
        };
        net.reset();
        net
    }

    /// Forget everything heard so far.
    pub fn reset(&mut self) {
        let m = &mut self.m;
        m.loudness.copy_from_slice(&self.first_loudness);
        m.level.copy_from_slice(&self.first_level);
        for v in [&mut m.bins, &mut m.fine, &mut m.fine_wide] {
            v.fill(0.0);
        }
        m.bins_time.iter_mut().chain(&mut m.fine_time).for_each(|v| v.fill(0.0));
        m.grus = [[0.0; HIDDEN]; 5];
    }

    /// Hear the next frame, whose sine at full scale has a height of about a
    /// quarter.
    pub fn run(&mut self, spectrum: &[Bin; BINS], out: &mut Advice) {
        self.listen(spectrum);
        self.encode();
        self.find_gains(&mut out.gains);
        self.find_taps(&mut out.taps);
    }

    /// What it would say if `spectra` came next. It does not remember them.
    pub fn guess(&mut self, spectra: &[[Bin; BINS]], out: &mut [Advice]) {
        self.real.copy_from(&self.m);
        for (spectrum, out) in spectra.iter().zip(out) {
            self.run(spectrum, out);
        }
        std::mem::swap(&mut self.real, &mut self.m);
    }

    /// The loudness of all bins and the lower bins themselves, both relative to
    /// how they were during the last half second.
    fn listen(&mut self, spectrum: &[Bin; BINS]) {
        let m = &mut self.m;
        m.bins.copy_within(WIDE + 2.., 0);
        m.fine.copy_within(2 * (FINE + 2).., 0);
        // A zero stays on both sides of every line.
        let bins = &mut m.bins[(HEARD - 1) * (WIDE + 2) + 1..];
        let (re, im) = m.fine[(HEARD - 1) * 2 * (FINE + 2)..].split_at_mut(FINE + 2);
        for (f, v) in spectrum.iter().enumerate() {
            let size = v.norm();
            let db = 10.0 * (size + 1e-10).log10();
            m.loudness[f] = db * 0.02 + m.loudness[f] * 0.98;
            if f < WIDE {
                bins[f] = (db - m.loudness[f]) * self.loudness_scale[f];
            }
            if f < FINE {
                m.level[f] = size * 0.02 + m.level[f] * 0.98;
                let scale = 1.0 / (m.level[f] + 1e-12).sqrt();
                (re[f + 1], im[f + 1]) = (v.re * scale, v.im * scale);
            }
        }
    }

    fn encode(&mut self) {
        let (e, m, s) = (&self.enc, &mut self.m, &mut self.s);
        for (f, y) in s.e0.chunks_exact_mut(CH).enumerate() {
            let mut x = [0.0; 3 * HEARD];
            for (t, x) in x.chunks_exact_mut(3).enumerate() {
                x.copy_from_slice(&m.bins[t * (WIDE + 2) + f..][..3]);
            }
            e.bins.run(&x, y);
            math::relu(y);
        }
        e.narrow[0].run(&s.e0, &mut s.e1);
        e.narrow[1].run(&s.e1, &mut s.e2);
        e.narrow[2].run(&s.e2, &mut s.e3);
        s.x3.copy_from_slice(&s.e3);
        for (block, state) in e.bins_ways.iter().zip(&mut m.bins_time) {
            block.run(&mut s.x3, state, &mut s.ways);
        }

        m.fine_wide.copy_within(FINE * CH.., 0);
        let newest = &mut m.fine_wide[(REMEMBERED - 1) * FINE * CH..];
        for (f, y) in newest.chunks_exact_mut(CH).enumerate() {
            let mut x = [0.0; 6 * HEARD];
            for (k, x) in x.chunks_exact_mut(3).enumerate() {
                // First the real parts of all frames, then the imaginary ones.
                let line = 2 * (k % HEARD) + k / HEARD;
                x.copy_from_slice(&m.fine[line * (FINE + 2) + f..][..3]);
            }
            e.fine.run(&x, y);
            math::relu(y);
        }
        e.fine_narrow.run(newest, &mut s.c1);
        for (block, state) in e.fine_ways.iter().zip(&mut m.fine_time) {
            block.run(&mut s.c1, state, &mut s.ways);
        }

        let (mut both, mut x) = ([0.0; 2 * EMB], [0.0; HIDDEN]);
        e.bins_from.run_relu(&s.x3, &mut both[..EMB]);
        e.fine_from.run_relu(&s.c1, &mut both[EMB..]);
        e.into.run_relu(&both, &mut x);
        e.gru.run(&x, &mut m.grus[0]);
        e.from.run_relu(&m.grus[0], &mut s.emb);
    }

    fn find_gains(&mut self, gains: &mut [f32; BINS]) {
        let (d, m, s) = (&self.gain, &mut self.m, &mut self.s);
        let (mut x, mut wide) = ([0.0; HIDDEN], [0.0; EMB]);
        let [_, first, second, ..] = &mut m.grus;
        d.into.run_relu(&s.emb, &mut x);
        d.grus[0].run(&x, first);
        d.grus[1].run(first, second);
        d.from.run_relu(second, &mut wide);
        d.spread.run_relu(&wide, &mut s.d3);
        d.widen[0].run(&s.e3, &mut s.d3, &mut s.d2);
        d.widen[1].run(&s.e2, &mut s.d2, &mut s.d1);
        d.widen[2].run(&s.e1, &mut s.d1, &mut s.d0);
        d.skip.add(&s.e0, &mut s.d0);
        for (f, gain) in gains[..WIDE].iter_mut().enumerate() {
            let mut y = [0.0; CH];
            d.last.add(&s.d0, f, &mut y);
            *gain = sigmoid(y.iter().sum::<f32>() + d.bias[0]);
        }
    }

    fn find_taps(&mut self, taps: &mut [[Bin; TAPS]; FINE]) {
        let (d, m, s) = (&self.tap, &mut self.m, &self.s);
        let (mut x, mut skip) = ([0.0; HIDDEN], [0.0; HIDDEN]);
        let mut all = [0.0; FINE * 2 * TAPS];
        let [_, _, _, first, second] = &mut m.grus;
        d.into.run_relu(&s.emb, &mut x);
        d.grus[0].run(&x, first);
        d.grus[1].run(first, second);
        d.skip.run(&s.emb, &mut skip);
        skip.iter_mut().zip(second.iter()).for_each(|(a, b)| *a += b);
        d.from.run(&skip, &mut all);
        for (f, taps) in taps.iter_mut().enumerate() {
            let mut x = [0.0; REMEMBERED * CH];
            for (t, x) in x.chunks_exact_mut(CH).enumerate() {
                x.copy_from_slice(&m.fine_wide[(t * FINE + f) * CH..][..CH]);
            }
            let mut direct = [0.0; SMALL_PANEL];
            d.direct.run(&x, &mut direct);
            math::relu(&mut direct);
            for (k, tap) in taps.iter_mut().enumerate() {
                let at = |c: usize| all[f * 2 * TAPS + 2 * k + c].tanh() + direct[2 * k + c];
                *tap = Bin::new(at(0), at(1));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What the plain and the fast versions make of the same numbers.
    #[test]
    fn both_ways_to_calculate_agree() {
        let v = |n: usize, k: f32| (0..n).map(|i| (i as f32 * k).sin() * 3.0).collect::<Vec<f32>>();
        let same = |a: &[f32], b: &[f32]| {
            for (a, b) in a.iter().zip(b) {
                assert!((a - b).abs() < 1e-4 * (1.0 + a.abs()), "{a} {b}");
            }
        };
        for out in [PANEL, SMALL_PANEL] {
            let (w, x, mut a) = (v(40 * out, 0.7), v(40, 0.3), v(out, 0.1));
            let mut b = a.clone();
            math::panel(&w, &x, &mut a);
            math::plain::panel(&w, &x, &mut b);
            same(&a, &b);
        }
        let w: Vec<i8> = (0..40 * PANEL).map(|i| (i * 37 % 255) as u8 as i8).collect();
        let (scale, x, mut a) = (v(40, 0.9), v(40, 0.3), v(PANEL, 0.1));
        let mut b = a.clone();
        math::small_panel(&w, &scale, &x, &mut a);
        math::plain::small_panel(&w, &scale, &x, &mut b);
        same(&a, &b);

        math::normalise(&mut a, &v(PANEL, 0.2), &v(PANEL, 0.4), &v(PANEL, 0.6));
        math::plain::normalise(&mut b, &v(PANEL, 0.2), &v(PANEL, 0.4), &v(PANEL, 0.6));
        same(&a, &b);

        let (gates, new, past) = (v(2 * PANEL, 0.5), v(PANEL, 0.8), v(PANEL, 1.1));
        math::step(&mut a, &gates, &new, &past);
        math::plain::step(&mut b, &gates, &new, &past);
        same(&a, &b);
    }
}
