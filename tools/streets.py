"""Bind OSM street attributes to complete matching centreline geometries.
Includes only motorable roads beside the tour. Map edits are detected by
recomputing the same .91 m simplification and metre rounding as land.py.
"""

from collections import defaultdict, Counter
import gzip
import json
from pathlib import Path
import re
import sys
import numpy as np
import osmium
import shapely as sh
from route import cache, out, project, origin
from structures import OFFSET

types = {
    "motorway",
    "trunk",
    "primary",
    "secondary",
    "tertiary",
    "residential",
    "unclassified",
    "service",
    "living_street",
}
types.update(name + "_link" for name in ("motorway", "trunk", "primary", "secondary", "tertiary"))
highways = {"motorway": 61, "trunk": 54, "primary": 46, "secondary": 39, "tertiary": 32}


def get_data():
    context = json.loads((out / "context.json").read_text(encoding="utf8"))
    return context, [out / "land" / f"{x}_{z}.bin" for x, z in context["tiles"]]


def load(f):
    raw = gzip.decompress(f.read_bytes())
    return raw, json.loads(raw[OFFSET:])


def find_ways(files, pbf):
    archive = cache / "beside.json"
    if pbf is None:
        return {tuple(line): data for line, data in json.loads(archive.read_text(encoding="utf8"))}
    lines = set()
    for f in files:
        _, vec = load(f)
        lines.update(tuple(row[0]) for row in vec[2] if row[1] > 0)
        lines.update(tuple(row[0]) for row in vec[1] if row[3] == 0)
    starts = {k[:2] for k in lines}
    tags = {}
    repeated = set()
    # No placeholder nodes for invalid map references.
    roads = (
        osmium.FileProcessor(pbf)
        .with_locations()
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(osmium.filter.KeyFilter("highway"))
    )
    for way in roads:
        t = way.tags
        if t.get("highway") not in types or not way.nodes or not way.nodes[0].location.valid():
            continue
        n = way.nodes[0]
        if not (126.45 < n.lon < 129.24 and 34.91 < n.lat < 37.82):
            continue
        x, y = project.transform(n.lon, n.lat)
        if (round(x - origin[0]), round(origin[1] - y)) not in starts:
            continue
        coords = np.array([(n.lon, n.lat) for n in way.nodes if n.location.valid()])
        if len(coords) < 2:
            continue
        a, b = project.transform(*coords.T)
        shape = sh.LineString(np.column_stack((a - origin[0], origin[1] - b))).simplify(0.91)
        line = tuple(np.rint(sh.get_coordinates(shape)).astype(int).ravel().tolist())
        if line not in lines:
            continue
        if line in tags:
            repeated.add(line)
            continue
        tags[line] = {
            **{
                k: t[k]
                for k in (
                    "highway",
                    "name:ko",
                    "name",
                    "oneway",
                    "junction",
                    "lanes",
                    "width",
                    "maxspeed",
                    "access",
                    "motor_vehicle",
                    "motorcar",
                    "vehicle",
                    "service",
                    "ref",
                    "bridge",
                    "construction",
                    "lanes:forward",
                    "lanes:backward",
                )
                if k in t
            },
            "id": way.id,
            "a": n.ref,
            "b": way.nodes[-1].ref,
        }
    for line in repeated:
        tags.pop(line)
    archive.write_text(
        json.dumps(
            [[list(row), tags[row]] for row in sorted(tags)], ensure_ascii=False, separators=(",", ":")
        ),
        encoding="utf8",
    )
    print("matched", len(tags), "of", len(lines), "ambiguous", len(repeated), flush=True)
    print(Counter(t["highway"] for t in tags.values()), flush=True)
    return tags


def numbers(tags):
    one = tags.get(
        "oneway",
        "yes"
        if tags.get("junction") == "roundabout" or tags["highway"] in ("motorway", "motorway_link")
        else "no",
    )
    sign = -1 if one == "-1" else int(one in ("yes", "1", "true"))
    lanes = int(tags["lanes"]) if tags.get("lanes", "").isdigit() else 0
    w = re.fullmatch(r"(\d+(?:\.\d+)?)\s*m?", tags.get("width", "").strip())
    return min(lanes, 12), sign, float(w.group(1)) if w else 0


