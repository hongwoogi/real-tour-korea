"""Overlay roadside signs, marked crossings and actual branches at shared
network nodes. Never infer a junction from two overlapping projected lines.
Run last, after the main land squares and bridge profiles have been made.
"""

from collections import defaultdict
from pathlib import Path
import gzip
import json
import math
import pickle
import sys
import numpy as np
import osmium
import shapely as sh
from route import cache, out, project, origin
from structures import OFFSET

minor = {
    "path": 1.85,
    "footway": 2.1,
    "steps": 1.8,
    "track": 3.1,
    "pedestrian": 3.0,
    "cycleway": 2.75,
    "service": 3.75,
    "residential": 4.75,
    "living_street": 4.0,
    "unclassified": 4.7,
}
added = {"guidepost", "picnic_table", "water_tap"}


def tile(x, z):
    return (math.floor(x / 4096), math.floor(z / 4096))


def identify(route, nodes, ways, selected):
    p = np.asarray(route["points"])
    at = np.r_[0, np.linalg.norm(np.diff(p, axis=0), axis=1).cumsum()]
    loc = {tuple(xz): j for j, xz in enumerate(p)}
    assert len(loc) == len(p)
    found = {}
    for _, wid, *_ in selected:
        if not wid:
            continue
        chain = ways[wid][0]
        for a, b in zip(chain, chain[1:]):
            i, j = loc.get(tuple(nodes[a])), loc.get(tuple(nodes[b]))
            if i is not None and j is not None and abs(i - j) == 1:
                found[a] = i
                found[b] = j
    if len(found) != len(p) - 1 or len(set(found.values())) != len(found):
        raise ValueError("Mismatch between the selected edges and the route vertices")
    return found, at


def arm(nodes, at, refs, wid, chain, t, j, k):
    # Retain only the part that meets the route. At most 44 metres of
    # centreline, cut back halfway when connecting two adjacent junctions.
    path = [nodes[chain[j]]]
    n = j
    distance = 0
    twice = False
    while 0 <= n + k < len(chain):
        n += k
        next_point = nodes[chain[n]]
        length = math.dist(path[-1], next_point)
        if length < 0.04:
            continue
        if distance + length >= 44:
            u = (44 - distance) / length
            path.append([a + (b - a) * u for a, b in zip(path[-1], next_point)])
            break
        path.append(next_point)
        distance += length
        if chain[n] in refs:
            twice = True
            break
    if len(path) < 2:
        return None
    line = sh.LineString(path)
    if line.length < 0.75:
        return None
    if twice:
        from shapely.ops import substring

        line = substring(line, 0, 0.5, normalized=True)
    xy = np.rint(sh.get_coordinates(line.simplify(0.16)) * 10).astype(int).ravel().tolist()
    kind = t["highway"]
    surface = t.get("surface", "")
    code = (
        4
        if kind == "steps"
        else 3
        if surface in ("gravel", "unpaved", "ground", "dirt", "earth", "fine_gravel")
        or (kind == "track" and not surface)
        else 2
        if kind in ("footway", "path", "pedestrian") or surface == "paving_stones"
        else 1
        if kind == "cycleway"
        else 5
        if surface == "concrete"
        else 0
    )
    try:
        width = float(t.get("width", t.get("width:carriageway", "")))
        assert 0 < width < 70
    except (ValueError, AssertionError):
        width = 0.0
    lanes = int(t["lanes"]) if t.get("lanes", "").isdigit() else 0
    base = minor.get(kind, 3.25 * (1 if kind.endswith("_link") else 2))
    if lanes and kind not in ("path", "footway", "cycleway", "steps", "pedestrian"):
        base = 3.25 * lanes
    w = max(1.15, min(18, width or base))
    return [
        round(float(at[refs[chain[j]]]), 2),
        wid,
        code,
        round(w * 10),
        xy,
        t.get("name:ko", t.get("name", "")),
        int(bool(width)),
        int(t.get("oneway") in ("yes", "1", "true", "-1")),
    ]


