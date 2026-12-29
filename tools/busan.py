"""Cross-check Busan road-address points before accepting a title.

Names and house numbers are temporary join keys only. The game receives two
numbers describing the match (area agreement and setback), never addresses.
"""

from collections import Counter
import csv
import numpy as np
import shapely as sh
from rebuild import pinned_download
from route import origin, project

NAME = "busan-addr-20260421.csv"
URL = "https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000003632450&fileDetailSn=1"
PAGE = "https://www.data.go.kr/data/15028854/fileData.do"


def source():
    return pinned_download(NAME, URL, PAGE)


def points(db, path):
    # The itinerary follows the Nakdong valley through these four districts.
    items = []
    with path.open(encoding="cp949", newline="") as f:
        rd = csv.reader(f)
        keys = next(rd)
        assert keys[4:8] == ["도로명", "지하구분", "본번", "부번"] and keys[11:] == ["위도", "경도"]
        for r in rd:
            if r[2] not in ("북구", "강서구", "사상구", "사하구") or r[5] or not r[11] or not r[12]:
                continue
            num = r[6] + ("-" + r[7] if r[7] and r[7] != "0" else "")
            items.append(((r[4], num, r[1], r[2], r[3]), float(r[12]), float(r[11])))
    names = Counter(k for k, x, y in items)
    x, y = project.transform(np.asarray([p[1] for p in items]), np.asarray([p[2] for p in items]))
    pts = sh.points(x - origin[0], origin[1] - y)
    a, b = db.index.query(pts, predicate="intersects")
    singles = np.bincount(a, minlength=len(items))
    buildings = np.bincount(b, minlength=len(db.rows))
    results = {}
    for k, i in zip(a, b):
        if singles[k] != 1 or buildings[i] != 1:
            continue
        name = items[k][0]
        if names[name] != 1 or not all(name):
            continue
        polygon = db.geometry[i]
        row = db.rows[i]
        if len(row) > 8 and row[8]:
            for hole in row[8]:
                polygon = polygon.difference(sh.Polygon(np.asarray(hole).reshape(-1, 2) * 0.5).buffer(0))
        if not polygon.contains(pts[k]):
            continue
        results[int(i)] = [*name, round(100 * polygon.boundary.distance(pts[k])), round(polygon.area, 3)]
    return results


def compare(sites, byname, records):
    found = {}
    for i, (road, no, city, gu, dong, inside, area) in sites.items():
        # Match both the road name and the legal dong (not the administrative
        # neighbourhood). Do not resolve a multi-building address by area.
        choices = []
        for j in byname[road, no]:
            r = records[j]
            if r[6].split()[:3] != [city, gu, dong]:
                continue
            if r[7].split(" (")[0].split()[:4] != [city, gu, road, no]:
                continue
            choices.append(j)
        if len(choices) != 1:
            continue
        j = choices[0]
        base = float(records[j][11] or 0)
        if not base or not area:
            continue
        agreement = min(area, base) / max(area, base)
        found[i] = (j, agreement, inside)
    return found
