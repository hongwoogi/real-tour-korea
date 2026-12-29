"""Build local travel data from the 2024-02-29 MOIS cycling DB and Mapzen terrain."""

import os
import csv
import json
import math
import zipfile
from xml.etree import ElementTree
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from io import BytesIO

import numpy as np
import requests
from PIL import Image
from pyproj import Transformer
import shapely as sh

cache = Path(".cache")
cache.mkdir(exist_ok=True)
out = Path(os.environ.get("TOUR_DATA", "public"))
out.mkdir(exist_ok=True, parents=True)
project = Transformer.from_crs(4326, 5179, always_xy=True)
origin = project.transform(126.603468, 37.55737548)


def xy(lon, lat):
    x, y = project.transform(lon, lat)
    return [round(x - origin[0], 2), round(origin[1] - y, 2)]


def jeongseojin():
    """Follow the surveyed bike path here instead of the parallel road centreline."""
    path = cache / "ara.osm"
    if not path.exists():
        r = requests.get(
            "https://api.openstreetmap.org/api/0.6/map?bbox=126.596,37.550,126.617,37.564", timeout=35
        )
        r.raise_for_status()
        path.write_bytes(r.content)
    doc = ElementTree.parse(path)
    nodes = {n.get("id"): xy(float(n.get("lon")), float(n.get("lat"))) for n in doc.findall("node")}
    paths = {w.get("id"): [nodes[n.get("ref")] for n in w.findall("nd")] for w in doc.findall("way")}
    center = doc.find("node/tag[@k='checkpoint'][@v='cycling']/..")
    points = sum([paths[way] for way in ["931455676", "931455677", "931455678"]], [])
    # Include the approach to the booth on the paved square.
    points.insert(0, [24.6, 28.85])
    return points, nodes[center.get("id")]


def csv_data(i):
    name = cache / "MOIS.zip"
    if not name.exists():
        r = requests.get(
            "https://www.data.go.kr/cmm/cmm/fileDownload.do",
            params={"atchFileId": "FILE_000000002893673", "fileDetailSn": "1"},
            timeout=45,
        )
        r.raise_for_status()
        name.write_bytes(r.content)
    z = zipfile.ZipFile(name, metadata_encoding="cp949")
    return [v for v in csv.reader(z.read(z.namelist()[i]).decode("cp949").splitlines()) if v][1:]


def facilities():
    return csv_data(1)


def db(refine=False):
    ways = defaultdict(list)
    for _, route, lat, lon in csv_data(0):
        if route in ("1", "2", "3", "4", "5"):
            ways[int(route)].append(xy(float(lon), float(lat)))
    a, b, c, d, e = (ways[i] for i in range(1, 6))
    assert list(map(len, [a, b, c, d, e])) == [118, 877, 1450, 5510, 5545]
    approach, booth = jeongseojin()
    a = approach + a[9:]
    # Select the south bank at Banpo, cross at Paldang, and exclude dam spurs.
    # Short missing stretches between recorded vertices are interpolated.
    parts = [
        a,
        b[627:] + b[:229] + b[608:627] + b[564:588] + b[550:564],
        c[:91] + c[826:] + c[779:820] + c[284:295] + c[203:284] + c[295:719],
        d[::-1],
        e[966:],
    ]
    route = sh.remove_repeated_points(sh.LineString(sum(parts, [])), tolerance=1.0)
    info = {
        name.replace("인증센터", ""): xy(float(lon), float(lat))
        for group, name, lon, lat in facilities()
        if group == "인증센터"
    }
    info["아라서해갑문"] = booth
    order = "아라서해갑문 아라한강갑문 여의도서울마리나 광나루자전거공원 팔당대교 능내역 양평군립미술관 이포보 여주보 강천보 비내섬 충주탄금대 수안보온천 행촌교차로 이화령휴게소 문경불정역 상주상풍교 상주보 낙단보 구미보 칠곡보 강정고령보 달성보 합천창녕보 창녕함안보 양산물문화관 낙동강하구둑".split()
    if refine:
        from connect import connect

        route = connect([dict(name=k, pos=info[k]) for k in order])
    stations = []
    for i, name in enumerate(order):
        p = sh.Point(info[name])
        s = route.project(p)
        if i == len(order) - 1:
            s = route.length
        print(name, round(s), round(p.distance(route)))
        stations.append(dict(name=name, at=round(s, 2), pos=info[name]))
    if refine:
        from checkpoints import apply_pins

        apply_pins(stations, route)
    assert all(a["at"] < b["at"] for a, b in zip(stations, stations[1:]))
    return route, stations


def terrain(route):
    # Sample the center and two distant cross-sections, in metres.
    s = np.arange(0, route.length + 50, 50)
    coords = sh.get_coordinates(route)
    measures = np.r_[0, np.linalg.norm(np.diff(coords, axis=0), axis=1).cumsum()]
    pos = lambda u: np.column_stack([np.interp(u, measures, dim) for dim in coords.T])
    v = pos(s + 80) - pos(s - 80)
    right = np.stack([-v[:, 1], v[:, 0]], axis=1) / np.maximum(np.linalg.norm(v, axis=1)[:, None], 1)
    pts = np.concatenate([pos(s) + offset * right for offset in [0, -500, 500, -1800, 1800]])
    lon, lat = project.transform(pts[:, 0] + origin[0], origin[1] - pts[:, 1], direction="INVERSE")
    tx = (lon + 180) / 360 * 4096
    ty = (1 - np.arcsinh(np.tan(np.deg2rad(lat))) / math.pi) / 2 * 4096
    tiles = set(zip(tx.astype(int), ty.astype(int)))
    print("terrain tiles", len(tiles), flush=True)

    def fetch(pair):
        x, y = pair
        file = cache / f"{x}-{y}.png"
        if not file.exists():
            for attempt in range(3):
                r = requests.get(
                    f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/{x}/{y}.png", timeout=30
                )
                if r.ok:
                    file.write_bytes(r.content)
                    break
            else:
                r.raise_for_status()
        rgb = np.asarray(Image.open(BytesIO(file.read_bytes())), dtype=float)
        return pair, rgb[:, :, 0] * 256 + rgb[:, :, 1] + rgb[:, :, 2] / 256 - 32768

    with ThreadPoolExecutor(6) as pool:
        dem = dict(pool.map(fetch, tiles))
    heights = np.array(
        [dem[int(x), int(y)][int(256 * y) % 256, int(256 * x) % 256] for x, y in zip(tx, ty)]
    ).reshape((5, -1))
    for j, row in enumerate(heights):
        window = np.hanning(11 if j == 0 else 21)
        smooth = np.convolve(np.pad(row, len(window) // 2, mode="edge"), window / window.sum(), "valid")
        heights[j] = np.maximum(0, smooth)
    heights[0, :10] = heights[0, 9]
    # Terrain includes cliff faces and hills above tunnels. Bound the playable
    # road grade, rather than taking the eye camera over their tops.
    center = heights[0]
    for row in (center, center[::-1]):
        for i in range(1, len(row)):
            row[i] = min(row[i], row[i - 1] + 6.1)
    center[:] = np.convolve(np.pad(center, 2, mode="edge"), [0.1, 0.24, 0.32, 0.24, 0.1], "valid")
    return np.round(heights.T, 1).tolist()


if __name__ == "__main__":
    route, stations = db(refine=True)
    data = dict(points=list(route.coords), stations=stations, heights=terrain(route))
    (out / "route.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
