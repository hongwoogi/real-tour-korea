"""Crossing ways and reference points along the course.

A node at a crossing may represent an intersection with another road, not
a pedestrian crossing across the cycleway. Preserve both sources. Derive
paint intervals only from tagged ways and the actual connected approaches.
"""

from collections import defaultdict
import gzip
import json
import math
import pickle
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from pyproj import Transformer
import shapely as sh
from shapely.ops import substring

from city_services import fetch
from route import out, cache, origin
from structures import OFFSET


def seoul(axis):
    filename = fetch(
        "OA-23081.xlsx",
        "inf/nio_download.do?&useCache=false",
        {"infId": "OA-23081", "seq": 1, "seqNo": "", "infSeq": 1},
        "OA-23081/F/1/datasetView.do",
    )
    with ZipFile(filename) as book:
        strings = ["".join(q.itertext()) for q in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        rows = []
        for row in ET.fromstring(book.read("xl/worksheets/sheet1.xml")).find("{*}sheetData")[1:]:
            cells = {
                c.get("r")[0]: strings[int(c[0].text)] if c.get("t") == "s" else c[0].text if len(c) else ""
                for c in row
            }
            if cells.get("H") and cells.get("I"):
                rows.append([cells.get(k, "") for k in "CDEFGHI"])
    x, y = Transformer.from_crs(5186, 5179, always_xy=True).transform(
        *np.array([r[-2:] for r in rows], float).T
    )
    pts = sh.points(x - origin[0], origin[1] - y)
    city = substring(axis, 23000, 66000)
    d = sh.distance(pts, city)
    keep = np.flatnonzero(d <= 220)
    m = sh.line_locate_point(city, pts[keep]) + 23000
    pins = defaultdict(list)
    for j, i in enumerate(keep):
        px, pz = pts[i].coords[0]
        ref, junction, kind, signal, name = rows[i][:5]
        pins[math.floor(px / 4096), math.floor(pz / 4096)].append(
            [
                round(px, 2),
                round(pz, 2),
                ref,
                junction,
                kind,
                int(signal == "유"),
                name,
                round(float(m[j]), 2),
                round(float(d[i]), 2),
            ]
        )
    return pins, len(rows)


def sections(ways):
    roads = json.loads((out / "roads.json").read_bytes())
    groups = []
    for a, b in zip(roads, roads[1:]):
        if a[1] <= 0:
            continue
        tags = ways[a[1]][1]
        control = tags.get("crossing")
        if not control or tags["highway"] not in ("cycleway", "footway"):
            continue
        if control not in ("traffic_signals", "marked", "uncontrolled"):
            raise ValueError(control)
        mode = "cycle" if tags["highway"] == "cycleway" else "foot"
        if (
            groups
            and groups[-1]["end"] == a[0]
            and (groups[-1]["mode"], groups[-1]["control"]) == (mode, control)
        ):
            groups[-1]["end"] = b[0]
            groups[-1]["ways"].append(a[1])
        else:
            groups.append(dict(start=a[0], end=b[0], mode=mode, control=control, ways=[a[1]]))
    return groups


def intervals(section, arms, axis):
    # A single way may include two carriageways and a wide central island.
    # Intersect the crossing axis with each connected road width, retaining
    # the refuge. Complex bends are handled by intersecting the polylines.
    a, b = section["start"], section["end"]
    path = substring(axis, a, b)
    spans = []
    for at, _, kind, dm, coords, *_ in arms:
        if not a - 0.02 <= at <= b + 0.02 or kind not in (0, 3, 5):
            continue
        line = sh.LineString(np.array(coords, dtype=float).reshape(-1, 2) * 0.1)
        cut = sh.intersection(line.buffer(dm * 0.05 + 0.38), path)
        for piece in sh.get_parts(cut):
            if not piece.length:
                continue
            left, right = sorted([a + path.project(sh.Point(piece.coords[k])) for k in (0, -1)])
            if left - 0.3 <= at <= right + 0.3:
                spans.append((left, right))
    if not spans:
        return [[a, b]]
    result = []
    for left, right in sorted(spans):
        if result and left <= result[-1][1] + 2.4:
            result[-1][1] = max(right, result[-1][1])
        else:
            result.append([left, right])
    return [[round(l if l - a > 1.75 else a, 3), round(r if b - r > 1.75 else b, 3)] for l, r in result]


def build():
    meta = json.loads((out / "context.json").read_bytes())
    axis = sh.LineString(json.loads((out / "route.json").read_bytes())["points"])
    pins, total = seoul(axis)
    with gzip.open(cache / "network.pkl.gz", "rb") as f:
        _, ways = pickle.load(f)
    groups = sections(ways)
    arms = []
    nodes = []
    changed = 0
    for i, j in meta["tiles"]:
        path = out / "land" / f"{i}_{j}.bin"
        raw = gzip.decompress(path.read_bytes())
        fields = json.loads(raw[OFFSET:])
        arms.extend(fields[5])
        nodes.extend(fields[6])
        extra = pins.get((i, j), [])
        if not extra or len(fields) > 12 and fields[12] == extra:
            continue
        while len(fields) < 13:
            fields.append(None)
        fields[12] = extra
        packet = raw[:OFFSET] + json.dumps(fields, separators=(",", ":"), ensure_ascii=False).encode()
        part = path.with_suffix(".bin.tmp")
        part.write_bytes(gzip.compress(packet, compresslevel=7, mtime=0))
        part.replace(path)
        changed += 1
    entries = [p for points in pins.values() for p in points]
    for group in groups:
        group["paint"] = intervals(group, arms, axis)
        a, b = group["start"], group["end"]
        group["city"] = [
            p[2]
            for p in entries
            if a <= p[7] <= b and p[8] < 4 and p[5] == int(group["control"] == "traffic_signals")
        ]
    # Pedestrians may cross the bike path. Require a point from the
    # city and two connected, opposing footways at the same OSM node.
    across = []
    for p in entries:
        if p[8] >= 3 or any(p[2] in g["city"] for g in groups):
            continue
        legs = defaultdict(list)
        for at, wid, kind, _, coords, *rest in arms:
            if abs(at - p[7]) > 1.8 or kind != 2:
                continue
            delta = (np.array(coords[2:4]) - coords[:2]).astype(float)
            legs[at].append((wid, delta / np.linalg.norm(delta)))
        for at, pair in legs.items():
            if len(pair) == 2 and pair[0][1] @ pair[1][1] < -0.85:
                across.append(dict(at=at, city=p[2], ways=[q[0] for q in pair]))
    matches = sum(any(g["start"] - 0.1 <= at <= g["end"] + 0.1 for g in groups) for at, _ in nodes)
    meta["crosswalks"] = dict(along=groups, across=across)
    meta["counts"].update(
        crossingWays=sum(len(g["ways"]) for g in groups),
        crossingGroups=len(groups),
        signalGroups=sum(g["control"] == "traffic_signals" for g in groups),
        crossingOverlap=matches,
        cityCrossings=total,
        nearCrossings=len(entries),
        adjacentCrossings=sum(p[8] <= 10 for p in entries),
        confirmedCrossings=len(across) + sum(len(g["city"]) for g in groups),
    )
    (out / "context.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf8")
    print(
        "Crossing groups",
        len(groups),
        "coincident nodes",
        matches,
        "city points",
        len(entries),
        "tiles updated",
        changed,
    )


if __name__ == "__main__":
    build()
