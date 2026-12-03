"""Export the error model of the two hackathon circuits for the in-browser decoder (qec/model.json).

    pip install stim==1.16.0
    python tools/qec_export.py

Same construction as build_problem() in the team's decoder: the detector error model of each
circuit, probabilities rounded to 12 significant digits, mechanisms with the same effect merged
(p = a(1-b) + b(1-a)), sorted by (detectors, observables).  The mechanisms that light no detector
are kept too (flagged by an empty detector list): the decoder ignores them, but the sampler needs
them, because they can still flip a logical qubit.
"""
import json
from pathlib import Path

import stim

ROOT = Path(__file__).resolve().parent.parent
out = {"source": "QEC decoder hackathon 2026, [[18,4,4]] code, SI1000 noise p = 0.002, 5 rounds", "bases": {}}
for basis in ("X", "Z"):
    circuit = stim.Circuit.from_file(str(ROOT / "qec" / f"{basis}_circuit.stim"))
    dem = circuit.detector_error_model(decompose_errors=False, flatten_loops=True)
    merged = {}
    for inst in dem.flattened():
        if inst.type != "error":
            continue
        prob = float(f"{inst.args_copy()[0]:.12g}")
        dets, obs = set(), set()
        for t in inst.targets_copy():
            if t.is_relative_detector_id():
                dets ^= {t.val}
            elif t.is_logical_observable_id():
                obs ^= {t.val}
        key = (tuple(sorted(dets)), tuple(sorted(obs)))
        q = merged.get(key, 0.0)
        merged[key] = q * (1 - prob) + prob * (1 - q)
    keys = sorted(merged)
    out["bases"][basis] = {
        "detectors": dem.num_detectors, "observables": dem.num_observables,
        # position of each detector: [x, y, time step] (14 measurement qubits on a 6 x 6 grid)
        "coords": [[int(v) for v in circuit.get_detector_coordinates()[d][:3]] for d in range(dem.num_detectors)],
        # one row per mechanism: [probability, [detectors], logical mask]
        "mechanisms": [[merged[k], list(k[0]), sum(1 << o for o in k[1])] for k in keys],
    }
    print(basis, dem.num_detectors, "detectors,", len(keys), "mechanisms,", sum(1 for k in keys if not k[0]), "without detector")
(ROOT / "qec" / "model.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
print("wrote qec/model.json", (ROOT / "qec" / "model.json").stat().st_size, "bytes")