def features(pbf, route, ids, at):
    points = defaultdict(list)
    stripes = defaultdict(list)
    path = sh.LineString(route["points"])
    zone = path.buffer(65)
    sh.prepare(zone)
    keys = osmium.filter.KeyFilter("information", "highway", "leisure", "man_made")
    for node in osmium.FileProcessor(pbf, osmium.osm.NODE).with_filter(keys):
        t = node.tags
        if node.id in ids and t.get("highway") == "crossing":
            marking = t.get("crossing:markings", "")
            marked = marking not in ("", "no") or not marking and t.get("crossing") == "marked"
            if marked:
                j = ids[node.id]
                stripes[tile(*route["points"][j])].append([round(float(at[j]), 2), node.id])
            continue
        kind = next((t.get(k) for k in ("information", "leisure", "man_made") if t.get(k) in added), None)
        if not kind or not (126.56 < node.lon < 129.10 and 35.0 < node.lat < 37.70):
            continue
        x, y = project.transform(node.lon, node.lat)
        x -= origin[0]
        z = origin[1] - y
        if sh.contains_xy(zone, x, z):
            label = t.get("name:ko", t.get("name", "")) if kind == "guidepost" else ""
            points[tile(x, z)].append([kind, round(x, 2), round(z, 2), "osm", label, node.id])
    return points, stripes


def build(pbf):
    data = json.loads((out / "route.json").read_text(encoding="utf8"))
    with gzip.open(cache / "network.pkl.gz", "rb") as f:
        nodes, ways = pickle.load(f)
    with gzip.open(cache / "selected.pkl.gz", "rb") as f:
        selected = pickle.load(f)
    ids, at = identify(data, nodes, ways, selected)
    streets = defaultdict(list)
    for wid, (chain, t, _) in ways.items():
        # These OSM connections are on the car deck. The actual footway
        # sits outside a continuous crash barrier. Neither is a T junction.
        if wid in (784097956, 784097963):
            continue
        if t.get("highway") == "construction" or t.get("tunnel") == "yes":
            continue
        for j, pt in enumerate(chain):
            if pt not in ids:
                continue
            for k in (-1, 1):
                if not 0 <= j + k < len(chain) or abs(ids.get(chain[j + k], -99) - ids[pt]) == 1:
                    continue
                row = arm(nodes, at, ids, wid, chain, t, j, k)
                if row:
                    streets[tile(*nodes[pt])].append(row)
    # Use the same width on the continuing road as on its junction arm.
    # Match the entire rounded OSM geometry from land.py. Nearby parallel
    # carriageways and footpaths cannot inherit the width by proximity.
    widths = {}
    for group in streets.values():
        for _, wid, kind, dm, _, _, _, oneway in group:
            if kind != 0:
                continue
            line = sh.LineString([nodes[pt] for pt in ways[wid][0]]).simplify(0.91)
            key = tuple(np.rint(sh.get_coordinates(line)).astype(int).ravel())
            widths[key] = (dm / 10, wid, oneway)
    points, stripes = features(pbf, data, ids, at)
    context = json.loads((out / "context.json").read_text(encoding="utf8"))
    markers = set()
    totals = defaultdict(int)
    for i, j in context["tiles"]:
        key = (i, j)
        f = out / "land" / f"{i}_{j}.bin"
        raw = gzip.decompress(f.read_bytes())
        vector = json.loads(raw[OFFSET:])
        changed = False
        for road in vector[2]:
            if road[1] < 0:
                continue
            change = widths.get(tuple(road[0]))
            if change is None:
                continue
            width, wid, oneway = change
            spec = [road[0], width, *(road[2:4] or [None, None]), wid, oneway]
            if spec != road:
                road[:] = spec
                changed = True
            totals["joinedRoads"] += 1
        orig = vector[3]
        # Rebuilding twice does not duplicate map objects.
        extra = points.get(key, [])
        vector[3] = [el for el in orig if el[0] not in added] + extra
        for x in extra:
            totals[x[0]] += 1
        rows = sorted(streets.get(key, []))
        marks = sorted(stripes.get(key, []))
        totals["features"] += len(vector[3])
        totals["roadArms"] += len(rows)
        totals["taggedArms"] += sum(a[6] for a in rows)
        totals["markedCrossings"] += len(marks)
        for a in rows:
            markers.add(a[0])
        if not changed and vector[5:7] == [rows, marks] and vector[3] == orig:
            continue
        vector[5:7] = [rows, marks]
        blob = raw[:OFFSET] + json.dumps(vector, separators=(",", ":"), ensure_ascii=False).encode()
        tmp = f.with_suffix(".bin.tmp")
        tmp.write_bytes(gzip.compress(blob, compresslevel=7, mtime=0))
        tmp.replace(f)
    context["counts"].update(junctions=len(markers), **totals)
    (out / "context.json").write_text(json.dumps(context, separators=(",", ":")), encoding="utf8")
    print("junctions", len(markers), dict(totals))


if __name__ == "__main__":
    build(Path(sys.argv[1]))
