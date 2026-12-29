"""Vertical alignment for the OSM surface railway layer.

The ground DEM can include platform roofs, trees and narrow drainage cuts.
Fit a shared, gently varying line through that surface, tying parallel tracks
at the same level and joining existing bridge approaches at both ends.
Elevations are an estimate for the scenery around the bicycle route.
"""

import gzip
import json
import math
import sys
from pathlib import Path

import numpy as np
import osmium
import shapely as sh
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

from bridges import Survey
from route import cache, origin, project, out
from streets import load
from structures import OFFSET

INTERVAL = 18


def tags_for(rails, pbf):
    archive = cache / "surface-rails.json"
    if pbf is None:
        return {tuple(k): v for k, v in json.loads(archive.read_bytes())}
    ways = (
        osmium.FileProcessor(pbf)
        .with_locations()
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(osmium.filter.KeyFilter("railway"))
    )
    meta = {}
    starts = {k[:2] for k in rails}
    for w in ways:
        t = w.tags
        if t.get("railway") not in ("rail", "light_rail") or len(w.nodes) < 2:
            continue
        n = w.nodes[0]
        if not n.location.valid():
            continue
        x, y = project.transform(n.lon, n.lat)
        if (round(x - origin[0]), round(origin[1] - y)) not in starts:
            continue
        pts = np.array([(n.lon, n.lat) for n in w.nodes if n.location.valid()])
        if len(pts) < 2:
            continue
        a, b = project.transform(*pts.T)
        g = sh.LineString(np.column_stack((a - origin[0], origin[1] - b))).simplify(0.91)
        k = tuple(np.rint(sh.get_coordinates(g)).astype(int).ravel().tolist())
        if k not in rails:
            continue
        assert k not in meta
        meta[k] = [
            w.id,
            t.get("name:ko") or t.get("name", ""),
            int(t.get("electrified") == "contact_line"),
            int(not t.get("service")),
            int(t.get("layer", "0")),
            int(t.get("gauge", "0")),
        ]
    if set(meta) != set(rails):
        raise ValueError("Surface tracks differ from the road extract")
    archive.write_text(json.dumps(list(meta.items()), ensure_ascii=False), encoding="utf-8")
    return meta


