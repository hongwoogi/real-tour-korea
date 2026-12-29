"""Project the municipal bicycle-road standard onto this particular ride.

The portal provides endpoints and nominal lengths, not a polyline. Keep
orientation, both endpoint errors and length residuals. Neither a parallel
street nor duplicate left/right rows can be counted as a second route.
"""

from collections import defaultdict
import csv
import json
import re

import numpy as np
import shapely as sh
from route import cache, origin, out, project
from rebuild import digest, PINS

NAME = "bicycle-roads-20261224.csv"
LIMIT = 35


def payload():
    path = cache / NAME
    if digest(path) != PINS[NAME]:
        raise ValueError("Check the release of the cycling standard before rebuilding.")
    with path.open(encoding="cp949", newline="") as f:
        reader = csv.reader(f)
        header = next(reader)
        assert (
            header[8:12] == ["기점위도", "기점경도", "종점위도", "종점경도"]
            and header[15] == "자전거도로너비(m)"
        )
        rows = [r for r in reader if r]
    return rows


def endpoints(array, k, tree, chain):
    x, y = project.transform(array[:, k + 1], array[:, k])
    p = sh.points(x - origin[0], origin[1] - y)
    a, b = tree.query_nearest(p, all_matches=True)
    order = np.lexsort((b, a))
    j = b[order][np.r_[True, np.diff(a[order]) != 0]]
    line = tree.geometries[j]
    return sh.distance(p, line), chain[j] + sh.line_locate_point(line, p)


def grouped(eligible, rows):
    serial = defaultdict(list)
    for a, i in eligible:
        row = rows[i]
        match = re.fullmatch("(.+)-(\\d+)", row[0])
        if not match:
            yield [a], row[0]
            continue
        # Some towns split a long road into consecutive 50 m entries while
        # repeating the endpoints of the whole road in each subdivision.
        key = match[1], *row[2:4], *row[8:12], *row[14:18], row[20], row[21]
        serial[key].append((int(match[2]), a, i))
    for key, items in serial.items():
        items.sort()
        if len(items) > 1 and [v[0] for v in items] == list(range(1, 1 + len(items))):
            yield [a for _, a, _ in items], key[0]
        else:
            for _, a, i in items:
                yield [a], rows[i][0]


def numeric(v):
    try:
        return float(v)
    except ValueError:
        return np.nan


def records(path):
    rows = payload()
    coords = np.array([[numeric(v) for v in row[8:12]] for row in rows])
    valid = np.where(np.all((coords > [32, 124, 32, 124]) & (coords < [39, 131, 39, 131]), axis=1))[0]
    links = sh.linestrings(np.stack((path[:-1], path[1:]), axis=1))
    tree = sh.STRtree(links)
    chain = np.r_[0, np.cumsum(sh.length(links))]
    x = coords[valid]
    da, a = endpoints(x, 0, tree, chain)
    db, b = endpoints(x, 2, tree, chain)
    eligible = [
        (k, i) for k, i in enumerate(valid) if max(da[k], db[k]) <= LIMIT and abs(a[k] - b[k]) >= 80
    ]
    groups = []
    for keys, name in grouped(eligible, rows):
        row = rows[valid[keys[0]]]
        k = keys[0]
        start, end = sorted([a[k], b[k]])
        delta = end - start
        distance = round(1000 * sum(float(rows[valid[v]][13]) for v in keys))
        width = float(row[15] or 0)
        ratio = abs(delta - distance) / max(1, distance)
        match = abs(delta - distance) <= max(20, distance * 0.12)
        groups.append(
            dict(
                name=name,
                city=row[3],
                agency=row[18],
                asOf=row[20],
                code=row[1],
                start=round(start, 3),
                end=round(end, 3),
                reverse=bool(b[k] < a[k]),
                offsets=[round(da[k], 1), round(db[k], 1)],
                type=row[16],
                official=row[17] == "Y",
                width=width,
                general=float(row[14]) if row[14] else None,
                records=len(keys),
                metres=distance,
                match=bool(match),
                gap=round(ratio * 100, 2),
            )
        )
    groups.sort(key=lambda r: (r["start"], r["end"], r["city"], r["name"], r["type"]))
    # Merge accepted station intervals. This is coverage of a comparison,
    # not a claim that every road along those intervals is the same width.
    far = 0
    union = 0
    for g in groups:
        if g["match"]:
            union += max(0, g["end"] - max(g["start"], far))
            far = max(far, g["end"])
    return dict(
        rows=len(rows),
        located=len(valid),
        limit=LIMIT,
        candidates=len(eligible),
        groups=groups,
        accepted=sum(g["match"] for g in groups),
        compared=round(union, 2),
    )


def select(survey, roads, total):
    profiles = []

    def span(town, names, ids, mode):
        chosen = [
            i
            for i, g in enumerate(survey["groups"])
            if g["city"] == town and g["name"] in names and g["match"]
        ]
        assert len(chosen) == len(names)
        src = [survey["groups"][i] for i in chosen]
        assert len(set(r["width"] for r in src)) == 1
        width = src[0]["width"]
        if mode == "track":
            assert src[0]["general"] == width and src[0]["type"] == "자전거우선도로"
        else:
            assert len(chosen) == 2 and all(r["name"][-1] in "LR" for r in src)
            assert any(r["type"] == "자전거전용차로" for r in src)
        for j, r in enumerate(roads):
            if r[1] not in ids:
                continue
            start = max(r[0], *(g["start"] for g in src))
            end = min(roads[j + 1][0] if j + 1 < len(roads) else total, *(g["end"] for g in src))
            if end <= start:
                continue
            if mode == "track":
                assert r[3] == "track" and r[4] is None and r[5] == "concrete"
            elif mode == "pass":
                assert r[2] == "이화령로" and r[3] == "tertiary"
            else:
                assert r[2] == "새재로" and r[9][0:2] == [1, 1]
            if profiles and profiles[-1]["sources"] == chosen and profiles[-1]["end"] == start:
                profiles[-1]["end"] = end
            else:
                profiles.append(dict(start=start, end=end, width=width, mode=mode, sources=chosen))

    # Keep map-tagged widths, conflicting parallel roads and road bridges
    # intact. Do not extrapolate into the side street past Gakseo village.
    span("문경시", ["이화령로1L", "이화령로1R"], {707598504, 707598505, 329416882}, "pass")
    for number in ("1", "2"):
        span("문경시", ["새재로" + number + "L", "새재로" + number + "R"], {944041291}, "paint")
    span("창녕군", ["개비리임도"], {417990090}, "track")
    assert len(profiles) == 4 and all(l["end"] <= r["start"] for l, r in zip(profiles, profiles[1:]))
    survey.update(profiles=profiles, applied=round(sum(r["end"] - r["start"] for r in profiles), 3))


def main():
    file = out / "route.json"
    route = json.loads(file.read_bytes())
    roads = json.loads((out / "roads.json").read_bytes())
    survey = records(np.array(route["points"]))
    select(survey, roads, route["stations"][-1]["at"])
    route["bikeRoads"] = survey
    print("Municipal widths", len(survey["groups"]), {k: v for k, v in survey.items() if k != "groups"})
    file.write_text(json.dumps(route, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


if __name__ == "__main__":
    main()
