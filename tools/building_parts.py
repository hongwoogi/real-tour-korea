"""Extract vertical sections of mapped buildings and the geometry of six
Han River landmarks from the same OSM snapshot used for the road network.
Coordinates in the game are east/south metres relative to the route origin.
"""

from collections import defaultdict
import gzip
import json
from math import atan2, pi
import re
import sys

import numpy as np
import osmium
import shapely as sh

from amenities import data_start
from route import origin, out, project

CUSTOM = {64989671, 914963586, 270596342, 874639189, 874639190, 621752528, 1465162036, 1465162037}


def collect(pbf):
    line = sh.LineString(json.loads((out / "route.json").read_bytes())["points"])
    bounds = line.simplify(20).buffer(1880)
    sh.prepare(bounds)
    source = (
        osmium.FileProcessor(pbf)
        .with_locations()
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(osmium.filter.KeyFilter("building:part", "building"))
    )
    for way in source:
        if not way.nodes or not way.nodes[0].location.valid():
            continue
        t = way.tags
        if way.id not in CUSTOM and t.get("building:part", "no") == "no":
            continue
        n = way.nodes[0]
        x, y = project.transform(n.lon, n.lat)
        if not sh.contains_xy(bounds, x - origin[0], origin[1] - y):
            continue
        coords = np.array([(q.lon, q.lat) for q in way.nodes if q.location.valid()])
        if len(coords) < 4 or not way.is_closed():
            continue
        a, b = project.transform(*coords.T)
        poly = sh.Polygon(np.column_stack([a - origin[0], origin[1] - b]))
        if not poly.is_valid:
            poly = poly.buffer(0)
        if poly.area > 1:
            yield way.id, dict(t), poly


def packed(ring):
    return np.rint(sh.get_coordinates(ring)[:-1] * 10).astype(int).ravel().tolist()


def sites(data):
    by_id = {k: (t, g) for k, t, g in data}

    def rect(k):
        tags, poly = by_id[k]
        points = sh.get_coordinates(sh.oriented_envelope(poly))[:-1]
        a, b = points.mean(axis=0)
        sides = np.diff(points, axis=0)[:2]
        lengths = np.linalg.norm(sides, axis=1)
        dx, dz = sides[lengths.argmax()]
        return dict(
            id=k,
            x=round(float(a), 2),
            z=round(float(b), 2),
            angle=round(atan2(-dz, dx) % pi, 5),
            width=round(float(max(lengths)), 2),
            depth=round(float(min(lengths)), 2),
            height=float(tags.get("height", 0)),
        )

    def outline(k):
        return dict(rect(k), outline=packed(by_id[k][1].exterior))

    gold = dict(
        body=rect(463188395), crown=outline(463384209), sides=[rect(k) for k in [463188396, 463188397]]
    )
    assembly = dict(
        base=outline(608162297),
        main=rect(608162749),
        roof=rect(639632935),
        dome=rect(270594679),
        columns=[rect(k) for k in range(608164568, 608164592)],
    )
    assert all(abs(c["height"] - 40) < 0.05 for c in assembly["columns"])
    # Sample the actual shapes of the stacked storeys along common radial
    # lines. These are horizontal controls for a smooth loft, not floor plans.
    centre = by_id[914963586][1].centroid
    angles = np.arange(48) * (pi / 24)
    rays = [
        sh.LineString([(centre.x, centre.y), (centre.x + 100 * np.cos(a), centre.y + 100 * np.sin(a))])
        for a in angles
    ]
    rings = []
    for k, storey in [
        (914963586, 0),
        (879571752, 40),
        (888605473, 42),
        (879571750, 50),
        (888605472, 79),
        (879798717, 85),
        (888605471, 107),
        (879798716, 118),
        (888605470, 120),
    ]:
        tags, poly = by_id[k]
        assert poly.contains(centre)
        if 0 < storey != 40:
            assert int(tags["building:levels"]) == storey
        lengths = np.rint(sh.length(sh.intersection(rays, poly)) * 100).astype(int)
        assert lengths.min() > 600 and lengths.max() < 5500
        rings.append([k, storey, lengths.tolist()])
    lobes = [rect(635073469), rect(635073470)]
    lotte = dict(
        id=914963586,
        x=round(centre.x, 2),
        z=round(centre.y, 2),
        height=float(by_id[914963586][0]["height"]),
        rings=rings,
        crown=lobes,
    )
    offices = [outline(k) for k in [874639189, 874639190, 621752528]]
    # A complex-level title can refer to the office tower even at the
    # street-level entrances to the mall or over the low adjoining wing.
    pavilions = [dict(outline(k), height=17.0) for k in (1465162036, 1465162037)]
    annex = [outline(k) for k in (463613650, 463613651, 463613652)]
    assert all(part["height"] == 15 for part in annex)
    return dict(
        gold=gold, assembly=assembly, lotte=lotte, offices=offices, pavilions=pavilions, annex=annex
    )


