"""Read MOLIT/KICT 2026 Road Bridges and Tunnels (31 Dec 2025 inventory).

The source workbook contains administrative addresses, not coordinates.
Use the road name only when it is the name of a bridge. A match also needs
compatible geography, length, and an unambiguous span grouping. Do not use
the height as an absolute datum. It is maximum height above ground/water.
"""

from collections import defaultdict
from io import TextIOWrapper
from itertools import islice
from zipfile import ZipFile
import csv
import json
import re
import numpy as np
from scipy.spatial import cKDTree
import shapely as sh
import xlrd
from route import cache, project, origin

URL = "https://bti.kict.re.kr/bti/common/downloadFileNm.do?filePath=%2FH%2F&fileName=H20260818161430444.xls&fileOrgName=2026_%EB%8F%84%EB%A1%9C_%EA%B5%90%EB%9F%89_%EB%B0%8F_%ED%84%B0%EB%84%90%ED%98%84%ED%99%A9%EC%A1%B0%EC%84%9C.xls"
AREAS = set("경기 인천 서울 강원 충북 경북 대구 경남 부산".split())

# At the northern fork of Paldang the through lanes become ramps but the
# two named deck axes continue to their respective abutments.
PALDANG_LINKS = {636568223, 636568227}


def clean(x):
    return re.sub(r"\s+", "", x or "")


def name(t):
    if t["id"] == 383333375 and t.get("bridge:name") == "목행교":
        return "구목행대교"
    return clean(t.get("bridge:name:ko") or t.get("bridge:name") or t.get("name:ko") or t.get("name"))


def base(key):
    return re.sub(r"\([^()]*\)", "", key)


def inventory():
    book = xlrd.open_workbook(str(cache / "bti2026.xls"), on_demand=True)
    tab = book.sheet_by_name("2025_교량")
    assert tab.row_values(0)[7:14] == [
        "총길이",
        "총폭",
        "유효폭",
        "높이",
        "경간수",
        "최대경간장",
        "상부구조",
    ]
    result = defaultdict(list)
    for i in range(1, tab.nrows):
        row = tab.row_values(i)
        if not all(isinstance(d, (int, float)) for d in row[7:12]):
            continue
        if not row[11] or row[7] < 17 or row[8] < 3:
            continue
        if not row[3].startswith(tuple(AREAS | {"충청북", "경상북", "경상남"})):
            continue
        result[base(clean(row[2]))].append(row)
    return result


def nearby(tagged):
    # A compact set of administrative districts within reach of each way.
    # Do not write business names, addresses or coordinates to this cache.
    file = cache / "bridge-areas-kr9.json"
    if file.exists():
        saved = json.loads(file.read_text(encoding="utf-8"))
        if list(map(int, saved)) == [t["id"] for _, t in tagged]:
            return {int(k): v for k, v in saved.items()}
    coords = []
    slices = {}
    for line, t in tagged:
        start = len(coords)
        coords.extend(sh.LineString(np.asarray(line).reshape(-1, 2)).segmentize(140).coords)
        slices[t["id"]] = slice(start, len(coords))
    points = np.array(coords)
    tree = cKDTree(points)
    samples = defaultdict(list)
    with ZipFile(cache / "places.zip", metadata_encoding="cp949") as z:
        for item in z.namelist():
            if not item.endswith(".csv") or item.split("_")[-2] not in AREAS:
                continue
            with TextIOWrapper(z.open(item), "utf-8-sig") as f:
                reader = csv.reader(f)
                header = next(reader)
                assert header[12] == "시도명" and header[37:39] == ["경도", "위도"]
                while rows := list(islice(reader, 15000)):
                    rows = [r for r in rows if r[37] and r[38]]
                    if not rows:
                        continue
                    x, y = project.transform(
                        np.array([r[37] for r in rows], float), np.array([r[38] for r in rows], float)
                    )
                    xy = np.column_stack([x - origin[0], origin[1] - y])
                    d, _ = tree.query(xy, distance_upper_bound=2200)
                    for j in np.flatnonzero(np.isfinite(d)):
                        r = rows[j]
                        samples["|".join(clean(r[k]) for k in (12, 14, 18))].append(xy[j])
    found = {k: {} for k in slices}
    data = defaultdict(list)
    for key, xy in samples.items():
        group = cKDTree(xy)
        d, _ = group.query(points, distance_upper_bound=2200)
        for i in np.flatnonzero(np.isfinite(d)):
            data[i].append((key, float(d[i])))
    for wid, sl in slices.items():
        district = found[wid]
        for i in range(sl.start, sl.stop):
            for key, d in data[i]:
                district[key] = min(district.get(key, 9999), round(d))
    file.write_text(json.dumps(found, ensure_ascii=False), encoding="utf-8")
    return found


