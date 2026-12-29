"""Fit optional tunnel-style growing structures to measured FarmMap areas.

Never displace an observed building or widen a plot. A FarmMap facility class
does not specify a roof. All covers are explicitly labelled as estimates.
"""

from collections import defaultdict
import base64
import gzip
import json
import math
import struct
import numpy as np
import shapely as sh

from route import out

HEADER = 129**2 * 4 + 513**2 * 2 + 257**2


def layers():
    context = json.loads((out / "context.json").read_bytes())
    paths = []
    buildings = []
    sites = []
    for i, j in context["tiles"]:
        blob = gzip.decompress((out / "land" / f"{i}_{j}.bin").read_bytes())
        data = json.loads(blob[HEADER:])
        buildings.extend(data[0])
        for line, width, *_ in data[2]:
            if len(line) > 2:
                paths.append((sh.LineString(np.asarray(line).reshape(-1, 2)), 0.55 * abs(width) + 0.7))
        for _, _, _, width, line, *_ in data[5]:
            paths.append((sh.LineString(np.asarray(line).reshape(-1, 2) * 0.1), width * 0.05 + 0.52))
        for r in (data[8] or []) if len(data) > 8 else []:
            paths.append((sh.LineString(np.asarray(r[5]).reshape(-1, 2) * 0.1), r[4] * 0.05 + 0.46))
        for _, kind, _, _, _, rings, *_ in (data[7] or []) if len(data) > 7 else []:
            if kind in ("farmland", "greenhouse_horticulture", "orchard"):
                continue
            xy = [np.asarray(r).reshape(-1, 2) * 0.5 for r in rings]
            sites.append(sh.Polygon(xy[0], xy[1:]))
    geo = sh.make_valid([sh.Polygon(np.array(b[0]).reshape(-1, 2) * 0.5) for b in buildings])
    track = np.array(json.loads((out / "route.json").read_bytes())["points"])
    segments = sh.linestrings(np.stack([track[:-1], track[1:]], axis=1))
    ways, widths = map(np.asarray, zip(*paths))
    return context, buildings, geo, sh.STRtree(segments), sh.STRtree(ways), widths, sh.STRtree(sites)


def dims(polygons):
    rect = sh.oriented_envelope(polygons)
    points = sh.get_coordinates(rect).reshape(-1, 5, 2)
    mid = (points[:, 0] + points[:, 2]) * 0.5
    v = np.diff(points[:, :3], axis=1)
    spans = np.linalg.norm(v, axis=2)
    vectors = v[np.arange(len(rect)), np.argmax(spans, axis=1)]
    width, length = np.sort(spans, axis=1).T
    angle = np.arctan2(vectors[:, 1], vectors[:, 0]) % math.pi
    return mid, width, length, angle


def polygons(rows):
    s, c = np.sin(rows[:, 2, None]), np.cos(rows[:, 2, None])
    side = rows[:, 3, None] * np.array([-0.5, 0.5, 0.5, -0.5])
    along = rows[:, 4, None] * np.array([-0.5, -0.5, 0.5, 0.5])
    x = rows[:, 0, None] + side * s + along * c
    z = rows[:, 1, None] - side * c + along * s
    return sh.polygons(np.stack([x, z], axis=-1))


def rounded(rows):
    scale = np.array([8, 8, 32767 / math.pi, 10, 10])
    return np.rint(rows * scale) / scale


def clear(roofs, route, paths, widths, sites, offset=6.9):
    keep = np.ones(len(roofs), dtype=bool)
    keep[route.query(roofs, predicate="dwithin", distance=offset)[0]] = False
    keep[sites.query(roofs, predicate="dwithin", distance=0.3)[0]] = False
    a, b = paths.query(roofs, predicate="dwithin", distance=float(widths.max()))
    keep[a[sh.distance(roofs[a], paths.geometries[b]) < widths[b]]] = False
    return keep


def roofs_on_buildings(plots, buildings, shells, route, paths, widths, sites):
    i, j = sh.STRtree(plots).query(shells, predicate="intersects")
    ratio = sh.area(sh.intersection(shells[i], plots[j])) / np.maximum(1, sh.area(shells[i]))
    candidates = (ratio >= 0.86) & np.array(
        [
            buildings[n][2] in (0, 2)
            and buildings[n][3] in (3, 6)
            and 27 <= buildings[n][1] <= 68
            and not any(buildings[n][4:6])
            and not any(buildings[n][7:12])
            for n in i
        ]
    )
    owners = i[candidates]
    centres, w, l, angle = dims(shells[owners])
    rectangular = (
        (w >= 3.7) & (w <= 52) & (l > 12) & (l > 1.39 * w) & (sh.area(shells[owners]) > 0.884 * w * l)
    )
    rows = rounded(np.column_stack((centres, angle, w * 0.958, l * 0.982))[rectangular])
    owners = owners[rectangular]
    boxes = polygons(rows)
    ok = clear(boxes, route, paths, widths, sites)
    # Reject an estimated eave overlapping a second mapped building.
    a, b = sh.STRtree(shells).query(boxes, predicate="intersects")
    ok[a[b != owners[a]]] = False
    return dict(zip(owners[ok].tolist(), rows[ok])), int(np.sum(ratio > 0.70))


