"""Retain small pedestrian and cycle connections separately from car pavement."""

from collections import Counter
import gzip, json, pickle, math
import numpy as np
import shapely as sh
from route import out, cache
from structures import OFFSET
from connections import identify, minor

types = {"cycleway", "pedestrian", "footway", "path", "steps", "track", "bridleway"}


def build():
    context = json.loads((out / "context.json").read_text(encoding="utf8"))
    data = json.loads((out / "route.json").read_text(encoding="utf8"))
    with gzip.open(cache / "network.pkl.gz", "rb") as f:
        nodes, ways = pickle.load(f)
    with gzip.open(cache / "selected.pkl.gz", "rb") as f:
        selected = pickle.load(f)
    ids, _ = identify(data, nodes, ways, selected)
    route = sh.LineString(data["points"])
    near = route.simplify(3).buffer(265)
    sh.prepare(near)
    tiles = {tuple(t): [] for t in context["tiles"]}
    totals = Counter()
    unique = set()
    for wid, (chain, tags, _) in sorted(ways.items()):
        kind = tags.get("highway")
        if kind not in types:
            continue
        if (
            tags.get("area") == "yes"
            or tags.get("indoor") == "yes"
            or tags.get("location") in ("indoor", "underground", "roof")
        ):
            continue
        if (
            tags.get("bridge", "no") != "no"
            or tags.get("tunnel", "no") != "no"
            or tags.get("layer", "0") != "0"
        ):
            continue
        if tags.get("level", "0") not in ("0", "G", "ground"):
            continue
        cover = tags.get("surface", "")
        code = (
            4
            if kind == "steps"
            else 3
            if cover
            in ("gravel", "unpaved", "ground", "dirt", "earth", "fine_gravel", "grass", "sand", "compacted")
            or kind in ("track", "bridleway")
            and not cover
            else 6
            if cover in ("wood", "woodchips")
            else 5
            if cover == "concrete"
            else 2
            if cover in ("paving_stones", "sett")
            else 1
            if kind == "cycleway"
            else 0
            if cover == "asphalt"
            else 2
        )
        try:
            raw = float(tags.get("width", tags.get("width:carriageway", "")).removesuffix("m"))
            assert 0.1 < raw < 64
        except (ValueError, AssertionError):
            raw = 0
        width = round(10 * max(0.8, min(10, raw or minor.get(kind, 2.25))))
        label = tags.get("name:ko", tags.get("name", ""))
        # A single OSM way can include both travelled and untravelled edges.
        # Remove only exact shared edges and retain the rest in travel order.
        lines = []
        for i, k in enumerate(chain):
            if i == 0 or abs(ids.get(chain[i - 1], -10) - ids.get(k, -30)) == 1:
                lines.append([])
            lines[-1].append(nodes[k])
        for part, line in enumerate(lines):
            if len(line) < 2:
                continue
            segment = sh.LineString(line)
            if segment.length < 1.25 or not near.intersects(segment):
                continue
            coords = np.rint(sh.get_coordinates(segment.simplify(0.24)) * 10).astype(int).ravel().tolist()
            if len(coords) < 4:
                continue
            record = [
                wid,
                part,
                kind,
                code,
                width,
                coords,
                label,
                cover,
                int(bool(raw)),
                tags.get("footway", ""),
            ]
            inserted = False
            for key in set(
                (math.floor(x / 4096), math.floor(z / 4096)) for x, z in segment.segmentize(512).coords
            ):
                if key in tiles:
                    tiles[key].append(record)
                    inserted = True
            if inserted:
                unique.add(wid)
                totals["trailPieces"] += 1
                totals["trailWidth"] += int(bool(raw))
                totals["trailFinish"] += int(bool(cover))
                totals["trail_" + kind] += 1
                if tags.get("footway") == "sidewalk":
                    totals["trailSidewalk"] += 1
    totals["trailWays"] = len(unique)
    totals["trailCopies"] = sum(map(len, tiles.values()))
    for (x, z), rows in tiles.items():
        path = out / "land" / f"{x}_{z}.bin"
        data = gzip.decompress(path.read_bytes())
        fields = json.loads(data[OFFSET:])
        if not rows and len(fields) <= 8 or fields[8:9] == [rows]:
            continue
        if len(fields) == 7:
            fields.append([])
        assert len(fields) >= 8
        blob = (
            data[:OFFSET]
            + json.dumps(
                [*fields[:8], rows, *fields[9:]], separators=(",", ":"), ensure_ascii=False
            ).encode()
        )
        tmp = path.with_suffix(".part")
        tmp.write_bytes(gzip.compress(blob, 7, mtime=0))
        tmp.replace(path)
    context["rideWays"] = sorted({wid for _, wid, *_ in selected if wid})
    context["counts"].update(totals)
    (out / "context.json").write_text(json.dumps(context, separators=(",", ":")), encoding="utf8")
    print("Nearby paths", totals)


if __name__ == "__main__":
    build()