def load():
    tags = json.loads((cache / "bridge-tags.json").read_text(encoding="utf8"))
    roads = [
        (line, t)
        for line, t in tags
        if "highway" in t
        and "railway" not in t
        and name(t)
        and ("교" in name(t) or "다리" in name(t))
        and (not t["highway"].endswith("_link") or t["id"] in PALDANG_LINKS)
    ]
    return roads, nearby(roads), inventory()


def valid_address(row, areas):
    for s, d in areas.items():
        a, b, c = s.split("|")
        if a != clean(row[3]):
            continue
        place = clean(row[4])
        if b != place and not (place.endswith("시") and b.startswith(place)):
            continue
        # Allow for a river running on the boundary of two districts.
        if clean(row[5]) == c and d <= 2100 or d <= 880 or not row[5] and d <= 1520:
            return True
    return False


def grouping(data):
    # Split only at true OSM junctions. Join fragments of a crossing only
    # when there is one compatible successor and predecessor.
    ways = defaultdict(list)
    for line, t in data:
        if t["highway"] in ("cycleway", "pedestrian", "path", "footway", "steps", "corridor", "track"):
            continue
        direct = t.get("oneway") in ("yes", "1", "true", "-1")
        kind = "primary" if t["id"] in PALDANG_LINKS else t["highway"]
        ways[(base(name(t)), direct, kind, t.get("layer", ""))].append((line, t))
    for (key, direct, _, _), rows in ways.items():
        starts, ends = defaultdict(list), defaultdict(list)
        for i, (line, _) in enumerate(rows):
            starts[tuple(line[:2])].append(i)
            ends[tuple(line[-2:])].append(i)
        later = {}
        for pt, a in ends.items():
            b = starts.get(pt)
            if b and len(a) == len(b) == 1 and a != b:
                x, y = rows[a[0]][0], rows[b[0]][0]
                u = np.subtract(x[-2:], x[-4:-2])
                v = np.subtract(y[2:4], y[:2])
                if u @ v > 0.82 * np.linalg.norm(u) * np.linalg.norm(v):
                    later[a[0]] = b[0]
        remaining = set(range(len(rows)))
        head = remaining - set(later.values())
        while remaining:
            i = min(remaining & head or remaining)
            parts = []
            path = []
            while i in remaining:
                remaining.remove(i)
                line, t = rows[i]
                pts = np.array(line).reshape(-1, 2)
                parts.append((t, sh.LineString(pts).length))
                path.extend(pts[1:] if path else pts)
                i = later.get(i, -1)
            yield key, direct, parts, sh.LineString(path)


def parallel(a, b):
    if abs(a.length - b.length) > 0.32 * a.length:
        return False
    p = sh.get_coordinates(a)
    q = sh.get_coordinates(b)
    u = p[-1] - p[0]
    v = q[-1] - q[0]
    if u @ v > -0.9 * np.linalg.norm(u) * np.linalg.norm(v):
        return False
    return all(b.distance(a.interpolate(step, normalized=True)) < 34 for step in (0.26, 0.50, 0.74))


