"""Keep all public transit observations, including coincident BIS identifiers.

Deduplication is for display only. In particular, retain stations serving the
opposite direction even if they bear the same name on the two sides of a road.
"""

from collections import defaultdict
import csv
import gzip
import json
import math
import re

import numpy as np
import shapely as sh
from scipy.spatial import cKDTree

from route import cache, out, origin, project

OFFSET = 129**2 * 4 + 2 * 513**2 + 257**2


def get_rows():
    with (cache / "stops-20261109.csv").open(encoding="cp949", newline="") as f:
        source = csv.reader(f)
        assert next(source)[:4] == ["정류장번호", "정류장명", "위도", "경도"]
        rows = [r for r in source if r]
    assert len({r[0] for r in rows}) == len(rows)
    return rows


def sorted_points():
    data = json.loads((out / "route.json").read_bytes())
    path = np.asarray(data["points"])
    lines = sh.linestrings(np.stack([path[:-1], path[1:]], axis=1))
    chain = np.r_[0, np.cumsum(sh.length(lines))]
    source = get_rows()
    e, n = project.transform([float(r[3]) for r in source], [float(r[2]) for r in source])
    coord = np.column_stack([np.asarray(e) - origin[0], origin[1] - np.asarray(n)])
    tree = sh.STRtree(lines)
    chosen = tree.query_nearest(sh.points(coord), max_distance=220, all_matches=True)
    # At a vertex prefer the earlier segment. This also fixes ties under bridges.
    order = np.lexsort((chosen[1], chosen[0]))
    a, b = chosen[:, order]
    unique = np.r_[True, np.diff(a) > 0]
    items = a[unique]
    line = b[unique]
    records = [source[i] for i in items]
    xy = coord[items]
    points = sh.points(xy)
    distance = sh.distance(points, lines[line])
    at = chain[line] + sh.line_locate_point(lines[line], points)
    return len(source), records, xy, distance, at


def fold(s):
    return re.sub("[^가-힣a-zA-Z0-9]", "", s).lower()


def build():
    total, rows, coordinates, distances, at = sorted_points()
    catalog = out / "context.json"
    context = json.loads(catalog.read_bytes())
    files = [out / "land" / f"{i}_{j}.bin" for i, j in context["tiles"]]
    observed = []
    for path in files:
        data = json.loads(gzip.decompress(path.read_bytes())[OFFSET:])
        observed.extend(r[1:3] for r in data[3] if r[0] == "bus" and (len(r) <= 3 or r[3] != "tago"))
    tree = cKDTree(observed)
    aligned, _ = tree.query(coordinates, distance_upper_bound=12)
    cluster = np.arange(len(rows))
    points = cKDTree(coordinates)
    # Only fold into a primary record, avoiding transitive chains of stops.
    for i, r in enumerate(rows):
        candidates = []
        for j in points.query_ball_point(coordinates[i], 7.5):
            if j >= i or cluster[j] != j:
                continue
            gap = np.linalg.norm(coordinates[i] - coordinates[j])
            if gap <= 1.6 or (fold(r[1]) == fold(rows[j][1]) and (r[8] != rows[j][8] or gap <= 3.6)):
                candidates.append((gap, j))
        if candidates:
            cluster[i] = min(candidates)[1]
    by_tile = defaultdict(list)
    for i, (r, (x, z), d, m, offset) in enumerate(zip(rows, coordinates, distances, at, aligned)):
        ref = [
            r[0],
            r[8],
            round(float(m), 2),
            round(float(d), 2),
            round(float(offset), 2) if math.isfinite(offset) else None,
            rows[cluster[i]][0],
        ]
        key = math.floor(x / 4096), math.floor(z / 4096)
        by_tile[key].append(
            ["bus", round(float(x), 2), round(float(z), 2), "tago", r[1], None, None, None, None, ref]
        )
    assert set(by_tile).issubset({tuple(r) for r in context["tiles"]})
    count = changed = 0
    for path in files:
        raw = gzip.decompress(path.read_bytes())
        data = json.loads(raw[OFFSET:])
        features = [r for r in data[3] if len(r) <= 3 or r[3] != "tago"]
        features += by_tile[tuple(map(int, path.stem.split("_")))]
        count += len(features)
        if features == data[3]:
            continue
        data[3] = features
        payload = json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode("utf8")
        path.write_bytes(gzip.compress(raw[:OFFSET] + payload, compresslevel=9, mtime=0))
        changed += 1
    counts = dict(
        features=count,
        tagoRows=total,
        tagoNear=len(rows),
        tagoClose=int(np.sum(distances <= 25)),
        tagoDistinct=len(set(cluster)),
        tagoOSM=int(np.sum(np.isfinite(aligned))),
    )
    context["counts"].update(counts)
    catalog.write_text(json.dumps(context, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print("BIS", counts, "changed", changed)


if __name__ == "__main__":
    build()
