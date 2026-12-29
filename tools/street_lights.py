"""Seoul city road lights. Keep survey coordinates independent of deck geometry.
The client projects onto an actual rendered kerb and rejects uncertain supports.
"""

import csv
from collections import defaultdict
import gzip
import json
import re
import numpy as np
import shapely as sh
from amenities import data_start
from audit import edges, nearest
from city_services import fetch
from route import out, origin, project

EXTENT = 220
SIZE = 4096


def locations():
    filename = fetch(
        "OA-22205.csv",
        "inf/nio_download.do?&useCache=false",
        {"infId": "OA-22205", "seq": 2, "seqNo": "", "infSeq": 1},
        "OA-22205/F/1/datasetView.do",
    )
    with filename.open(encoding="cp949", newline="") as f:
        reader = csv.reader(f)
        assert next(reader) == ["관리번호", "위도", "경도"]
        for label, y, x in reader:
            if not (label or y or x):
                continue
            lon, lat = float(x), float(y)
            assert 126.6 < lon < 127.5 and 37.3 < lat < 37.8
            yield lon, lat, label.strip()


def packet(records):
    # Preserve zero-padding in the management number. For example,
    # LP-009 becomes ("LP-00",9). Four uint16s per light after decoding.
    parts = []
    for dx, dz, label in sorted(records):
        suffix = re.search(r"\d+$", label)
        assert suffix
        n = int(suffix.group())
        stem = label[: -len(str(n))]
        assert stem + str(n) == label
        parts.append((dx, dz, stem, n))
    names = sorted({v[2] for v in parts})
    ids = {v: k for k, v in enumerate(names)}
    data = []
    for x, z, stem, value in parts:
        data.extend([x, z, ids[stem], value])
    assert min(data) >= 0 and max(data) < 65536
    return [names, data]


def build():
    manifest = json.loads((out / "context.json").read_bytes())
    route = sh.LineString(json.loads((out / "route.json").read_bytes())["points"])
    lon, lat, labels = zip(*locations())
    a, b = project.transform(np.asarray(lon), np.asarray(lat))
    xy = np.column_stack([a - origin[0], origin[1] - b])
    dist = nearest(sh.points(xy), edges([route]))
    inside = np.flatnonzero(dist <= EXTENT)
    by_tile = defaultdict(list)
    for k in inside:
        x, z = map(round, xy[k] * 10)
        i, u = divmod(x, SIZE * 10)
        j, v = divmod(z, SIZE * 10)
        by_tile[(i, j)].append((u, v, labels[k]))
    assert set(by_tile) <= set(map(tuple, manifest["tiles"]))
    assert len({labels[i] for i in inside}) == len(inside)
    changed = 0
    for i, j in manifest["tiles"]:
        file = out / "land" / f"{i}_{j}.bin"
        raw = gzip.decompress(file.read_bytes())
        fields = json.loads(raw[data_start:])
        group = by_tile.get((i, j))
        lights = packet(group) if group else None
        if (fields[10] if len(fields) > 10 else None) == lights:
            continue
        while len(fields) < 9:
            fields.append([])
        if len(fields) == 9:
            fields.append(None)
        fields[10:11] = [lights] if group or len(fields) > 11 else []
        if len(fields) == 10 and fields[9] is None:
            fields.pop()
        blob = raw[:data_start] + json.dumps(fields, separators=(",", ":"), ensure_ascii=False).encode()
        tmp = file.with_suffix(".bin.tmp")
        tmp.write_bytes(gzip.compress(blob, 7, mtime=0))
        tmp.replace(file)
        changed += 1
    manifest["counts"].update(streetLights=len(inside), streetLightNear=int(np.count_nonzero(dist <= 25)))
    (out / "context.json").write_text(
        json.dumps(manifest, separators=(",", ":"), ensure_ascii=False), encoding="utf8"
    )
    print(
        "Survey",
        len(labels),
        "inside",
        len(inside),
        "within 25 m",
        manifest["counts"]["streetLightNear"],
        "tiles",
        len(by_tile),
        "changed",
        changed,
    )


if __name__ == "__main__":
    build()