def matches(data, areas, table):
    result = {}
    summary = []
    groups = list(grouping(data))
    pairs = defaultdict(list)
    for i, (key, oneway, parts, shape) in enumerate(groups):
        if oneway:
            pairs[key].append((i, shape))
    for i, (key, oneway, parts, shape) in enumerate(groups):
        ids = [t["id"] for t, _ in parts]
        length = shape.length
        candidates = []
        for row in table.get(key, []):
            if abs(length - row[7]) > max(5.5, row[7] * 0.145):
                continue
            if not any(valid_address(row, areas[wid]) for wid in ids):
                continue
            candidates.append(row)
        if not candidates:
            continue
        original = name(parts[0][0])
        exact = [r for r in candidates if clean(r[2]) == original]
        if len(exact) == 1 and original != key:
            candidates = exact
        # A single published total is split across a closely aligned
        # pair of carriageways only when both are mapped as one-way.
        adjacent = oneway and any(i != j and parallel(shape, other) for j, other in pairs[key])
        if len(candidates) > 1:
            # Two direction records can only be used interchangeably if
            # every dimension and the structural type agree.
            if not adjacent or len({tuple(r[7:14]) for r in candidates}) != 1:
                continue
        row = candidates[0]
        split = adjacent and len(candidates) == 1 and clean(row[2]) == key
        width = row[8] / (2 if split else 1)
        lanes = max(int(t["lanes"]) if t.get("lanes", "").isdigit() else 0 for t, _ in parts)
        if width < max(3.4, lanes * 2.35) or width > 36:
            continue
        if adjacent and not split and width > max(18, 4 * lanes + 4):
            continue
        if not adjacent and oneway and width > max(17, 4 * lanes + 4):
            continue
        n = round(row[11])
        if not (1 <= n <= 250 and 3 <= length / n <= 230):
            continue
        if not 0 <= row[10] < 86:
            continue
        typ = clean(row[13])
        record = [clean(r[21]) for r in candidates]
        pos = 0
        for t, piece in parts:
            result[t["id"]] = dict(
                title=key if len(record) > 1 else row[2],
                area=row[3] + " " + row[4],
                rawWidth=row[8],
                width=round(width, 2),
                carriage=row[9] if 0 < row[9] <= row[8] else None,
                year=int(str(row[20])[:4])
                if str(row[20])[:4].isdigit() and 1900 <= int(str(row[20])[:4]) <= 2025
                else None,
                height=row[10],
                length=row[7],
                spanCount=n,
                spanMax=row[12],
                total=round(length, 2),
                offset=round(pos, 2),
                type=typ,
                records=record,
                split=split,
            )
            pos += piece
        summary.append((key, ids, row[2], row[4], round(length), row[7], width, row[10], n, typ, split))
    # Keep only one unambiguous alignment or a pair of carriageways per
    # facility record. Three or more possible alignments are left unmapped.
    assigned = defaultdict(list)
    for wid, record in result.items():
        assigned[tuple(record["records"])].append(wid)
    for refs, ways in assigned.items():
        entries = [result[wid] for wid in ways]
        separate = sum(entry["offset"] == 0 for entry in entries)
        if (separate != 2 if len(refs) > 1 or entries[0]["split"] else separate != 1) or len(
            {e["split"] for e in entries}
        ) > 1:
            for wid in ways:
                del result[wid]
    return result, [row for row in summary if row[1][0] in result]


def byeoram(table):
    # A single centreline spans the two adjacent decks on Singi-ro.
    # Retain both inventory identifiers. Model the outside edges by the
    # sum of their widths, and the span layout of the longer/newer deck.
    old, new = sorted(table["별암교"], key=lambda row: row[7])
    assert [str(r[21]) for r in (old, new)] == ["128665", "716742"]
    assert all(r[4] == "문경시" and r[10:12] == [8.0, 6.0] and r[13] == "PSCI거더교" for r in (old, new))
    return old, new


def process():
    data, areas, source = load()
    result, details = matches(data, areas, source)
    wid = 488624515
    old, new = byeoram(source)
    [(line, t)] = [(line, t) for line, t in data if t["id"] == wid]
    length = sh.LineString(np.array(line).reshape(-1, 2)).length
    assert (
        name(t) == "별암교"
        and abs(length - new[7]) < 12
        and any(valid_address(row, areas[wid]) for row in (old, new))
    )
    width = round(old[8] + new[8], 2)
    result[wid] = dict(
        title="별암교",
        area=new[3] + " " + new[4],
        rawWidth=width,
        width=width,
        carriage=round(old[9] + new[9], 2),
        year=None,
        height=new[10],
        length=new[7],
        spanCount=int(new[11]),
        spanMax=new[12],
        total=round(length, 2),
        offset=0,
        type=new[13],
        records=[str(r[21]) for r in (old, new)],
        split=False,
    )
    details.append(
        (
            "별암교",
            [wid],
            "별암교(구·신)",
            new[4],
            round(length),
            new[7],
            width,
            new[10],
            int(new[11]),
            new[13],
            False,
        )
    )
    (cache / "measured-bridges.json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    with (cache / "bridge-matches.csv").open("w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows(details)
    facilities = {i for item in result.values() for i in item["records"]}
    print(
        len(details),
        "matched alignments;",
        len(result),
        "OSM ways;",
        len(facilities),
        "facility records;",
        sum(r["height"] > 0 for r in result.values()),
        "segments with reported maximum height",
    )


if __name__ == "__main__":
    process()