def value(t, key):
    s = t.get(key, "")
    return float(s.rstrip(" m")) if re.fullmatch(r"[0-9]+(?:\.[0-9]+)?(?: ?m)?", s) else 0.0


def prepare(parent, row, matches):
    # Keep the more reliable parent height when available. The separate
    # sections are relative to this common base, including intermediate
    # storeys and the roof overhang. Very inconsistent heights are rejected.
    pieces = []
    for k, t, poly in matches:
        height = value(t, "height")
        levels = value(t, "building:levels")
        if not (height or levels):
            continue
        ratio = row[1] * 0.1 / row[7] if len(row) > 7 and row[7] and row[1] else 3.07
        if not 2.5 <= ratio <= 4.8:
            ratio = 3.07
        high = height or levels * ratio
        low = value(t, "min_height") or value(t, "building:min_level") * ratio
        if not 0 <= low < high <= 560:
            continue
        geom = sh.intersection(poly, parent, grid_size=0.1)
        if geom.area < 2:
            continue
        glass = t.get("building:material") == "glass"
        pieces.append((k, geom, low, high, glass, bool(height)))
    if len(pieces) < 2:
        return
    cover = sh.union_all([p[1] for p in pieces], grid_size=0.1).area / parent.area
    if cover < 0.78:
        return
    high = max(p[3] for p in pieces)
    use_parent = row[3] in (1, 4)
    scale = row[1] * 0.1 / high if use_parent else 1
    if not 0.7 <= scale <= 1.36:
        return
    solids = [
        (g, round(low * scale * 10), round(h * scale * 10), glass) for k, g, low, h, glass, _ in pieces
    ]
    elevations = sorted({h for _, a, b, _ in solids for h in (a, b)})
    if len(elevations) < 3:
        return
    layers = []
    for a, b in zip(elevations, elevations[1:]):
        section = [(g, w) for g, lo, hi, w in solids if lo <= a and hi >= b]
        if not section:
            return
        merged = sh.union_all([g for g, w in section], grid_size=0.1)
        polygons = []
        for v in sh.get_parts(merged):
            if v.geom_type != "Polygon" or v.area < 2:
                continue
            simplified = sh.set_precision(v.simplify(0.24), 0.1)
            if simplified.is_empty or simplified.geom_type != "Polygon":
                continue
            paths = [packed(simplified.exterior)]
            paths.extend(packed(h) for h in simplified.interiors if sh.Polygon(h).area > 1)
            if any(len(p) < 6 for p in paths):
                continue
            polygons.append(paths)
        if not polygons:
            return
        glass = int(sum(g.area * (1 if w else -1) for g, w in section) > 0)
        if layers and layers[-1][2:] == [glass, polygons]:
            layers[-1][1] = b
        else:
            layers.append([a, b, glass, polygons])
    if len(layers) < 2 or len(layers) > 26 or layers[0][0] != 0:
        return
    # Distinct elevations, topology and provenance are stored with the
    # same building in the same landscape tile. No global mesh cache.
    return [[k for k, *_ in pieces], sum(int(t[-1]) for t in pieces), layers]


