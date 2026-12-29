"""Offline-only helpers for fusing building evidence without changing footprint IDs."""

from collections import Counter
import json
import gzip
import numpy as np
import shapely as sh
from route import out

OFFSET = 129**2 * 4 + 513**2 * 2 + 257**2
SOURCES = (
    "noHeight",
    "tagHeight",
    "storeys",
    "localPrior",
    "registryHeight",
    "registryLevels",
    "globalModel",
    "onlineLevels",
    "seoulHeight",
    "seoulLevels",
    "facilityHeight",
)


class Structures:
    def __init__(self):
        self.manifest = json.loads((out / "context.json").read_text(encoding="utf8"))
        self.files = []
        self.rows = []
        for x, z in self.manifest["tiles"]:
            path = out / "land" / f"{x}_{z}.bin"
            fields = json.loads(gzip.decompress(path.read_bytes())[OFFSET:])
            self.files.append((path, len(self.rows), len(fields[0])))
            self.rows.extend(fields[0])
        self.geometry = sh.buffer([sh.Polygon(np.asarray(r[0]).reshape(-1, 2) * 0.5) for r in self.rows], 0)
        self.index = sh.STRtree(self.geometry)
        self.area = sh.area(self.geometry)

    def save(self, extra):
        changes = 0
        for path, start, n in self.files:
            if not n:
                continue
            data = gzip.decompress(path.read_bytes())
            fields = json.loads(data[OFFSET:])
            rows = self.rows[start : start + n]
            if fields[0] == rows:
                continue
            fields[0] = rows
            blob = data[:OFFSET] + json.dumps(fields, ensure_ascii=False, separators=(",", ":")).encode()
            # A crash must never leave an incomplete gzip member in the game.
            tmp = path.with_suffix(".bin.tmp")
            tmp.write_bytes(gzip.compress(blob, compresslevel=7, mtime=0))
            tmp.replace(path)
            changes += 1
        bysource = Counter(r[3] for r in self.rows)
        counts = self.manifest["counts"]
        counts.update({k: bysource[i] for i, k in enumerate(SOURCES)})
        counts.update(
            estimated=bysource[0] + bysource[3] + bysource[6], roofShapes=sum(bool(r[4]) for r in self.rows)
        )
        counts.update(extra)
        (out / "context.json").write_text(json.dumps(self.manifest, separators=(",", ":")), encoding="utf8")
        print("Tiles changed", changes, "counts", counts)
