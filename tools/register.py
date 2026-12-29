"""Match the national building register to map polygons conservatively.

Usage after land.py: python tools/register.py KR.osm.pbf
Read public local archives fetched by tools/register.mjs and tools/places.mjs.
Keep addresses, PKs and unjoined public records out of the game.
"""

from collections import defaultdict, Counter
from itertools import islice
import csv
import io
import zipfile
import json
import re
import sys
from pathlib import Path
import numpy as np
import osmium
import shapely as sh
from route import project, origin, cache
from structures import Structures
import busan


# SEMAS includes geocoded street and legal parcel IDs. Accept exactly one
# footprint at a site. A point on a shared wall is ambiguous.
def address_points(db):
    result = defaultdict(set)
    regions = set("경기 인천 서울 충북 경북 대구 경남 부산".split())
    with zipfile.ZipFile(cache / "places.zip", metadata_encoding="cp949") as z:
        for file in z.namelist():
            if not file.endswith(".csv") or file.split("_")[-2] not in regions:
                continue
            with io.TextIOWrapper(z.open(file), "utf-8-sig") as stream:
                reader = csv.reader(stream)
                header = next(reader)
                assert header[19] == "지번코드" and header[37:39] == ["경도", "위도"]
                while group := list(islice(reader, 12000)):
                    group = [r for r in group if r[37] and r[38] and r[25] and r[27]]
                    if not group:
                        continue
                    x, y = project.transform(
                        np.asarray([r[37] for r in group], float), np.asarray([r[38] for r in group], float)
                    )
                    points = sh.points(x - origin[0], origin[1] - y)
                    a, b = db.index.query(points, predicate="intersects")
                    unique = np.bincount(a, minlength=len(group))
                    for j, k in zip(a, b):
                        if unique[j] != 1:
                            continue
                        row = group[j]
                        key = (row[25], str(int(row[27])), str(int(row[28] or 0)), row[19])
                        result[int(k)].add(key)
    return {i: sorted(v) for i, v in result.items()}


def mapped_addresses(db, path):
    # land.py stores the first OSM vertex after half-metre rounding. Match
    # that vertex AND the footprint before using a way's Korean address.
    starts = defaultdict(list)
    for i, r in enumerate(db.rows):
        if r[6] == 0:
            starts[tuple(r[0][:2])].append(i)
    result = {}
    source = osmium.FileProcessor(str(path)).with_locations()
    source.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
    source.with_filter(osmium.filter.KeyFilter("addr:street"))
    factory = osmium.geom.WKBFactory()
    for w in source:
        t = w.tags
        if (
            "building" not in t
            or "addr:housenumber" not in t
            or not w.is_closed()
            or not w.nodes[0].location.valid()
        ):
            continue
        p = w.nodes[0]
        x, y = project.transform(p.lon, p.lat)
        key = (round((x - origin[0]) * 2), round((origin[1] - y) * 2))
        if key not in starts:
            continue
        try:
            geom = sh.from_wkb(bytes.fromhex(factory.create_linestring(w)))
        except (ValueError, RuntimeError):
            continue
        a, b = project.transform(*sh.get_coordinates(geom).T)
        shape = sh.Polygon(np.column_stack([a - origin[0], origin[1] - b])).buffer(0)
        for i in starts[key]:
            part = db.geometry[i]
            if part.intersection(shape).area < 0.8 * max(shape.area, part.area, 1):
                continue
            tags = [
                t.get(k, "")
                for k in [
                    "addr:street",
                    "addr:housenumber",
                    "addr:city",
                    "addr:district",
                    "addr:town",
                    "addr:province",
                    "addr:subdistrict",
                    "name",
                    "addr:unit",
                ]
            ]
            if not re.fullmatch(r"\d+(?:-\d+)?", tags[1]):
                continue
            result[i] = tags
    return result


