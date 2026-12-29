"""Seoul street-tree positions and species, plus a separate canopy height proxy.
Store only the trees in a 220 m corridor. Postal and cadastral addresses never
enter the export. Run after canopy.py and trails.py.
"""

from collections import Counter, defaultdict
import gzip
import hashlib
import json
import re
from statistics import median
import zipfile
from xml.etree import ElementTree as ET
import numpy as np
import requests
import shapely as sh
from scipy.spatial import cKDTree

from amenities import data_start
from audit import edges, nearest
from canopy import project_tile, route, manifest
from rebuild import PINS
from route import cache, out, origin, project

SOURCE = "https://data.seoul.go.kr/dataList/OA-22904/S/1/datasetView.do"
BOOK = "OA-22904.xlsx"
RADIUS = 220
SIZE = 4096


def fetch():
    book = cache / BOOK
    if not book.exists():
        r = requests.post(
            "https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false",
            data={"infId": "OA-22904", "seq": 2, "seqNo": "", "infSeq": 1},
            headers={"Referer": SOURCE},
            timeout=90,
        )
        r.raise_for_status()
        if hashlib.sha256(r.content).hexdigest() != PINS[BOOK]:
            raise ValueError(
                "Seoul release changed. Check field positions and attribution before updating snapshot.json."
            )
        book.write_bytes(r.content)
    if hashlib.sha256(book.read_bytes()).hexdigest() != PINS[BOOK]:
        raise ValueError("Unexpected local copy of Seoul street-tree inventory")
    return book


def locations(book):
    # The pinned XLSX uses shared strings including decimal coordinate text.
    # Keep the street and species columns, not the two full address columns.
    strings = []
    root = None
    with book.open("xl/sharedStrings.xml") as fh:
        for event, el in ET.iterparse(fh, events=("start", "end")):
            if root is None:
                root = el
            if event == "end" and el.tag.endswith("}si"):
                strings.append(el.findtext("{*}t") or "")
                root.clear()
    sheets = ET.fromstring(book.read("xl/workbook.xml")).findall(".//{*}sheet")
    assert len(sheets) == 27
    cell = re.compile(rb'<c r="([BCFG])[0-9]+"([^>]*?)><v>([^<]+)</v></c>')
    for sheet in range(1, len(sheets) + 1):
        with book.open(f"xl/worksheets/sheet{sheet}.xml") as fh:
            # Bound the decompressed XML in memory even on a single-line sheet.
            pending = b""
            row = 0
            while chunk := fh.read(131072):
                *rows, pending = (pending + chunk).split(b"</row>")
                for line in rows:
                    row += 1
                    if row < 3:
                        continue
                    values = {
                        k: strings[int(v)] if b't="s"' in tag else v.decode()
                        for k, tag, v in cell.findall(line)
                    }
                    if row == 3:
                        assert [values[k] for k in (b"B", b"C", b"F", b"G")] == [
                            "노선",
                            "수종",
                            "좌표(경도)",
                            "좌표(위도)",
                        ]
                        continue
                    try:
                        lon, lat = float(values[b"F"]), float(values[b"G"])
                    except (KeyError, ValueError):
                        continue
                    if 126.6 < lon < 127.5 and 37.3 < lat < 37.75:
                        yield lon, lat, values.get(b"B", "").strip(), values.get(b"C", "").strip()


def select():
    with zipfile.ZipFile(fetch()) as book:
        rows = list(locations(book))
    x, y = project.transform(*np.array([r[:2] for r in rows]).T)
    pts = sh.points(x - origin[0], origin[1] - y)
    index = edges([route])
    ids = np.unique(index.query(pts, predicate="dwithin", distance=RADIUS)[0])
    good = [i for i in ids if rows[i][-1] not in ("공분", "")]
    coords = sh.get_coordinates(pts[good])
    duplicates = {b for a, b in cKDTree(coords).query_pairs(0.5)}
    distances = nearest(pts[good], index)
    result = defaultdict(list)
    close = 0
    for j, idx in enumerate(good):
        if j in duplicates:
            continue
        x, z = coords[j]
        i, dx = divmod(round(x * 10), SIZE * 10)
        k, dz = divmod(round(z * 10), SIZE * 10)
        result[i, k].append((dx, dz, rows[idx][2], rows[idx][3]))
        close += int(distances[j] <= 25)
    print(
        "Coordinates",
        len(rows),
        "inside",
        len(ids),
        "empty",
        len(ids) - len(good),
        "duplicates",
        len(duplicates),
        "near",
        close,
    )
    assert set(result) <= set(map(tuple, manifest["tiles"]))
    return result, close


def heights(i, j, rows):
    # Take a local high value at most one 2m cell from the trunk. The source
    # is a canopy raster and the detected top can belong to a neighbour.
    canopy = project_tile(i, j)
    for x, z, road, kind in rows:
        a, b = x // 20 + 8, z // 20 + 8
        h = int(canopy[b - 1 : b + 2, a - 1 : a + 2].max())
        yield x, z, road, kind, h if 3 <= h <= 29 else 0


def build():
    tiles, close = select()
    samples = defaultdict(list)
    species = Counter()
    for key, rows in tiles.items():
        trees = list(heights(*key, rows))
        tiles[key] = trees
        for _, _, _, kind, h in trees:
            species[kind] += 1
            if h:
                samples[kind].append(h)
    fallback = int(median(h for hs in samples.values() for h in hs))
    medians = {k: int(median(v)) if len(v) >= 6 else fallback for k, v in samples.items()}
    with_height = sum(map(len, samples.values()))
    changed = 0
    for i, j in manifest["tiles"]:
        file = out / "land" / f"{i}_{j}.bin"
        data = gzip.decompress(file.read_bytes())
        fields = json.loads(data[data_start:])
        records = tiles.get((i, j), [])
        if not records and len(fields) < 10:
            continue
        kinds = sorted({r[3] for r in records})
        roads = sorted({r[2] for r in records})
        packed = []
        for dx, dz, road, kind, h in sorted(records):
            # 8 bytes per stem after decoding. Bit 5 marks a median estimate.
            value = h or 32 + medians.get(kind, fallback)
            packed.extend([dx, dz, (kinds.index(kind) << 6) | value, roads.index(road)])
        vector = [kinds, roads, packed]
        if len(fields) > 9 and fields[9] == vector:
            continue
        assert len(fields) >= 7 and len(kinds) < 1024
        while len(fields) < 9:
            fields.append([])
        fields[9:10] = [vector] if records else ([None] if len(fields) > 10 else [])
        raw = data[:data_start] + json.dumps(fields, separators=(",", ":"), ensure_ascii=False).encode()
        tmp = file.with_suffix(".bin.tmp")
        tmp.write_bytes(gzip.compress(raw, 7, mtime=0))
        tmp.replace(file)
        changed += 1
    manifest["counts"].update(
        streetTrees=sum(species.values()),
        streetTreeCanopy=with_height,
        streetTreeClose=close,
        streetTreeKinds=dict(sorted(species.items())),
    )
    (out / "context.json").write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf8")
    print(
        "Changed tiles",
        changed,
        "tree locations",
        sum(species.values()),
        "matched CHM",
        with_height,
        "fallback",
        fallback,
        species,
    )


if __name__ == "__main__":
    build()
