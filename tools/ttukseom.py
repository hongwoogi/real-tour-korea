"""Build the optional Ttukseom passport ride, in its own distance system.

The south-bank route must never award a stamp for passing on the opposite
bank. The continuous OSM way supplies the foreground and background geometry.
Only its final 320 m leading into the booth are playable in this excursion.
"""

import csv
import gzip
import json
import pickle

import numpy as np
import shapely as sh

from city_terrain import read as survey
from route import cache, facilities, xy
from ways import classify

WAY = 596546874
NAME = "뚝섬전망콤플렉스"
DISTANCE = 320


def build(folder):
    with (cache / "kwater-20260914.csv").open(encoding="cp949", newline="") as file:
        uid, course, label, address, _, _, kind = next(row for row in csv.reader(file) if row[0] == "81")
    assert label == "뚝섬 전망문화콤플렉스" and kind == "무인" and course.startswith("한강")
    source = next(rec for rec in facilities() if rec[:2] == ["인증센터", NAME + "인증센터"])
    pos = xy(float(source[2]), float(source[3]))
    bike = next(v for v in json.loads((cache / "booths-2.json").read_text("utf8")) if v[0].startswith("뚝섬"))
    # Geofabrik 2026-12-23, OSM node 5542663097. Independent of MOIS.
    osm = xy(127.0601642, 37.5320792)
    with gzip.open(cache / "network.pkl.gz", "rb") as f:
        nodes, ways = pickle.load(f)
    ids, tags, *_ = ways[WAY]
    assert tags["highway"] == "cycleway" and tags["name"] == "한강북자전거길"
    points = [nodes[i] for i in ids]
    del nodes, ways
    road, _ = classify(WAY, tags)
    road[3] = tags["name"]
    line = sh.LineString(points)
    at = round(line.project(sh.Point(pos)), 2)
    pick = line.interpolate(at)
    assert 3000 < at < 3600 and pick.distance(sh.Point(pos)) < 10
    refs = {"mois": pos, "bike": xy(*bike[1:]), "osm": osm}
    offsets = {k: round(pick.distance(sh.Point(q)), 1) for k, q in refs.items()}
    center = dict(id=int(uid), name=label, address=address, course=course, town="서울",
                  kind=kind, reference="mois", offset=offsets["mois"])
    stop = dict(name=NAME, stamp=4, at=at, pos=pos, north=True, center=center)
    # Use Seoul spot heights close to this riverside lane. Exclude the
    # elevated road and subway decks; smooth the few surviving samples.
    coords, heights, indices, _ = survey(cache / "OA-22241.zip", "N3P_F002")
    local = np.linalg.norm(coords - pos, axis=1) < 1300
    dots = sh.points(coords[local])
    near = (sh.distance(line, dots) < 15) & (heights[local] >= 6) & (heights[local] < 15)
    m = sh.line_locate_point(line, dots[near])
    elev = heights[local][near]
    order = np.argsort(m)
    assert len(m) >= 4 and min(m) < at - DISTANCE and max(m) > at
    h = np.interp(np.arange(0, line.length + 10, 10), m[order], elev[order])
    h = np.convolve(np.pad(h, 3, mode="edge"), [1, 2, 3, 4, 3, 2, 1], "valid") / 16
    samples = [[int(indices[local][near][i]), round(float(m[i]), 2), round(float(elev[i]), 2)] for i in order]
    info = dict(distance=DISTANCE, way=WAY, node=5542663097, offsets=offsets, pickup=[pick.x, pick.y])
    geo = dict(points=points, stations=[stop], step=10, profile=np.rint(h*100).astype(int).tolist(),
               excursion=info, ways=[[0, *road]], spotHeights=samples)
    (folder / "ttukseom.json").write_text(
        json.dumps(geo, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    return stop, info
