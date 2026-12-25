"""Pack DPDFNet-2 (48 kHz) for the app's noise filter.

    python pack_noise_filter.py <dpdfnet2_48khz_hr.onnx> <noise_filter.bin>

The model is published at https://huggingface.co/Ceva-IP/DPDFNet (Apache-2.0).

The result holds the weights only, in the order ``src-tauri/src/dsp/noise_net.rs``
reads them in. Every matrix is written input by input: 32-bit floats, except for
the five large recurrent layers. Those get one byte per weight after one 32-bit
scale per input; the difference is far below what the filter leaves of the noise.
"""

from __future__ import annotations

import math
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np


def _varint(data: bytes, i: int) -> tuple[int, int]:
    value = shift = 0
    while True:
        byte = data[i]
        i += 1
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value, i


def _message(data: bytes) -> dict:
    """Fields of a protobuf message (ONNX files are one)."""
    fields, i = defaultdict(list), 0
    while i < len(data):
        key, i = _varint(data, i)
        if key & 7 == 0:
            value, i = _varint(data, i)
        else:
            size, i = _varint(data, i) if key & 7 == 2 else ({5: 4, 1: 8}[key & 7], i)
            value, i = data[i : i + size], i + size
        fields[key >> 3].append(value)
    return fields


def _tensor(data: bytes) -> np.ndarray | None:
    t = _message(data)
    if t[2] != [1] or not t[9]:  # not floats
        return None
    dims: list[int] = []
    for d in t[1]:
        if isinstance(d, int):
            dims.append(d)
            continue
        i = 0
        while i < len(d):
            v, i = _varint(d, i)
            dims.append(v)
    assert math.prod(dims) * 4 == len(t[9][0])
    return np.frombuffer(t[9][0], "<f4").reshape(dims)


class Model:
    """The weights by name, or by the name of the step that uses them."""

    def __init__(self, path: Path) -> None:
        model = _message(path.read_bytes())
        graph = _message(model[7][0])
        self.info = {}
        for entry in map(_message, model[14]):
            self.info[entry[1][0].decode()] = entry[2][0].decode()
        self.known = {}
        for data in graph[5]:
            self.known[_message(data)[8][0].decode()] = _tensor(data)
        self.steps = {}
        for node in map(_message, graph[1]):
            out = node[2][0].decode()
            if node[4][0] == b"Constant":
                self.known[out] = _tensor(_message(node[5][0])[5][0])
            self.steps[out] = [self.known.get(name.decode()) for name in node[1]]

    def __getitem__(self, name: str) -> np.ndarray:
        return self.known[f"model.{name}"]

    def used_by(self, step: str) -> list[np.ndarray]:
        return [w for w in self.steps[f"/model/{step}_output_0"] if w is not None]

    def numbers(self, key: str) -> np.ndarray:
        return np.array([float(v) for v in self.info[key].split(",")])


class Writer:
    def __init__(self) -> None:
        self.out = bytearray()

    def floats(self, *arrays: np.ndarray) -> None:
        for a in arrays:
            self.out += np.ascontiguousarray(a, "<f4").tobytes()

    def matrix(self, w: np.ndarray, bias: np.ndarray, small: bool = False) -> None:
        """``w`` is (inputs, outputs)."""
        if small:
            scale = np.abs(w).max(1, keepdims=True) / 127
            self.floats(scale)
            self.out += np.round(w / scale).astype(np.int8).tobytes()
        else:
            self.floats(w)
        self.floats(bias)


