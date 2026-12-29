"""Read only crop class and geometry of 2025 FarmMap fields near the tour.

Coordinates are in EPSG:5179, the same grid as the main route. Do not merge
with cadastral parcels. A cultivated area is not a legal boundary and the
land-use code is not a survey of a particular crop or crop-row orientation.
"""

from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import base64
import gzip
import hashlib
import json
import math
import shutil
import struct
import numpy as np
import pyogrio
import shapely as sh

from rebuild import PINS, pinned_download
from route import origin, cache, out
from crop_shelters import place

SOURCES = {81: 2460, 83: 2469, 84: 2463, 88: 2462, 89: 2468, 90: 2461}
RADIUS = 540
ZIP = "https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_00000000364{:04d}&fileDetailSn=1"
HEADER = 129**2 * 4 + 513**2 * 2 + 257**2


def fields():
    # Each archive covers a whole province. Check district bounds before
    # extracting a shapefile. Use fixed local names irrespective of ZIP paths.
    directory = cache / "farm"
    directory.mkdir(exist_ok=True)
    signature = hashlib.sha256((out / "route.json").read_bytes())
    archives = []
    for n, attach in SOURCES.items():
        name = f"farm/151044{n}.zip"
        url = f"https://www.data.go.kr/data/151044{n}/fileData.do"
        archives.append(pinned_download(name, ZIP.format(attach), url))
        signature.update(PINS[name].encode())
    derived = directory / f"corridor-{RADIUS}-{signature.hexdigest()[:16]}.gz"
    if not derived.exists():
        build(archives, derived)
    with gzip.open(derived, "rt", encoding="utf8") as f:
        yield json.loads(next(f))
        for line in f:
            code, source, geo = line.strip().split(",")
            yield int(code), int(source), sh.from_wkb(geo)


def build(archives, derived):
    path = np.array(json.loads((out / "route.json").read_bytes())["points"])
    path[:, 1] *= -1
    path += origin
    lines = sh.linestrings(np.stack([path[:-1], path[1:]], axis=1))
    road = sh.STRtree(lines)
    buckets = []
    summary = Counter()
    sizes = Counter()
    names = {}
    with TemporaryDirectory(dir=cache / "farm") as folder:
        base = Path(folder) / "district.shp"
        for archive in archives:
            district_count = 0
            with ZipFile(archive) as zp:
                for n in (k[:-4] for k in zp.namelist() if k.endswith(".shp")):
                    with zp.open(n + ".shp") as f:
                        bbox = struct.unpack("<4d", f.read(68)[36:])
                    ids = road.query(sh.box(*bbox), predicate="dwithin", distance=RADIUS)
                    if not ids.size:
                        continue
                    assert "2025" in n
                    for ext in (".cpg", ".prj", ".shp", ".dbf", ".shx"):
                        with zp.open(n + ext) as src, base.with_suffix(ext).open("wb") as dst:
                            shutil.copyfileobj(src, dst)
                    points = path[np.r_[ids, ids + 1]]
                    box = (*np.min(points, axis=0) - RADIUS, *np.max(points, axis=0) + RADIUS)
                    info, t = pyogrio.read_arrow(
                        base, columns=["CLSF_CD", "CLSF_NM"], bbox=box, encoding="cp949"
                    )
                    if info["crs"] != "EPSG:5179":
                        raise ValueError(info["crs"])
                    district_count += 1
                    code = np.asarray(t["CLSF_CD"]).astype(np.int16)
                    shape = sh.from_wkb(np.asarray(t["wkb_geometry"]))
                    keep = np.unique(road.query(shape, predicate="dwithin", distance=RADIUS)[0])
                    sizes[archive.stem] += len(keep)
                    if not len(keep):
                        continue
                    for k in np.unique(code[keep]):
                        names[int(k)] = str(t["CLSF_NM"][np.flatnonzero(code == k)[0]])
                    summary.update(map(int, code[keep]))
                    buckets.append((int(archive.stem[-2:]), code[keep], shape[keep]))
            print("FarmMap", archive.stem, district_count, sizes[archive.stem], flush=True)
    header = dict(bySource=dict(sizes), classes=names, counts=dict(summary), radius=RADIUS)
    print(header)
    tmp = derived.with_suffix(".partial")
    with gzip.open(tmp, "wt", compresslevel=2, encoding="utf8") as f:
        f.write(json.dumps(header, ensure_ascii=False) + "\n")
        for source, codes, geoms in buckets:
            for code, wkb in zip(codes, sh.to_wkb(geoms, hex=True)):
                f.write(f"{code},{source},{wkb}\n")
    tmp.replace(derived)