def directions(attributes, excluded):
    """Give a moving vehicle a single position in metres across connected
    ways. Joins must be reciprocal, high-quality continuations at common OSM
    nodes with compatible directions. No turns based on map proximity."""
    ends = defaultdict(list)
    refs = {}
    for line, t in attributes.items():
        if t["highway"] not in highways or t["id"] in excluded:
            continue
        if any(
            t.get(k, "yes") not in ("yes", "designated", "permissive")
            for k in ("motor_vehicle", "motorcar", "vehicle", "access")
        ):
            continue
        if t.get("construction") or t.get("junction") or t.get("a") == t.get("b"):
            continue
        if re.search(r"폐쇄|통제|공사중|자전거길", t.get("name", "")):
            continue
        pts = np.array(line, dtype=float).reshape(-1, 2)
        length = float(np.linalg.norm(np.diff(pts, axis=0), axis=1).sum())
        if length < 10:
            continue
        lanes, signed, _ = numbers(t)
        refs[line] = length, signed
        for end, node in enumerate((t["a"], t["b"])):
            forward = pts if not end else pts[::-1]
            i = 1
            while i < len(pts) - 1 and np.linalg.norm(forward[i] - forward[0]) < 5:
                i += 1
            delta = forward[i] - forward[0]
            ends[node].append(
                (line, end, delta / max(0.01, np.linalg.norm(delta)), signed * (-1 if end else 1))
            )
    pairs = {}
    for group in ends.values():
        if len(group) < 2:
            continue
        for k, e, v, way in group:
            cand = []
            for j, side, d, w in group:
                if j == k or way != -w:
                    continue
                a, b = attributes[k], attributes[j]
                if a["highway"] != b["highway"]:
                    continue
                if a.get("name") and b.get("name") and a["name"] != b["name"]:
                    continue
                score = -float(np.dot(v, d))
                if score > 0.8:
                    cand.append((score, j, side))
            cand.sort(reverse=True)
            if cand and (len(cand) == 1 or cand[0][0] - cand[1][0] > 0.075):
                pairs[(k, e)] = cand[0][1:]
    nexts = {k: v for k, v in pairs.items() if pairs.get(v) == k}
    tracks = {}
    used = set()
    # The public PBF is read in way-ID order. A cached coordinate index is
    # sorted spatially. Choose the same end of each chain for either input.
    for line in sorted(refs):
        if line in used:
            continue
        for start in (0, 1):
            if (line, start) in nexts or line in used:
                continue
            active = []
            k, side = line, start
            dist = 0
            while k not in used:
                used.add(k)
                length, _ = refs[k]
                direction = -1 if side else 1
                active.append((k, direction, dist + (length if side else 0)))
                dist += length
                nxt = nexts.get((k, 1 - side))
                if not nxt:
                    break
                k, side = nxt
            if dist < 158:
                continue
            group_id = min(attributes[k]["id"] for k, _, _ in active)
            for k, direction, start_m in active:
                if refs[k][1]:
                    assert refs[k][1] * direction == refs[line][1] * (1 if start == 0 else -1)
                tracks[k] = [
                    group_id,
                    direction,
                    round(10 * start_m),
                    round(10 * dist),
                    highways[attributes[k]["highway"]],
                ]
    return tracks


def build(pbf):
    context, files = get_data()
    tags = find_ways(files, pbf)
    exclude = {r[1] for r in json.loads((out / "roads.json").read_text(encoding="utf8"))}
    for f in files:
        _, v = load(f)
        # These roads lead straight down to the bicycle route. Keep them clear.
        exclude.update(a[1] for a in v[5])
    runs = directions(tags, exclude)
    totals = Counter()
    seen = set()
    for f in files:
        raw, vec = load(f)
        changed = False
        for idx in (1, 2):
            for row in vec[idx]:
                key = tuple(row[0])
                if key not in tags or idx == 1 and row[3] != 0 or idx == 2 and row[1] <= 0:
                    continue
                t = tags[key]
                lanes, one, width = numbers(t)
                name = t.get("name:ko", t.get("name", ""))
                info = [t["id"], name, t["highway"], lanes, one, width]
                if key in runs:
                    info.append(runs[key])
                if idx == 1:
                    if row[5] != t["id"]:
                        raise ValueError("Bridge ID mismatch")
                    updated = row[:9] + [None] * (9 - len(row)) + [info]
                else:
                    updated = row[:6] + [None] * (6 - len(row)) + [info]
                    if not updated[4]:
                        updated[5] = int(one != 0)
                        if 1.0 <= width <= 35:
                            updated[1] = width
                        elif lanes > 0 and t["highway"] in highways:
                            # Per-carriageway widths. A one-way approach with
                            # two lanes is not as wide as both directions.
                            margin = 1.54 if t["highway"] in ("motorway", "trunk") else 0.72
                            updated[1] = min(30, round(lanes * 3.24 + margin, 1))
                if key not in seen:
                    totals["streetWays"] += 1
                    totals["streetLanes"] += int(lanes > 0)
                    totals["streetNames"] += int(bool(name))
                    totals["streetWidths"] += int(width > 0)
                    totals["streetOneWay"] += int(one != 0)
                    totals["driveWays"] += int(key in runs)
                    seen.add(key)
                if row != updated:
                    row[:] = updated
                    changed = True
        if changed:
            blob = raw[:OFFSET] + json.dumps(vec, separators=(",", ":"), ensure_ascii=False).encode()
            temp = f.with_suffix(".bin.tmp")
            temp.write_bytes(gzip.compress(blob, 7, mtime=0))
            temp.replace(f)
    totals["driveRoutes"] = len({r[0] for r in runs.values()})
    print(dict(totals))
    context["counts"].update(totals)
    (out / "context.json").write_text(json.dumps(context, separators=(",", ":")), encoding="utf8")


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else None)
