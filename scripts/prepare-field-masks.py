"""Rebuild the occupancy predictors from the published float fields (NumPy/SciPy).

Run when replacing an organ field. The Node asset build stores the exact residual
against the original, so even a changed boundary voxel is recovered bit for bit.
"""
import gzip
import json
from pathlib import Path

import numpy as np
from scipy.linalg import solve
from scipy.ndimage import gaussian_filter1d

root = Path(__file__).resolve().parents[1]
for name in ("liver", "pelvic"):
    base = root / "public" / "assets" / f"{name}-volume.bin"
    dims = json.loads(base.with_suffix(".json").read_text(encoding="utf-8"))["dims"]
    field = np.fromfile(base, "<f4").reshape(dims, order="F").astype("f8")
    if name == "liver":
        # Liver smoothing shifted some zero crossings. Undo its three small
        # separable filters to recover the pre-smoothing occupancy predictor.
        for axis, size in enumerate(dims):
            kernel = gaussian_filter1d(np.eye(size), .8, axis=0, mode="nearest")
            lines = np.moveaxis(field, axis, 0)
            solved = solve(kernel, lines.reshape(size, -1)).reshape(lines.shape)
            field = np.moveaxis(solved, 0, axis)
    mask = np.packbits((field < 0).ravel(order="F"), bitorder="little")
    destination = root / "scripts" / "field-masks" / f"{name}.bits.gz"
    destination.parent.mkdir(exist_ok=True)
    destination.write_bytes(gzip.compress(mask.tobytes(), mtime=0))