def process(records):
    # A quarter metre of tolerance is already conspicuous on a narrow strip.
    # Simplify in metres and snap once onto a 12.5 cm integer lattice. Repair
    # an intersecting outline using its rings before rounding any vertices.
    rows = [item for item in records if item[0] in (1, 2, 3, 4)]
    classes, regions, raw = zip(*rows)
    classes, regions = np.array(classes, dtype=int), np.array(regions, dtype=int)
    raw = sh.transform(np.array(raw, dtype=object), lambda p: (p - origin) * [1, -1])
    fix = ~sh.is_valid(raw)
    raw[fix] = sh.make_valid(raw[fix], method="structure", keep_collapsed=False)
    simple = sh.simplify(raw, 0.19, preserve_topology=True)
    packed = sh.set_precision(simple, 0.125)
    area = sh.area(raw)
    err = np.abs(area - sh.area(packed))
    distance = sh.hausdorff_distance(raw, packed)
    # Rounding can connect two sides of a very narrow inlet. Revisit these
    # before accepting a large deviation or dropping the island it encloses.
    review = np.where((distance > 0.285) | (err > np.maximum(1.5, area * 0.032)))[0]
    if review.size:
        packed[review] = sh.set_precision(raw[review], 0.125)
        distance[review] = sh.hausdorff_distance(raw[review], packed[review])
        err[review] = np.abs(area[review] - sh.area(packed[review]))
    # Tiny inner rings touching their outer ring can disappear even with
    # a centimetre grid. Spend two words per coordinate only on these outliers.
    fine = (
        (distance > 0.28)
        | (sh.get_num_interior_rings(packed) != sh.get_num_interior_rings(raw))
        | (sh.get_num_geometries(packed) != sh.get_num_geometries(raw))
    )
    packed[fine] = sh.set_precision(raw[fine], 1 / 65536.0)
    distance[fine] = sh.hausdorff_distance(raw[fine], packed[fine])
    err[fine] = np.abs(area[fine] - sh.area(packed[fine]))
    if distance.max() > 0.30:
        raise ValueError("Excessive farm outline shift")
    if sh.is_empty(packed).any() or not sh.is_valid(packed).all():
        raise ValueError("Lost or broken farm geometry")
    parts, parent = sh.get_parts(packed, return_index=True)
    counts = [int(np.sum(classes == k)) for k in range(1, 5)]
    report = dict(
        radius=RADIUS,
        quantum=0.125,
        year=2025,
        fine=int(fine.sum()),
        fields=len(raw),
        parts=len(parts),
        use=counts,
        hectares=round(float(area.sum()) / 1e4, 2),
        storedHa=round(float(sh.area(parts).sum()) / 1e4, 2),
        areaError=round(float(err.sum() / area.sum() * 100), 4),
        repairs=int(fix.sum()),
        p95=round(float(np.percentile(distance, 95)), 3),
        maximum=round(float(distance.max()), 3),
        holes=int(sh.get_num_interior_rings(parts).sum()),
    )
    print("Packed field shapes", report, "above 30 cm", np.sum(distance > 0.30), flush=True)
    return parts, classes[parent], regions[parent], fine[parent], report


def encode(parts, classes, sources, fine):
    # Each block lives exactly once, in the tile containing the centre of
    # its bounding box. The largest mapped field spans less than one km.
    bounds = np.rint(sh.bounds(parts) * 8).astype(np.int64)
    tiles = (bounds[:, 0:2] + bounds[:, 2:4]) // 65536
    origin8 = tiles * 32768 + 16384
    bounds -= np.tile(origin8, (1, 2))
    if np.abs(bounds).max() > 32767:
        raise ValueError("Field exceeds tile offset range")
    rect = sh.get_coordinates(sh.oriented_envelope(parts)).reshape(-1, 5, 2)
    dif = np.diff(rect[:, :3], axis=1)
    vec = dif[np.arange(len(rect)), np.argmax(np.sum(dif * dif, axis=2), axis=1)]
    angle = np.rint((np.arctan2(vec[:, 1], vec[:, 0]) % math.pi) * 32767 / math.pi).astype(np.int32)
    rings, poly = sh.get_rings(parts, return_index=True)
    points, owner = sh.get_coordinates(rings, return_index=True)
    sizes = np.where(fine, 8192, 1)
    offsets = points * 8 - origin8[poly[owner]]
    xy = np.rint(offsets * sizes[poly[owner], None]).astype("<i4")
    starts = np.r_[0, np.cumsum(np.bincount(owner))]
    rr = np.r_[0, np.cumsum(np.bincount(poly))]
    data = defaultdict(bytearray)
    for i, key in enumerate(tiles):
        # int16 words: span, local bounds (4), region and class, long-axis
        # bearing, then a counted list of vertices for each open ring.
        words = [0, *bounds[i], int(sources[i]) * 256 + int(classes[i]) + int(fine[i]) * 16, int(angle[i])]
        for j in range(rr[i], rr[i + 1]):
            ring = xy[starts[j] : starts[j + 1] - 1]
            assert len(ring) >= 3
            words.append(len(ring))
            words.extend((ring.view("<i2") if fine[i] else ring).ravel().tolist())
        words[0] = len(words)
        data[tuple(key)].extend(struct.pack("<" + "h" * len(words), *words))
    return data


def save(tiles, report):
    catalog = out / "context.json"
    meta = json.loads(catalog.read_bytes())
    assert set(tiles).issubset(map(tuple, meta["tiles"]))
    report.update(
        tiles=len(tiles), bytes=sum(map(len, tiles.values())), largest=max(map(len, tiles.values()))
    )
    meta["farms"] = report
    meta["counts"]["farmFields"] = report["fields"]
    change = 0
    for i, j in meta["tiles"]:
        path = out / "land" / f"{i}_{j}.bin"
        raw = gzip.decompress(path.read_bytes())
        obj = json.loads(raw[HEADER:])
        if (i, j) not in tiles:
            if len(obj) <= 13:
                continue
            del obj[13:]
        else:
            while len(obj) < 14:
                obj.append(None if len(obj) in (9, 10, 11, 13) else [])
            obj[13] = base64.b64encode(tiles[i, j]).decode("ascii")
        blob = raw[:HEADER] + json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
        if blob == raw:
            continue
        tmp = path.with_suffix(".part")
        tmp.write_bytes(gzip.compress(blob, compresslevel=7, mtime=0))
        change += tmp.stat().st_size - path.stat().st_size
        tmp.replace(path)
    catalog.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print("Packed field tiles", len(tiles), report["bytes"], report["largest"], "download change", change)


def main():
    reader = fields()
    header = next(reader)
    parts, kinds, sources, fine, summary = process(reader)
    summary.update(examined=sum(header["counts"].values()), excluded=header["counts"]["6"])
    save(encode(parts, kinds, sources, fine), summary)
    place(parts[kinds == 4])


if __name__ == "__main__":
    main()
