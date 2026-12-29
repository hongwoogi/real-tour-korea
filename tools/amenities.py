"""Merge roadside facilities from the MOIS cycling DB after land.py.

Only modify the vector section of the relevant tiles. Keep the exact pin for
inspection even if the 3D model must stand back from the travel lane.
"""

from collections import defaultdict
import gzip
import json
from math import dist, floor
from scipy.spatial import cKDTree
import shapely as sh
from route import facilities, out, xy

kinds = {"화장실": "toilet", "급수대": "fountain", "공기주입기": "pump"}
data_start = 129**2 * 4 + 513**2 * 2 + 257**2


def build():
    manifest = json.loads((out / "context.json").read_text(encoding="utf8"))
    road = sh.LineString(json.loads((out / "route.json").read_text(encoding="utf8"))["points"])

    def tile(x, z):
        return out / "land" / f"{x}_{z}.bin"

    known = defaultdict(list)
    previous = set()
    for x, z in manifest["tiles"]:
        fields = json.loads(gzip.decompress(tile(x, z).read_bytes())[data_start:])
        for feat in fields[3]:
            if feat[0] not in kinds.values():
                continue
            if len(feat) > 3 and feat[3] == "mois":
                previous.add((x, z))
            else:
                known[feat[0]].append(feat[1:3])
    indices = {key: cKDTree(coords) for key, coords in known.items()}
    close = road.buffer(160)
    sh.prepare(close)
    records = defaultdict(list)
    taken = defaultdict(list)
    matched = 0
    for ty, _, lon, lat in facilities():
        if ty not in kinds or not lon or not lat:
            continue
        x, z = xy(float(lon), float(lat))
        if not sh.contains_xy(close, x, z):
            continue
        name = kinds[ty]
        # The national CSV often describes the entrance, OSM the facility.
        tolerance = 32 if name == "toilet" else 16
        if name in indices and indices[name].query([x, z])[0] < tolerance:
            matched += 1
            continue
        if any(dist(p, (x, z)) < 10 for p in taken[name]):
            continue
        taken[name].append((x, z))
        records[(floor(x / 4096), floor(z / 4096))].append([name, round(x, 1), round(z, 1), "mois"])
    for key in sorted(previous | records.keys()):
        path = tile(*key)
        data = gzip.decompress(path.read_bytes())
        fields = json.loads(data[data_start:])
        fields[3] = [r for r in fields[3] if len(r) < 4 or r[3] != "mois"] + records[key]
        blob = data[:data_start] + json.dumps(fields, ensure_ascii=False, separators=(",", ":")).encode()
        if data != blob:
            path.write_bytes(gzip.compress(blob, compresslevel=7, mtime=0))
    counts = manifest["counts"]
    n = sum(map(len, records.values()))
    counts["features"] += n - counts.get("moisFeatures", 0)
    counts["moisFeatures"] = n
    counts["moisMatches"] = matched
    (out / "context.json").write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf8")
    print(
        "MOIS additions", n, {k: len(v) for k, v in taken.items()}, "matching nearby OSM features", matched
    )


if __name__ == "__main__":
    build()