# Public facilities without a commercial address point. The two entrances
# were checked against MOIS road numbers, K-water's directory and the local
# footprints. Number 92 has two titles. Use only the three-storey A building.
# The manually reviewed address is a join key, never the source of a height.
REVIEWED = [
    (211098, 271079, "263804202091", "1", "0", "낙동강물문화관", ""),
    (211183, 271014, "263804202091", "92", "0", "낙동강하구둑 전망대", "A동"),
]


def select(entries, osm, city):
    roads = {tuple(s.encode() for s in a[:3]) for rows in entries.values() for a in rows}
    roads.update(tuple(s.encode() for s in q[2:5]) for q in REVIEWED)
    parcels = {a[3].encode() for rows in entries.values() for a in rows if len(a[3]) == 19}
    names = {(v[0].encode(), v[1].encode()) for v in (*osm.values(), *city.values())}
    numbers = {n.split(b"-")[0] for _, n in names}
    streets = {s for s, _ in names}
    inarea = tuple(n.encode() for n in ["11", "28", "41", "43", "47", "27", "48", "26"])
    records = []
    with zipfile.ZipFile(cache / "register.zip") as z:
        for line in z.open(next(s for s in z.namelist() if s.endswith(".txt"))):
            r = line.split(b"|")
            if not r[8].startswith(inarea) or r[19] == b"1":
                continue
            street = (r[17], r[20], r[21] or b"0")
            code = r[8] + r[9] + (b"1" if r[10] == b"0" else b"2") + r[11].zfill(4) + r[12].zfill(4)
            roadname = b""
            if r[6] and r[20] in numbers:
                split = r[6].split(b" (")[0].split()
                if len(split) >= 2 and split[-2] in streets:
                    roadname = split[-2]
            number = r[20] + (b"-" + r[21] if r[21] and r[21] != b"0" else b"")
            if street not in roads and code not in parcels and (roadname, number) not in names:
                continue
            assert len(r) >= 70
            # Preserve only the join attributes, geometry metadata and use.
            values = [
                *street,
                code,
                roadname,
                number,
                r[5],
                r[6],
                r[7],
                r[22],
                r[23],
                r[26],
                r[35],
                r[37],
                r[38],
                r[42],
                r[43],
                r[32],
                r[60][:4],
                r[39],
            ]
            records.append([v.decode("utf8") for v in values])
    return records


def inputs(db, path):
    sources = [path, cache / "places.zip", cache / "register.zip", busan.source()]
    sizes = [f.stat().st_size for f in sources]
    # Invalidate extracted rows on source or footprint changes.
    identity = [
        4,
        repr(REVIEWED),
        sizes,
        *[v.stat().st_mtime_ns for v in sources],
        len(db.rows),
        round(sum(db.area), 3),
        sum((i + 1) * r[0][0] for i, r in enumerate(db.rows)),
    ]
    root = cache / "matched-titles-v4.json"
    if root.exists():
        stamp, points, mapped, records, city = json.loads(root.read_text(encoding="utf8"))
        if stamp == identity:
            return (
                {int(i): v for i, v in points.items()},
                {int(i): v for i, v in mapped.items()},
                records,
                {int(i): v for i, v in city.items()},
            )
    mapped = mapped_addresses(db, path)
    print("Addresses on OSM buildings", len(mapped), flush=True)
    points = address_points(db)
    print("SEMAS addressed footprints", len(points), flush=True)
    city = busan.points(db, sources[-1])
    print("Busan unambiguous municipal points", len(city), flush=True)
    records = select(points, mapped, city)
    print("Selected titles", len(records), flush=True)
    root.write_text(
        json.dumps([identity, points, mapped, records, city], ensure_ascii=False, separators=(",", ":")),
        encoding="utf8",
    )
    return points, mapped, records, city


def block(name):
    m = re.search(r"(?:^|[^\d])(?:제)?(\d{1,4})\s*동(?:$|\s)", name)
    if not m and re.fullmatch(r"\d{1,4}", name):
        return str(int(name))
    return str(int(m[1])) if m else None