def vacant(plots, blocked, route, paths, widths, sites):
    # Test narrow contiguous strips in the field's own reference frame.
    # Every strip, including an end margin, must lie inside the footprint.
    centre, w, l, theta = dims(plots)
    pitches = np.clip(np.rint(w / 7.35).astype(int), 1, 34)
    step = w / pitches
    sections = np.maximum(1, np.floor(l / 2.5).astype(int))
    ids = np.repeat(np.arange(len(w)), pitches * sections)
    idx = np.arange(len(ids)) - np.repeat(
        np.cumsum(pitches * sections) - pitches * sections, pitches * sections
    )
    row = idx // sections[ids]
    col = idx % sections[ids]
    d = (row + 0.5) * step[ids] - w[ids] * 0.5
    longitudinal = l / sections
    k = longitudinal[ids] * (col + 0.5) - l[ids] * 0.5
    s, c = np.sin(theta[ids]), np.cos(theta[ids])
    x = centre[ids, 0] + s * d + c * k
    z = centre[ids, 1] - c * d + s * k
    widths0 = np.minimum(step * 0.846, 8.75)
    coords = np.column_stack((x, z, theta[ids], widths0[ids], longitudinal[ids]))
    pieces = polygons(coords)
    sh.prepare(plots)
    valid = (coords[:, 3] > 3.32) & sh.contains(plots[ids], pieces)
    valid[blocked.query(pieces, predicate="dwithin", distance=0.68)[0]] = False
    valid &= clear(pieces, route, paths, widths, sites)
    take = np.flatnonzero(valid)
    split = np.where((np.diff(take) != 1) | (np.diff(row[take]) != 0) | (np.diff(ids[take]) != 0))[0] + 1
    first, last = take[np.r_[0, split]], take[np.r_[split - 1, -1]]
    result = coords[first].copy()
    result[:, :2] = (coords[first, :2] + coords[last, :2]) * 0.5
    result[:, 3] -= 0.21
    result[:, 4] = longitudinal[ids[first]] * (last - first + 1) - 0.71
    select = (result[:, 4] >= 10.8) & (result[:, 3] >= 3.32) & (result[:, 4] > result[:, 3] * 1.55)
    result = rounded(result[select])
    boxes = polygons(result)
    owners = ids[first[select]]
    inside = sh.contains(plots[owners], boxes)
    good = inside & clear(boxes, route, paths, widths, sites)
    good[blocked.query(boxes, predicate="dwithin", distance=0.43)[0]] = False
    a, b = sh.STRtree(boxes).query(boxes, predicate="dwithin", distance=0.12)
    good[a[a > b]] = False
    result = result[good]
    return result


def place(plots):
    # Remove the annotation of the precision grid before intersection and
    # select coincident structures deterministically across district files.
    plots = sh.from_wkb(sh.to_wkb(plots))
    ij = np.floor(0.5 * (sh.bounds(plots)[:, :2] + sh.bounds(plots)[:, 2:]) / 4096)
    plots = plots[np.lexsort((ij[:, 1], ij[:, 0]))]
    meta, records, geo, path, ways, widths, sites = layers()
    mapped, overlap = roofs_on_buildings(plots, records, geo, path, ways, widths, sites)
    existing = polygons(np.array(list(mapped.values())))
    avoid = sh.STRtree(np.concatenate([geo, existing]))
    estimates = vacant(plots, avoid, path, ways, widths, sites)
    print(
        "Farm structures",
        overlap,
        "overlaps,",
        len(mapped),
        "matched,",
        len(estimates),
        "estimates",
        flush=True,
    )
    pack = defaultdict(bytearray)

    def quantize(row):
        x, z, angle, w, l = row
        return [round(x * 8), round(z * 8), round(angle * 32767 / math.pi), round(w * 10), round(l * 10)]

    for row in estimates:
        cx, cz, a, w, l = quantize(row)
        i, j = cx // 32768, cz // 32768
        pack[i, j].extend(struct.pack("<5h", cx - i * 32768 - 16384, cz - j * 32768 - 16384, a, w, l))
    assert set(pack).issubset(map(tuple, meta["tiles"]))
    meta["farms"].update(overlap=overlap, roofs=len(mapped), extra=len(estimates))
    cursor = 0
    for i, j in meta["tiles"]:
        f = out / "land" / f"{i}_{j}.bin"
        raw = gzip.decompress(f.read_bytes())
        obj = json.loads(raw[HEADER:])
        dirty = False
        for b in obj[0]:
            match = mapped.get(cursor)
            cursor += 1
            if match is not None:
                while len(b) < 13:
                    b.append(None)
                b[12] = quantize(match)
                dirty = True
            elif len(b) > 12:
                del b[12:]
                dirty = True
        if (i, j) in pack:
            while len(obj) < 15:
                obj.append(None if len(obj) in (9, 10, 11, 13, 14) else [])
            obj[14] = base64.b64encode(pack[i, j]).decode("ascii")
            dirty = True
        elif len(obj) > 14:
            del obj[14:]
            dirty = True
        if dirty:
            blob = raw[:HEADER] + json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
            if blob != raw:
                tmp = f.with_suffix(".part")
                tmp.write_bytes(gzip.compress(blob, compresslevel=7, mtime=0))
                tmp.replace(f)
    assert cursor == len(records)
    (out / "context.json").write_text(
        json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