def build(data):
    context_file = out / "context.json"
    manifest = json.loads(context_file.read_bytes())
    landmarks = sites(data)
    manifest["seoul"] = landmarks
    # Accepted building parts must be inside one existing building and
    # distant from other potential matches. Never invent a parent or
    # duplicate geometry in an adjacent tile.
    parts = [
        (k, t, p)
        for k, t, p in data
        if t.get("building:part", "no") != "no" and (t.get("height") or t.get("building:levels"))
    ]
    index = sh.STRtree([p[2] for p in parts])
    custom = [
        sh.Point(p["x"], p["z"])
        for p in [
            landmarks["gold"]["body"],
            landmarks["assembly"]["main"],
            landmarks["lotte"],
            *landmarks["offices"],
        ]
    ]
    groups = defaultdict(list)
    for x, z in manifest["tiles"]:
        bounds = sh.box(x * 4096 - 450, z * 4096 - 450, (x + 1) * 4096 + 450, (z + 1) * 4096 + 450)
        if len(index.query(bounds)) == 0:
            continue
        for i, row in enumerate(
            json.loads(gzip.decompress((out / "land" / f"{x}_{z}.bin").read_bytes())[data_start:])[0]
        ):
            base = sh.Polygon(np.array(row[0]).reshape(-1, 2) * 0.5).buffer(0)
            if base.area < 4 or len(row) > 8 and row[8] or any(base.contains(pt) for pt in custom):
                continue
            for j in index.query(base, predicate="intersects"):
                k, t, p = parts[j]
                score = base.intersection(p).area / p.area
                if score >= 0.75:
                    groups[k].append((score, x, z, i, int(j)))
    accepted = defaultdict(lambda: defaultdict(list))
    for k, candidates in groups.items():
        if len(candidates) != 1:
            continue
        score, x, z, i, j = candidates[0]
        accepted[x, z][i].append(parts[j])
    changed = used = measured = buildings = levels = 0
    for x, z in manifest["tiles"]:
        file = out / "land" / f"{x}_{z}.bin"
        raw = gzip.decompress(file.read_bytes())
        fields = json.loads(raw[data_start:])
        updates = 0
        for i, row in enumerate(fields[0]):
            matches = accepted[x, z].get(i, [])
            original = row[10] if len(row) > 10 else None
            packet = None
            if len(matches) >= 2:
                polygon = sh.Polygon(np.array(row[0]).reshape(-1, 2) * 0.5).buffer(0)
                packet = prepare(polygon, row, sorted(matches, key=lambda p: p[0]))
            if packet:
                used += len(packet[0])
                measured += packet[1]
                buildings += 1
                levels += len(packet[2])
            if packet == original:
                continue
            updates += 1
            if packet:
                while len(row) < 10:
                    row.append(None)
                row[10:11] = [packet]
            else:
                row.pop()
                while len(row) > 7 and row[-1] is None:
                    row.pop()
        if updates:
            changed += 1
            blob = raw[:data_start] + json.dumps(fields, ensure_ascii=False, separators=(",", ":")).encode()
            tmp = file.with_suffix(".bin.tmp")
            tmp.write_bytes(gzip.compress(blob, 7, mtime=0))
            tmp.replace(file)
    manifest["counts"].update(
        partBuildings=buildings, partSources=used, partHeights=measured, partSections=levels
    )
    context_file.write_text(
        json.dumps(manifest, separators=(",", ":"), ensure_ascii=False), encoding="utf8"
    )
    print(
        "Building sections",
        levels,
        "buildings",
        buildings,
        "from",
        used,
        "parts",
        measured,
        "tagged heights, tiles changed",
        changed,
    )


if __name__ == "__main__":
    build(list(collect(sys.argv[1])))
