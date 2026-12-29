"""Public rental stations and restrooms close to the Han River course.

The municipal inventory covers facilities inside larger buildings as well as
freestanding kiosks. Preserve those locations for the audit, but do not
construct a standalone building for every address.
"""

from collections import Counter, defaultdict
import csv, gzip, json, math, re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import requests
import shapely as sh
from scipy.spatial import cKDTree
from shapely.ops import substring

from amenities import data_start
from rebuild import PINS, digest
from route import out, cache, xy

RENTALS = "OA-13252-24.xlsx"
TOILETS = "OA-22586.csv"
HUB = "https://data.seoul.go.kr/dataList/"
DOWNLOAD = "https://datafile.seoul.go.kr/bigfile/iot/"


def fetch(filename, url, fields, ref):
    target = cache / filename
    if not target.exists():
        r = requests.post(DOWNLOAD + url, data=fields, headers={"Referer": HUB + ref}, timeout=85)
        r.raise_for_status()
        part = target.with_suffix(target.suffix + ".part")
        part.write_bytes(r.content)
        if digest(part) != PINS[filename]:
            raise ValueError("Seoul data changed. Review " + str(part) + " before updating snapshot.json.")
        part.replace(target)
    if digest(target) != PINS[filename]:
        raise ValueError("Invalid municipal inventory " + filename)
    return target


def rentals():
    fn = fetch(
        RENTALS,
        "inf/nio_download.do?&useCache=false",
        {"infId": "OA-13252", "seq": 24, "seqNo": "", "infSeq": 2},
        "OA-13252/F/1/datasetView.do?tab=F",
    )
    with ZipFile(fn) as book:
        strings = ["".join(n.itertext()) for n in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        root = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
        for row in root.iterfind(".//{*}row"):
            if int(row.attrib["r"]) <= 4:
                continue
            r = {}
            for c in row.findall("{*}c"):
                val = c.findtext("{*}v")
                if val:
                    r[re.sub("[0-9]", "", c.attrib["r"])] = strings[int(val)] if c.get("t") == "s" else val
            if not r:
                continue
            number = int(r["A"])
            capacity = int(r.get("H", 0)) + int(r.get("I", 0))
            yield (
                "rental",
                *xy(float(r["F"]), float(r["E"])),
                r["B"].strip(),
                number,
                r["J"].strip(),
                capacity,
            )


def toilets():
    fn = fetch(
        TOILETS,
        "sheet/csv/download.do",
        {
            "srvType": "S",
            "infId": "OA-22586",
            "serviceKind": "1",
            "pageNo": 1,
            "gridTotalCnt": "",
            "ssUserId": "SAMPLE_VIEW",
            "strWhere": "",
            "strOrderby": "",
        },
        "OA-22586/S/1/datasetView.do",
    )
    with fn.open(encoding="cp949", newline="") as fh:
        for row in csv.DictReader(fh):
            try:
                x, z = xy(float(row["x 좌표"]), float(row["y 좌표"]))
            except ValueError:
                continue
            yield "toilet", x, z, row["건물명"].strip(), int(row["연번"]), row["유형"].strip("| "), 0


def build():
    context = json.loads((out / "context.json").read_bytes())
    road = sh.LineString(json.loads((out / "route.json").read_bytes())["points"])
    # Both catalogues are limited to Seoul. Bound the work set before unpacking tiles.
    corridor = substring(road, 19500, 71000).buffer(220)
    sh.prepare(corridor)
    paths = {tuple(ij): out / "land" / f"{ij[0]}_{ij[1]}.bin" for ij in context["tiles"]}
    saved = {}
    known = []
    # Retain pre-existing sources and coordinates on matches. The extra
    # fields are disposable so this step can be rerun without data loss.
    for key, path in paths.items():
        if not sh.intersects(
            corridor, sh.box(key[0] * 4096, key[1] * 4096, (key[0] + 1) * 4096, (key[1] + 1) * 4096)
        ):
            continue
        raw = gzip.decompress(path.read_bytes())
        items = json.loads(raw[data_start:])
        old = items[3]
        if not any(a[0] in ("toilet", "rental") for a in old):
            continue
        points = []
        for a in old:
            if len(a) > 3 and a[3] == "city":
                continue
            if len(a) > 8 and a[8]:
                del a[8:]
                while a and a[-1] is None:
                    a.pop()
            if a[0] == "toilet":
                known.append((key, a))
            points.append(a)
        items[3] = points
        saved[key] = (raw, items)
    # Keep a single public point where two names identify the same
    # building. QR and LCD count installed slots, not available bicycles.
    coords = defaultdict(list)
    types = Counter()
    for source in (rentals, toilets):
        for kind, x, z, label, number, style, capacity in source():
            if not sh.contains_xy(corridor, x, z):
                continue
            types[kind] += 1
            coords[kind, x, z].append((label, number, style, capacity))
    near = cKDTree([a[1:3] for _, a in known])
    rows = []
    for (kind, x, z), group in sorted(coords.items()):
        name, identity, mode, count = max(group, key=lambda val: len(val[0]))
        rows.append((kind, x, z, name, identity, mode, count))
    # Match the closest pair first within 24 m. No second generated WC
    # when both the municipal inventory and OSM describe one location.
    matches = {}
    used = set()
    pairs = []
    for n, (kind, x, z, name, identity, mode, count) in enumerate(rows):
        if kind != "toilet" or mode != "공공개방":
            continue
        for i in near.query_ball_point([x, z], 24):
            p = known[i][1]
            pairs.append((math.dist(p[1:3], (x, z)), n, i))
    for _, n, i in sorted(pairs):
        if n not in matches and i not in used:
            matches[n] = i
            used.add(i)

    def items(key):
        if key not in saved:
            raw = gzip.decompress(paths[key].read_bytes())
            saved[key] = (raw, json.loads(raw[data_start:]))
        return saved[key][1][3]

    counts = Counter()
    for n, (kind, x, z, name, identity, mode, count) in enumerate(rows):
        record = [name, round(x, 1), round(z, 1), identity, mode, count]
        if n in matches:
            key, point = known[matches[n]]
            if key not in saved:
                raise ValueError("Missing primary tile")
            point.extend([None] * (8 - len(point)))
            point.append(record)
        else:
            key = math.floor(x / 4096), math.floor(z / 4096)
            items(key).append([kind, record[1], record[2], "city", None, None, None, None, record])
        counts[kind] += 1
        if kind == "rental":
            counts["slots"] += count
    for key, (raw, data) in saved.items():
        blob = raw[:data_start] + json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
        if blob != raw:
            paths[key].write_bytes(gzip.compress(blob, compresslevel=7, mtime=0))
    n = len(rows) - len(matches)
    fields = context["counts"]
    fields["features"] += n - fields.get("cityAdded", 0)
    fields.update(
        cityAdded=n,
        cityRentals=counts["rental"],
        citySlots=counts["slots"],
        cityRestrooms=counts["toilet"],
        cityMatched=len(matches),
        cityRepeated=sum(types.values()) - len(rows),
    )
    (out / "context.json").write_text(
        json.dumps(context, separators=(",", ":"), ensure_ascii=False), encoding="utf8"
    )
    print("Seoul", dict(types), "selected", dict(counts), "matches", len(matches), "added", n, flush=True)


if __name__ == "__main__":
    build()