def pack(m: Model) -> bytes:
    f = Writer()

    def grouped(name: str) -> None:
        f.floats(m[f"{name}.weight"], m[f"{name}.bias"])

    def gru(w_in: np.ndarray, w_state: np.ndarray, b_in: np.ndarray, b_state: np.ndarray, small: bool = False) -> None:
        """Rows of each: how much to keep, how much to hear of the past, what is new."""
        n = w_in.shape[1]
        gates = slice(0, 2 * n), slice(2 * n, None)
        both = np.concatenate([w_in[gates[0]], w_state[gates[0]]], 1)
        f.matrix(both.T, b_in[gates[0]] + b_state[gates[0]], small)
        f.matrix(w_in[gates[1]].T, b_in[gates[1]], small)
        f.matrix(w_state[gates[1]].T, b_state[gates[1]], small)

    def cell(name: str, small: bool = False) -> None:
        # This kind has the first two the other way round.
        parts = [m[f"{name}.grucell.{k}"] for k in ("weight_ih", "weight_hh", "bias_ih", "bias_hh")]
        n = parts[0].shape[1]
        gru(*(np.concatenate([p[n : 2 * n], p[:n], p[2 * n :]]) for p in parts), small)

    def across(step: str) -> None:
        w, bias = m.used_by(step)
        f.matrix(w[:, :, 0, 0].T, bias)

    def each(name: str) -> None:
        f.floats(m[f"{name}.weight"].reshape(-1, 3).T)

    def two_way(name: str) -> None:
        for b in "01":
            block = f"{name}.blocks.{b}"
            path = block.replace(".", "/", 2)
            w_in, w_state, bias = m.used_by(f"{path}/intra_gru/GRU")[:3]
            for way in (0, 1):
                n = w_in.shape[2] * 3
                gru(w_in[way], w_state[way], bias[way, :n], bias[way, n:])
            f.matrix(m.used_by(f"{path}/fc_intra/MatMul")[0], m[f"{block}.fc_intra.bias"])
            f.floats(m[f"{block}.ln_intra.weight"], m[f"{block}.ln_intra.bias"])
            cell(f"{block}.inter_gru")
            f.matrix(m[f"{block}.fc_inter.weight"].T, m[f"{block}.fc_inter.bias"])
            f.floats(m[f"{block}.ln_inter.weight"], m[f"{block}.ln_inter.bias"])

    # What it hears.
    f.floats(m.numbers("erb_norm_init"), m.numbers("spec_norm_init"))
    f.floats(m.used_by("erb_norm/Div")[0])

    # Encoder.
    w, bias = m.used_by("enc/erb_conv0/erb_conv0.1/Conv")
    f.matrix(w.reshape(len(w), -1).T, bias)
    for i in "123":
        each(f"enc.erb_conv{i}.0")
        across(f"enc/erb_conv{i}/erb_conv{i}.1/Conv")
    # Two layers without anything in between are one.
    w = np.zeros((64, 18))
    for i in (0, 1):
        w[32 * i :][:32, 9 * i :][:, :9] = m[f"enc.df_conv0.1.convs.{i}.weight"].reshape(32, 9)
    mix, bias = m.used_by("enc/df_conv0/df_conv0.2/Conv")
    f.matrix((mix[:, :, 0, 0] @ w).T, bias)
    each("enc.df_conv1.0")
    across("enc/df_conv1/df_conv1.1/Conv")
    two_way("enc.dprnn_erb")
    two_way("enc.dprnn_df")
    grouped("enc.erb_fc_emb.0")
    grouped("enc.df_fc_emb.0")
    grouped("enc.emb_gru.linear_in.0")
    cell("enc.emb_gru.gru.0", small=True)
    grouped("enc.emb_gru.linear_out.0")

    # One gain per bin.
    grouped("erb_dec.emb_gru.linear_in.0")
    cell("erb_dec.emb_gru.gru.0", small=True)
    cell("erb_dec.emb_gru.gru.1", small=True)
    grouped("erb_dec.emb_gru.linear_out.0")
    grouped("erb_dec.erb_fc_emb.0")
    for i, parts in (("3", 2), ("2", 2), ("1", 3)):
        w, bias = m.used_by(f"erb_dec/conv{i}p/conv{i}p.0/Conv")
        f.floats(w, bias)
        for k in range(parts):
            each(f"erb_dec.convt{i}.0.convs.{k}")
        across(f"erb_dec/convt{i}/convt{i}.1/Conv")
    f.floats(*m.used_by("erb_dec/conv0p/conv0p.0/Conv"))
    w, bias = m.used_by("erb_dec/conv0_out/conv0_out.0/Conv")
    f.floats(w.reshape(64, 3).T, bias)

    # Factors for the last frames of the lower bins.
    grouped("df_dec.df_gru.linear_in.0")
    cell("df_dec.df_gru.gru.0", small=True)
    cell("df_dec.df_gru.gru.1", small=True)
    grouped("df_dec.df_skip")
    grouped("df_dec.df_out.0")
    w = np.zeros((10, 5, 64))
    for i in (0, 1):
        part = m[f"df_dec.df_convp.1.convs.{i}.weight"].reshape(5, 32, 5)
        w[5 * i :][:5, :, 32 * i :][:, :, :32] = part.transpose(0, 2, 1)
    mix, bias = m.used_by("df_dec/df_convp/df_convp.2/Conv")
    f.matrix((mix[:, :, 0, 0] @ w.reshape(10, -1)).T, bias)
    return bytes(f.out)


if __name__ == "__main__":
    source, target = map(Path, sys.argv[1:3])
    target.write_bytes(pack(Model(source)))
    print(target, target.stat().st_size, "bytes")