def fit(survey, rails, tags):
    nodes = {}
    groups = {}
    anchors = {}
    for line, r in rails.items():
        xy = list(zip(line[::2], line[1::2]))
        ids = [nodes.setdefault(xy[0], len(nodes))]
        for a, b in zip(xy, xy[1:]):
            n = max(1, math.ceil(math.dist(a, b) / INTERVAL - 1e-9))
            for i in range(1, n + 1):
                p = tuple(u + (v - u) * i / n for u, v in zip(a, b))
                ids.append(nodes.setdefault(p, len(nodes)))
        groups[line] = np.array(ids)
        if len(r) >= 4:
            for j, h in [(ids[0], r[2]), (ids[-1], r[3])]:
                if h is not None:
                    assert anchors.setdefault(j, h) == h
    p = np.array(list(nodes))
    count = len(p)
    bed, water, bank = survey.heights(p)
    route = np.fromfile(cache / "rendered.f64", dtype="<f8").reshape(-1, 7)
    d, k = cKDTree(route[:, 1:3]).query(p)
    on_land = route[k, 5] != 1
    ease = lambda a: a * a * (3 - 2 * a)
    g = np.maximum(bed, water + 1.17 * (1 - ease(np.clip((bank - 22) / 24, 0, 1))))
    w = (1 - ease(np.clip((d - 9) / 28, 0, 1))) * on_land
    target = g + 0.22 + w * (route[k, 3] - 0.16 - g)
    # Group coincident nodes, keep nearby but independent relief on viaducts.
    tangent = np.zeros_like(p, dtype=float)
    layer = np.zeros(count)
    edges = {}
    for line, ids in groups.items():
        t = np.gradient(p[ids], axis=0)
        tangent[ids] = t / np.maximum(0.01, np.linalg.norm(t, axis=1))[:, None]
        layer[ids] = tags[line][4]
        for a, b in zip(ids, ids[1:]):
            if a != b:
                edges[min(a, b), max(a, b)] = math.dist(p[a], p[b])
    # The two Gyeongbu tracks pass below cliffs along the Nakdong.
    # The 30 m surface cells often include the hillside, especially on the
    # uphill track. Use a robust terrace estimate from the riverbank side.
    river = np.zeros(count, dtype=bool)
    for line, ids in groups.items():
        if tags[line][1] == "경부선" and p[ids, 1].mean() > 236000:
            river[ids] = True
    across = np.column_stack([-tangent[:, 1], tangent[:, 0]])
    flank = []
    for dx in (-32, -18, 0, 18, 32):
        cross_bed, cross_water, _ = survey.heights(p + dx * across)
        flank.append(np.maximum(cross_bed, cross_water + 3))
    bench = np.min(flank, axis=0)
    limit = np.minimum(bench + 2.8, water + 8.3)
    target[river] = np.minimum(target[river], limit[river])
    u, v = np.array(list(edges)).T
    length = np.array(list(edges.values()))

    def difference(a, b):
        i = np.arange(len(a))
        return coo_matrix(
            (np.r_[np.ones(len(a)), -np.ones(len(a))], (np.r_[i, i], np.r_[a, b])), shape=(len(a), count)
        ).tocsr()

    a, b = cKDTree(p).query_pairs(12.5, output_type="ndarray").T
    delta = p[b] - p[a]
    lateral = np.abs(delta[:, 0] * tangent[a, 1] - delta[:, 1] * tangent[a, 0])
    paired = (
        (np.abs((tangent[a] * tangent[b]).sum(axis=1)) > 0.973)
        & (lateral > 2.9)
        & (lateral < 6.85)
        & (layer[a] == layer[b])
    )
    pair = difference(a[paired], b[paired])
    axis = difference(u, v)
    smooth = axis.T @ diags((58 / length) ** 2) @ axis
    smooth += 6 * pair.T @ pair
    # Strengthen reliable lowland samples near the cycleway. Anchor the
    # exact decimetres used on the adjoining bridge, never re-round them.
    weight = 1 + 2 * w
    picked = np.array(list(anchors))
    target[picked] = np.array(list(anchors.values())) * 0.1
    weight[picked] = 1e5
    height = spsolve(smooth + diags(weight), target * weight)
    # Limit grades on both sides of each node. Use a larger bound only
    # on connected components where two existing bridge levels require it.
    graph = coo_matrix((np.r_[length, length], (np.r_[u, v], np.r_[v, u])), shape=(count, count)).tocsr()
    _, part = connected_components(graph, directed=False)
    grade = np.full(part.max() + 1, 0.026)
    grade[part[river]] = 0.009
    for key in np.unique(part[picked]):
        group = picked[part[picked] == key]
        if len(group) < 2:
            continue
        ds = dijkstra(graph, indices=group)[:, group]
        delta = np.abs(target[group, None] - target[group])
        grade[key] = max(grade[key], (delta / np.maximum(0.01, ds)).max())
    cost = length * grade[part[u]]

    def envelope(y, idx):
        top = np.max(np.abs(y)) + 10
        graph = coo_matrix(
            (np.r_[cost, cost, y[idx] + top], (np.r_[u, v, np.full(len(idx), count)], np.r_[v, u, idx])),
            shape=(count + 1, count + 1),
        ).tocsr()
        return dijkstra(graph, indices=count)[:-1] - top

    all_ids = np.arange(count)
    profile = 0.5 * (envelope(height, all_ids) - envelope(-height, all_ids))
    profile = np.clip(profile, -envelope(-target, picked), envelope(target, picked))
    assert np.max(abs(profile[picked] - target[picked])) < 1e-6
    assert np.max(abs(profile[u] - profile[v]) - cost) < 1e-6
    assert grade.max() < 0.06
    print(
        "Track grade maximum",
        round(grade.max(), 5),
        "mismatch to DEM (m)",
        np.quantile(abs(profile - g), [0.25, 0.5, 0.9, 0.99, 1]).round(2),
        "near trail",
        np.quantile(abs(profile - target)[d < 80], [0.25, 0.5, 0.9, 0.99, 1]).round(2),
        flush=True,
    )
    cm = np.rint(profile * 100).astype(int)
    return {line: cm[j].tolist() for line, j in groups.items()}, len(anchors), int(paired.sum())


def build(pbf=None):
    survey = Survey()
    rails = {}
    for f in survey.paths:
        _, vec = load(f)
        for r in vec[2]:
            if r[1] < 0:
                rails[tuple(r[0])] = r
    tags = tags_for(rails, pbf)
    levels, attached, pairs = fit(survey, rails, tags)
    for f in survey.paths:
        raw, vec = load(f)
        changed = False
        for row in vec[2]:
            if row[1] >= 0:
                continue
            key = tuple(row[0])
            info = [*tags[key], levels[key]]
            update = row[:4] + [None] * (7 - min(len(row), 4)) + [info]
            if row != update:
                row[:] = update
                changed = True
        if changed:
            temp = f.with_suffix(".bin.tmp")
            blob = raw[:OFFSET] + json.dumps(vec, separators=(",", ":"), ensure_ascii=False).encode()
            temp.write_bytes(gzip.compress(blob, 7, mtime=0))
            temp.replace(f)
    summary = dict(
        surfaceRails=len(tags),
        railWires=sum(v[2] for v in tags.values()),
        railGauge=sum(bool(v[5]) for v in tags.values()),
        railLevels=sum(map(len, levels.values())),
        railLinks=attached,
        railPairs=pairs,
    )
    print(summary)
    survey.context["counts"].update(summary)
    (out / "context.json").write_text(json.dumps(survey.context, separators=(",", ":")), encoding="utf8")


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else None)
