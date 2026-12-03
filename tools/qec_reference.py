"""Reference fingerprints for the in-browser decoder (qec/reference.json).

Samples shots with the same generator as qec/decoder.js (xoshiro128** seeded by splitmix32; a
mechanism fires when a 32-bit draw is below floor(p x 2^32); basis X uses the seed, Z the seed + 1),
decodes them with the team's Python + Numba decoder, and records the SHA-256 of the predictions
(shots x 4 bytes, 0 or 1, row by row; the page's fingerprint is basis X followed by basis Z).
The page computes the same fingerprints in the browser.

    pip install numpy==2.2.6 stim==1.16.0 numba==0.68.1
    git clone https://github.com/GeranLeDev/QEC_Decoder_Hakathon_2026 frode
    python tools/qec_reference.py frode/submission_template/decoder.py
"""
import hashlib
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
import stim
from numba import njit

ROOT = Path(__file__).resolve().parent.parent
PRESETS = [(13, 2000), (13, 10000), (92, 2000), (2026, 2000)]   # (seed, shots per basis)
U = np.uint64
MASK = U(0xFFFFFFFF)


@njit(cache=True)
def _rotl(a, k):
    return ((a << U(k)) | (a >> U(32 - k))) & MASK


@njit(cache=True)
def _split(sm):
    sm = (sm + U(0x9E3779B9)) & MASK
    z = sm
    z = ((z ^ (z >> U(16))) * U(0x85EBCA6B)) & MASK
    z = ((z ^ (z >> U(13))) * U(0xC2B2AE35)) & MASK
    return sm, (z ^ (z >> U(16))) & MASK


@njit(cache=True)
def sample(T, dmask, ob, seed, shots, n_det):
    sm = U(seed) & MASK
    sm, x = _split(sm)
    sm, y = _split(sm)
    sm, z = _split(sm)
    sm, v = _split(sm)
    dets = np.zeros((shots, n_det), np.uint8)
    obs = np.zeros(shots, np.uint8)
    n = len(T)
    for s in range(shots):
        o = 0
        for j in range(n):
            r = (_rotl((y * U(5)) & MASK, 7) * U(9)) & MASK
            t = (y << U(9)) & MASK
            z ^= x
            v ^= y
            y ^= z
            x ^= v
            z ^= t
            v = _rotl(v, 11)
            if r < T[j]:
                for d in range(n_det):
                    if dmask[j, d]:
                        dets[s, d] ^= 1
                o ^= ob[j]
        obs[s] = o
    return dets, obs


def main(decoder_path):
    spec = importlib.util.spec_from_file_location("frode_decoder", decoder_path)
    dec = importlib.util.module_from_spec(spec)
    sys.modules["frode_decoder"] = dec          # lets Numba's cache find the module again
    spec.loader.exec_module(dec)
    model = json.loads((ROOT / "qec" / "model.json").read_text(encoding="utf-8"))
    out = {"decoder": "FRode v6 (submission_template/decoder.py), Python + Numba", "runs": []}
    bases = {}
    for basis in ("X", "Z"):
        base = model["bases"][basis]
        M = base["mechanisms"]
        T = np.array([int(p * 4294967296.0) for p, _, _ in M], np.uint64)
        dmask = np.zeros((len(M), base["detectors"]), np.uint8)
        for j, (_, ds, _) in enumerate(M):
            dmask[j, ds] = 1
        ob = np.array([o for _, _, o in M], np.uint8)
        bases[basis] = (base, T, dmask, ob, stim.Circuit.from_file(str(ROOT / "qec" / f"{basis}_circuit.stim")))
    for seed, shots in PRESETS:
        run = {"seed": seed, "shots": shots, "bits": 0, "wrong_bits": 0}
        both = hashlib.sha256()
        for basis_i, basis in enumerate(("X", "Z")):
            base, T, dmask, ob, circuit = bases[basis]
            dets, obs = sample(T, dmask, ob, seed + basis_i, shots, base["detectors"])
            pred = np.ascontiguousarray(dec.decode(circuit, dets.astype(bool)), dtype=np.uint8)
            truth = ((obs[:, None] >> np.arange(4)) & 1).astype(np.uint8)
            wrong = int((pred != truth).sum())
            both.update(pred.tobytes())
            run[basis] = {"sha256": hashlib.sha256(pred.tobytes()).hexdigest(), "wrong_bits": wrong}
            run["bits"] += 4 * shots
            run["wrong_bits"] += wrong
        run["sha256"] = both.hexdigest()
        out["runs"].append(run)
        print(seed, shots, run["sha256"][:16], "errors", run["wrong_bits"], "LER %.5f" % (run["wrong_bits"] / run["bits"]))
    (ROOT / "qec" / "reference.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "decoder.py")
