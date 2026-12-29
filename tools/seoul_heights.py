"""Match numerical heights from the Seoul GIS-building open data extract.

The published shapes are quantized oriented bounding boxes, sometimes split
into wings. Never paste their approximate footprints into the map. Require
one-to-one correspondence in both directions. The height flags combine
title-deed and supplementary OSM values, so retain a separate provenance code.
"""

import base64
import gzip
import hashlib
import json
import zlib

import numpy as np
import requests
import shapely as sh
from rebuild import PINS, pinned_download
from route import cache, origin, project, out
from structures import Structures

BASE = "https://hollobit.github.io/PAX/city3d/data/seoul/"
FORMAT = np.dtype(
    [
        ("x", "<u2"),
        ("n", "<u2"),
        ("w", "<u2"),
        ("d", "<u2"),
        ("rot", "u1"),
        ("flags", "u1"),
        ("h", "<u2"),
        ("base", "<u2"),
        ("area", "<u2"),
    ]
)


def download():
    meta = json.loads(pinned_download("pax-seoul-meta.json", BASE + "meta.json").read_bytes())
    binary = cache / "pax-seoul-buildings.bin"
    if binary.exists():
        b = binary.read_bytes()
    else:
        response = requests.get(BASE + "buildings.bin.gz.b64.txt", timeout=(30, 120))
        response.raise_for_status()
        b = gzip.decompress(base64.b64decode(response.content))
    source = meta["files"]["buildings.bin"]
    if (
        b[:8] != b"C3D1BLDG"
        or len(b) != source["bytes"]
        or zlib.crc32(b[32:]) != source["crc32"]
        or hashlib.sha256(b).hexdigest() != PINS[binary.name]
    ):
        raise ValueError("Seoul GIS extract changed. Verify the release before using it.")
    if not binary.exists():
        tmp = binary.with_suffix(".part")
        tmp.write_bytes(b)
        tmp.replace(binary)
    return np.frombuffer(b, dtype=FORMAT, offset=32), meta["frame"]


def nearby(src, frame):
    def local(x, y):
        xy = project.transform(frame["lon0"] + x / frame["m_lon"], frame["lat0"] + y / frame["m_lat"])
        return (np.column_stack(xy) - origin) * [1, -1]

    points = local(src["x"], src["n"])
    line = np.array(json.loads((out / "route.json").read_bytes())["points"])
    legs = sh.STRtree(sh.linestrings(np.stack([line[:-1], line[1:]], axis=1)))
    ix, d = legs.query_nearest(
        sh.points(points), max_distance=1700, all_matches=False, return_distance=True
    )
    # Reject the default height and values flagged as corrections.
    ids = ix[0]
    keep = ((src["flags"][ids] & 7) == 4) & ((d < 650) | (src["area"][ids] > 480))
    t = src[ids[keep]]
    angle = t["rot"].astype(float) * (np.pi / 255)
    u = np.column_stack([np.cos(angle), np.sin(angle)])[:, None, :] * 0.05 * t["w"][:, None, None]
    v = np.column_stack([-np.sin(angle), np.cos(angle)])[:, None, :] * 0.05 * t["d"][:, None, None]
    q = np.column_stack([t["x"], t["n"]])[:, None, :] + np.concatenate([-u - v, -u + v, u + v, u - v], 1)
    rects = local(q[:, :, 0].flatten(), q[:, :, 1].flatten())
    return t, sh.polygons(rects.reshape((-1, 4, 2)))


def correspond(db, records, boxes):
    i, j = db.index.query(boxes, predicate="intersects")
    a = db.area[j]
    overlap = sh.area(sh.intersection(boxes[i], db.geometry[j]))
    iou = overlap / np.maximum(0.1, sh.area(boxes[i]) + a - overlap)
    ratio = records["area"][i] / np.maximum(0.1, a)
    delta = sh.distance(sh.centroid(boxes[i]), sh.centroid(db.geometry[j]))
    good = (
        (iou >= 0.55)
        & (overlap >= 0.7 * a)
        & (ratio >= 2 / 3)
        & (ratio <= 1.5)
        & (delta <= np.maximum(3, np.sqrt(a) * 0.22))
    )
    unique = (np.bincount(i[good], minlength=len(records))[i] == 1) & (
        np.bincount(j[good], minlength=len(db.rows))[j] == 1
    )
    for k in np.flatnonzero(good & unique):
        yield db.rows[j[k]], records[i[k]], [round(float(iou[k]) * 100), round(float(delta[k]) * 10)]


def site_heights(db):
    # Validate against the actual footprint instead of relying on the
    # order of records or the positions of the centroids alone.
    def outline(site):
        return sh.Polygon(np.array(site["outline"]).reshape(-1, 2) * 0.1)

    def assign(poly, dm, code):
        matches = []
        for i in db.index.query(poly, predicate="intersects"):
            local = db.geometry[i]
            if local.intersection(poly).area >= 0.9 * local.union(poly).area:
                matches.append(i)
        if len(matches) != 1:
            raise ValueError("Recheck the Yeouido footprint")
        row = db.rows[matches[0]]
        if row[3] not in (0, 3, 6, code) or len(row) > 8 and row[8]:
            raise ValueError("Existing Yeouido record changed")
        row[1], row[3] = dm, code

    local = db.manifest["seoul"]
    for item in local["pavilions"]:
        assign(outline(item), round(item["height"] * 10), 10)
    wing = local["annex"]
    assign(sh.union_all([outline(p) for p in wing]), round(wing[0]["height"] * 10), 1)


def fuse(db):
    site_heights(db)
    src, frame = download()
    t, rectangles = nearby(src, frame)
    checks = []
    comparisons = 0
    for row, value, info in correspond(db, t, rectangles):
        if len(row) > 10 and row[10]:
            continue
        comparisons += 1
        from_levels = bool(value["flags"] & 8)
        dm = int(value["h"])
        if row[3] == 4 and not from_levels:
            checks.append(abs(dm - row[1]))
        if row[3] not in (0, 2, 3, 6) or dm < 25 or dm > 5550:
            continue
        # Reject a whole-site height that closely repeats a much taller
        # separately identified landmark on an adjacent footprint.
        if dm >= 900:
            sites = db.manifest["seoul"]
            center = sh.Polygon(np.array(row[0]).reshape(-1, 2) * 0.5).centroid
            towers = [sites["gold"]["body"], sites["lotte"], *sites["offices"]]
            if any(
                abs(site["height"] - dm * 0.1) < 6 and center.distance(sh.Point(site["x"], site["z"])) < 165
                for site in towers
            ):
                continue
        floors = 0
        if row[3] == 2:
            # Preserve mapped levels, replacing the assumed floor height only
            # if there is a compatible recorded value.
            floors = round(row[1] / 30.7)
            if from_levels or not 23 * floors <= dm <= 55 * floors:
                continue
        elif from_levels:
            if dm % 30:
                continue
            floors = dm // 30
        while len(row) < 12:
            row.append(None)
        row[1] = dm
        row[3] = 9 if from_levels else 8
        row[7] = floors or None
        row[11] = info
    err = np.array(checks)
    if len(err) == 0:
        raise ValueError("No reference heights in the Seoul map.")
    db.save(
        dict(
            seoulCandidates=len(t),
            seoulPairs=comparisons,
            seoulHeightChecks=len(err),
            seoulHeightWithin=int(np.sum(err <= 10)),
            seoulHeightMAE=round(float(err.mean()) * 0.1, 2),
        )
    )


if __name__ == "__main__":
    fuse(Structures())