def evidence(r):
    # Restrict the exported text to official categorical fields. Free-text
    # roof notes are mapped to a small vocabulary and never distributed.
    year = int(r[18]) if r[18].isdigit() and 1850 <= int(r[18]) <= 2026 else 0
    roof = r[14]
    if roof in ("기타지붕", ""):
        note = re.sub(r"\s+", "", r[19])
        for pattern, label in [
            ("기와", "기와"),
            ("아스팔트|슁글|싱글", "아스팔트 슁글"),
            ("강판|징크|철판|함석|금속", "금속판"),
            ("패널|판넬|패넬|판낼", "패널"),
            ("스레트|슬레이트", "슬레이트"),
            ("콘크리트|스라브|슬라브", "콘크리트"),
        ]:
            if re.search(pattern, note):
                roof = label
                break
    return [r[12], r[17], roof, year, int(roof != r[14])]


def match(db, points, osm, records, city):
    byname = defaultdict(set)
    byroad = defaultdict(set)
    for j, r in enumerate(records):
        byroad[tuple(r[:3])].add(j)
        if r[4]:
            byname[tuple(r[4:6])].add(j)
    # Compare with previously matched titles before considering any new
    # ones. A municipal point never overrides an existing join, and does
    # not break ties on ambiguous SEMAS or OSM records.
    pairs = busan.compare(city, byname, records)
    safe = {i: v for i, v in pairs.items() if v[1] >= 0.75 and v[2] >= 100}
    rejected = Counter()
    chosen = defaultdict(list)
    for i in sorted(points.keys() | osm.keys() | safe.keys()):
        municipal = i in safe and i not in points and i not in osm
        mapped = osm.get(i)
        official = set()
        tagged = set()
        if i in points and len(points[i]) == 1:
            key = points[i][0]
            via = byroad[tuple(key[:3])]
            official = {j for j in via if records[j][3] == key[3]}
        if mapped and mapped[2]:
            for j in byname[tuple(mapped[:2])]:
                # The legal neighbourhood may be written in parentheses in
                # the road address. Use the parcel address for that token.
                words = set((records[j][6] + " " + records[j][7]).split())
                if all((not v or v in words) for v in mapped[2:7]):
                    tagged.add(j)
        if official and tagged:
            candidates = official & tagged
        else:
            candidates = official or tagged
        if municipal:
            candidates = {safe[i][0]}
        if not candidates:
            rejected["missing or inconsistent address"] += 1
            continue
        if len(candidates) > 1:
            label = (block(mapped[7]) or block(mapped[8])) if mapped and tagged else None
            if label:
                candidates = {j for j in candidates if block(records[j][9]) == label}
        if len(candidates) != 1:
            rejected["ambiguous address/block"] += 1
            continue
        j = next(iter(candidates))
        r = records[j]
        row = db.rows[i]
        area = float(r[11] or 0)
        if area > 0:
            ratio = db.area[i] / area
            limit = 1.6 if tagged else 1.38
            if not 1 / limit <= ratio <= limit:
                rejected["footprint mismatch"] += 1
                continue
        elif not tagged:
            rejected["no footprint confirmation"] += 1
            continue
        h = float(r[15] or 0)
        floors = int(r[16] or 0)
        # Zero in the register means unknown. Do not mistake an antenna,
        # data-entry error or site elevation for a plausible building height.
        if h and (
            not 2.2 <= h <= 560 or (floors and not 1.9 <= h / floors <= (22 if floors <= 3 else 6.5))
        ):
            h = 0
        if not h and not 1 <= floors <= 130:
            rejected["missing height and levels"] += 1
            continue
        if row[3] == 1 and (not h or abs(h - row[1] / 10) > max(2.8, h * 0.18)):
            rejected["retain explicit height"] += 1
            continue
        if row[3] == 2 and floors and abs(floors - round(row[1] / 30.7)) > max(1, floors * 0.17):
            rejected["storeys mismatch"] += 1
            continue
        chosen[j].append(
            (
                i,
                h,
                floors,
                "busan"
                if municipal
                else "both"
                if tagged and official
                else "street"
                if tagged
                else "point",
            )
        )
    for x, z, code, number, sub, name, blockname in REVIEWED:
        candidate = [j for j in byroad[code, number, sub] if records[j][8:10] == [name, blockname]]
        site = sh.Point(x, z)
        indices = [i for i in db.index.query(site) if db.geometry[i].contains(site)]
        if len(candidate) != 1 or len(indices) != 1:
            raise ValueError(f"Reviewed building has changed: {name}")
        i, j = indices[0], candidate[0]
        title = records[j]
        if chosen.get(j) or any(q[0] == i for items in chosen.values() for q in items):
            raise ValueError(f"Duplicate address for {name}")
        h, n, area = float(title[15]), int(title[16]), float(title[11])
        if not (
            1 / 1.6 < db.area[i] / area < 1.6
            and 1.9 <= h / n <= 22
            and db.geometry[i].centroid.distance(site) < 3
        ):
            raise ValueError(f"Reviewed dimensions have changed: {name}")
        chosen[j].append((i, h, n, "reviewed"))
    # Keep a prior unique assignment even if a municipal point nearby
    # happens to name the same building. Repeated new claims stay ambiguous.
    for j, options in chosen.items():
        prior = [q for q in options if q[3] != "busan"]
        if prior:
            chosen[j] = prior
    prior = {
        options[0][0]: j for j, options in chosen.items() if len(options) == 1 and options[0][3] != "busan"
    }
    stats = {"busanPoints": len(city), "busanCandidates": len(pairs), "busanQualified": len(safe)}
    for key, group in [("busan", pairs), ("busanQualified", safe)]:
        check = prior.keys() & group.keys()
        stats[key + "Checks"] = len(check)
        stats[key + "Equal"] = sum(prior[i] == group[i][0] for i in check)
    accepted = Counter()
    for j, options in chosen.items():
        if len(options) != 1:
            rejected["title matches multiple polygons"] += len(options)
            continue
        i, h, floors, method = options[0]
        row = db.rows[i]
        r = records[j]
        row[1] = round((h or floors * 3.07) * 10)
        row[3] = 4 if h else 5
        if len(row) == 7:
            row.append(floors)
        else:
            row[7] = floors
        if r[12] == "공동주택" and floors >= 6:
            row[2] = 1
        if r[12] in ("업무시설", "판매시설", "숙박시설", "의료시설"):
            row[2] = 3
        if r[12] in ("창고시설", "공장"):
            row[2] = 2
        # 지붕코드 describes material, not roof geometry. Never infer an
        # exact roof shape from a concrete/tile label.
        props = evidence(r)
        if method == "busan":
            _, ratio, inside = safe[i]
            props.append([round(100 * ratio), round(inside / 10)])
            accepted["busanHeight" if h else "busanLevels"] += 1
        if len(row) < 9:
            row.append(None)
        if len(row) < 10:
            row.append(props)
        else:
            row[9] = props
        accepted["titleUse"] += bool(props[0])
        accepted["titleFrame"] += bool(props[1])
        accepted["titleRoof"] += props[2] not in ("기타지붕", "")
        accepted["titleIssued"] += bool(props[3])
        accepted["titleRoofNote"] += props[2] != r[14]
        accepted[method] += 1
        accepted["height" if h else "floors"] += 1
    print("Accepted", accepted, "excluded", rejected)
    stats.update(
        matchBusan=accepted["busan"],
        busanHeight=accepted["busanHeight"],
        busanLevels=accepted["busanLevels"],
    )
    print("Municipal address check", stats, flush=True)
    return {
        **stats,
        "matchReviewed": accepted["reviewed"],
        "matchStreet": accepted["street"],
        "matchBoth": accepted["both"],
        "matchPoint": accepted["point"],
        **{k: v for k, v in accepted.items() if k.startswith("title")},
    }


if __name__ == "__main__":
    db = Structures()
    data = inputs(db, Path(sys.argv[1]))
    stats = match(db, *data)
    if "--check" not in sys.argv:
        db.save(stats)
