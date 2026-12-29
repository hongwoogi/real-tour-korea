"""Fuse mapped footprints. Keep shape attribution independent of the height source."""

import gzip
import pickle
import re
import numpy as np
import shapely as sh
from route import cache


def merge_osm(existing):
    with gzip.open(cache / "overture.pkl.gz", "rb") as f:
        extra = pickle.load(f)
    polygons = sh.buffer([sh.Polygon(q[0].coords) for q in existing], 0)
    index = sh.STRtree(polygons)
    unmatched = []
    # Reject duplicate sites even if the two polygons were digitised slightly
    # differently. A small gap also keeps thin sliver buildings off facades.
    for i in range(0, len(extra), 6000):
        group = extra[i : i + 6000]
        g = np.array([a[0] for a in group])
        keep = np.ones(len(g), dtype=bool)
        a, b = index.query(g, predicate="intersects")
        if len(a):
            overlap = sh.area(sh.intersection(g[a], polygons[b]))
            fraction = overlap / np.maximum(0.01, np.minimum(sh.area(g[a]), sh.area(polygons[b])))
            keep[a[fraction > 0.13]] = False
        for j in np.flatnonzero(keep):
            geom, h, levels, kind, dataset, roof, color, _ = group[j]
            if geom.area < 21 or geom.length < 21:
                continue
            if geom.area / geom.length < 0.75:
                continue
            code = 1 if h > 0 else 2 if levels > 0 else 0
            src = 2 if dataset.startswith("doi:") else 1
            unmatched.append(
                (sh.LineString(geom.exterior), h or levels * 3.07, kind, "", code, roof, color, src)
            )
    print("Buildings: mapped", len(existing), "additional", len(unmatched), flush=True)
    return [(*q, 0) for q in existing] + unmatched


palette = {
    "green": 0x538073,
    "blue": 0x57748C,
    "red": 0x965447,
    "grey": 0x828482,
    "gray": 0x828482,
    "brown": 0x745346,
    "white": 0xD9D9D4,
    "black": 0x373839,
    "silver": 0xB3B5B6,
}


def style(shape, colour):
    kind = (
        1
        if shape in ("gable", "gabled", "skillion", "saltbox")
        else 2
        if shape in ("hip", "hipped", "pyramidal", "half-hipped")
        else 3
        if shape == "flat"
        else 0
    )
    rgb = int(colour[1:], 16) if re.fullmatch("#[0-9a-fA-F]{6}", colour) else palette.get(colour, 0)
    return kind, rgb


def contextualise(vectors, tiles, counts):
    """Estimate only unspecified heights. GHSL gives a local prior shared by many
    buildings. Small residential sites stay low even near a large apartment."""
    from heightmap import local_height
    from scipy.spatial import cKDTree

    rows = [row for key in tiles for row in vectors[key][0]]
    centres = []
    areas = []
    for row in rows:
        outline = np.reshape(row[0], (-1, 2)) * 0.5
        centres.append(outline.mean(axis=0))
        nxt = np.roll(outline, -1, axis=0)
        areas.append(0.5 * abs(np.sum(outline[:, 0] * nxt[:, 1] - outline[:, 1] * nxt[:, 0])))
    xy = np.array(centres)
    site = local_height(*xy.T)
    towers = [i for i, r in enumerate(rows) if r[2] == 1 and r[1] >= 170]
    tree = cKDTree(xy[towers])
    for i, item in enumerate(rows):
        if item[1]:
            continue
        prior = float(site[i])
        if not 2 <= prior <= 200:
            continue
        tag = item[2]
        area = areas[i]
        # Bound the influence of tall neighbours on detached and industrial sites.
        small = area < 120
        height = prior
        if tag == 1:
            d, k = tree.query(xy[i], k=5)
            neighbours = [
                rows[towers[n]][1] / 10
                for di, n in zip(d, k)
                if di < 225 and 0.55 < areas[towers[n]] / max(1, area) < 1.8
            ]
            if len(neighbours) >= 2:
                height = float(np.median(neighbours))
                counts["nearTowers"] += 1
            else:
                height = min(88, max(14, prior * 1.82))
        elif tag == 2:
            height = min(16, max(5, prior * 0.72))
        elif tag == 3:
            height = min(75 if area > 270 else 23, max(6, prior * 1.16))
        else:
            cap = 7 if small else 13 if area < 220 else 25 if area < 450 else 50
            height = min(cap, max(3.2, prior * (0.67 if small else 0.91)))
        floors = max(1, round(height / 3.1))
        item[1] = round((floors * 3.1 + 0.72) * 10)
        item[3] = 3
        counts["localPrior"] += 1
