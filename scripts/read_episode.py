"""Read a completed MIRA episode as RGB / language / state / action pairs.

Dependencies: pip install av numpy torch
Run: python scripts/read_episode.py PATH_TO_EPISODE_FOLDER
"""
import json
import sys
from itertools import zip_longest
from pathlib import Path

import av
import numpy as np
from torch.utils.data import DataLoader, IterableDataset, get_worker_info


class MiraEpisodes(IterableDataset):
    """Each worker owns whole episodes. Images are RGB uint8 in CHW order."""

    def __init__(self, folders):
        self.folders = [Path(folder) for folder in folders]

    def __iter__(self):
        worker = get_worker_info()
        folders = self.folders if worker is None else self.folders[worker.id::worker.num_workers]
        for folder in folders:
            yield from self.read(folder)

    @staticmethod
    def read(folder):
        meta = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
        if meta.get("schema") != "mira.episode.v2" or meta.get("status") != "complete":
            raise ValueError(f"{folder}: expected a completed v2 episode")
        for filename, size in meta.get("file_bytes", {}).items():
            if (folder / filename).stat().st_size != size:
                raise ValueError(f"{folder}: incomplete {filename}")
        count = 0
        with av.open(str(folder / meta["video"]["file"])) as movie, (folder / "trajectory.jsonl").open(encoding="utf-8") as track:
            for frame, line in zip_longest(movie.decode(video=0), track):
                if frame is None or line is None:
                    raise ValueError(f"{folder}: unequal frame and trajectory counts")
                row = json.loads(line)
                if frame.pts is None:
                    raise ValueError(f"{folder}: missing video timestamp at frame {count}")
                pts_ms = float(frame.pts * frame.time_base) * 1000
                if count == 0:
                    origin_ms = pts_ms - row["t_ms"]
                if row["frame_index"] != count or abs(pts_ms - origin_ms - row["t_ms"]) > 1:
                    raise ValueError(f"{folder}: timestamp mismatch at frame {count}")
                count += 1
                action = row["action"]
                if action is None:
                    continue
                state = []
                for side in ("left", "right"):
                    arm = row[side]
                    state.extend([*arm["q_rad"], *arm["hand_m"], *arm["hand_xyzw"],
                                  *arm["tip_m"], *arm["tip_xyzw"], arm["jaw_open"]])
                scope = row["scope"]
                state.extend([*scope["position_m"], *scope["orientation_xyzw"], scope["fov_deg"]])
                yield {
                    "image": np.ascontiguousarray(frame.to_ndarray(format="rgb24").transpose(2, 0, 1)),
                    "instruction": meta["instruction"], "state": np.asarray(state, dtype=np.float32),
                    "action": np.asarray(action["arms"], dtype=np.float32),
                    "scope_action": np.asarray(action["scope"], dtype=np.float32),
                    "scope_follow": action["scope_follow"], "dt_s": action["dt_s"], "t_ms": row["t_ms"],
                    "case_id": row["case_id"], "view": row["view"], "segment": row["segment"],
                    "frame_index": row["frame_index"], "demo": row["demo"],
                }
        if count != meta["samples"]:
            raise ValueError(f"{folder}: manifest has {meta['samples']} samples, decoded {count}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python scripts/read_episode.py PATH_TO_EPISODE_FOLDER [...]")
    pairs = 0
    for batch in DataLoader(MiraEpisodes(sys.argv[1:]), batch_size=1):
        if not pairs:
            print("image / state / action / scope_action:",
                  *(tuple(batch[key].shape) for key in ("image", "state", "action", "scope_action")))
        pairs += 1
    print("Aligned training pairs:", pairs)
