"""Keep open Seoul park entrance coordinates for the verification map.
Draw an illustrative nameplate only near a mapped pedestrian connection.
Run after connections.py and trails.py. No third-party map tiles or photos are collected.
"""

from collections import defaultdict
import csv
import gzip
import json
import pickle
from math import dist, floor
import numpy as np
import requests
import shapely as sh
from amenities import data_start
from route import cache, xy, out

SOURCE = "https://data.seoul.go.kr/dataList/OA-23135/S/1/datasetView.do"


def read_entries():
    source = cache / "OA-23135.csv"
    if not source.exists():
        r = requests.post(
            "https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false",
            data={"infId": "OA-23135", "seq": 1, "seqNo": "", "infSeq": 3},
            headers={"Referer": SOURCE},
            timeout=40,
        )
        r.raise_for_status()
        if "좌표X" not in r.content[:600].decode("utf-8-sig", "ignore"):
            raise ValueError("Missing Seoul facility coordinates")
        source.write_bytes(r.content)
    with source.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


# Approximate park extents along this south-bank course, in metres. Reversed
# axes in the CSV headings and one record outside Seoul require a spatial check.
limits = {
    "강서": (21000, 27800),
    "양화": (27200, 33300),
    "여의도": (33200, 38400),
    "반포": (39300, 43800),
    "잠원": (42500, 49800),
    "잠실": (49000, 55100),
    "광나루": (54800, 64000),
}


def underground(path, targets, ends):
    # Only retain a portal facing the bicycle path, with a known above-
    # ground connection. The park pin can be several metres from the
    # actual tunnel node. Keep both sources for the audit map.
    with gzip.open(cache / "network.pkl.gz", "rb") as f:
        nodes, ways = pickle.load(f)
    centres = [q for group in targets.values() for q in group if "차도" not in q[4]]
    matches = {}
    for wid, (ids, tags, *_) in ways.items():
        if tags.get("tunnel") not in ("yes", "passage", "building_passage"):
            continue
        if tags["highway"] not in ("cycleway", "footway", "path", "pedestrian"):
            continue
        if tags.get("access") == "private" or tags.get("location") == "underground" or len(ids) < 2:
            continue
        for first, second in ((0, 1), (-1, -2)):
            a = nodes[ids[first]]
            key = tuple(round(n * 10) for n in a)
            if key not in ends:
                continue
            d, q = min(((dist(a, item[1:3]), item) for item in centres), key=lambda pair: pair[0])
            if d > 21:
                continue
            b = nodes[ids[second]]
            gap = path.distance(sh.Point(a))
            if not 8 < gap < 110 or path.distance(sh.Point(b)) < gap + 1:
                continue
            length = dist(a, b)
            if length < 2:
                continue
            try:
                width = float(tags.get("width", ""))
            except ValueError:
                width = 0.0
            if width < 1.1 or width > 10:
                width = 0.0
            bearing = [round((y - x) / length, 5) for x, y in zip(a, b)]
            row = [wid, *a, *bearing, width, round(d, 2), min(ends[key])]
            if q[5] not in matches or matches[q[5]][6] > d:
                matches[q[5]] = row
    return matches


def build():
    context = json.loads((out / "context.json").read_text(encoding="utf8"))
    path = sh.LineString(json.loads((out / "route.json").read_text(encoding="utf8"))["points"])
    targets = defaultdict(list)
    sources = read_entries()
    for row in sources:
        bounds = limits.get(row["공원명"].removesuffix("한강공원"))
        if not bounds or row["현상태"] != "운영중" or row["공개유무"] != "Y" or not row["좌표X"]:
            continue
        x, z = xy(float(row["좌표Y"]), float(row["좌표X"]))
        p = sh.Point(x, z)
        if path.distance(p) > 170:
            continue
        m = path.project(p)
        if not bounds[0] <= m <= bounds[1]:
            continue
        targets[(floor(x / 4096), floor(z / 4096))].append(
            ["access", x, z, "seoul", row["시설명"], int(row["일련번호"]), 0]
        )

    def tile(i, j):
        return out / "land" / f"{i}_{j}.bin"

    guides = []
    arms = []
    ends = defaultdict(set)
    keys = set(targets)
    for i, j in context["tiles"]:
        if not any(abs(u - i) <= 1 and abs(v - j) <= 1 for u, v in targets):
            continue
        vector = json.loads(gzip.decompress(tile(i, j).read_bytes())[data_start:])
        if any(v[3:4] == ["seoul"] for v in vector[3]):
            keys.add((i, j))
        guides.extend(p[1:3] for p in vector[3] if p[0] == "guidepost")
        for trail in vector[8] if len(vector) > 8 else []:
            way, *_ = trail
            line = trail[5]
            ends[tuple(line[:2])].add(way)
            ends[tuple(line[-2:])].add(way)
        for arm in vector[5]:
            if arm[2] not in (1, 2, 4) or "폐쇄" in arm[5]:
                continue
            arms.append(sh.LineString(np.array(arm[4]).reshape(-1, 2) * 0.1))
    index = sh.STRtree(arms)
    portals = underground(path, targets, ends)
    added = []
    for key in sorted(keys):
        f = tile(*key)
        raw = gzip.decompress(f.read_bytes())
        vector = json.loads(raw[data_start:])
        keep = [v for v in vector[3] if v[3:4] != ["seoul"]]
        for el in targets[key]:
            p = sh.Point(el[1:3])
            if (
                "차도)" not in el[4]
                and path.distance(p) < 80
                and arms
                and p.distance(arms[index.nearest(p)]) < 19
            ):
                if all(dist(el[1:3], q) > 22 for q in guides + added):
                    el[6] = 1
                    added.append(el[1:3])
            if el[5] in portals:
                el.append(portals[el[5]])
            keep.append(el)
        if vector[3] == keep:
            continue
        vector[3] = keep
        packet = raw[:data_start] + json.dumps(vector, separators=(",", ":"), ensure_ascii=False).encode()
        temp = f.with_suffix(".bin.tmp")
        temp.write_bytes(gzip.compress(packet, 7, mtime=0))
        temp.replace(f)
    n = sum(map(len, targets.values()))
    counts = context["counts"]
    counts["features"] += n - counts.get("seoul", 0)
    counts.update(seoul=n, entrancePlates=len(added), entranceTunnels=len(portals))
    (out / "context.json").write_text(json.dumps(context, separators=(",", ":")), encoding="utf8")
    print(
        "Connected portals",
        len(portals),
        "Seoul park entrances",
        len(sources),
        "within 170 m",
        n,
        "nameplate candidates",
        len(added),
    )


if __name__ == "__main__":
    build()
