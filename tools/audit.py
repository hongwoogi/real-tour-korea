"""Compare every 5 m of the rendered road to mapped ways and published GPX.
The GPX remains local and is not used in route generation or redistributed.
"""

import sys, json, gzip
from pathlib import Path
from xml.etree import ElementTree
from pyproj import Geod
import shapely as sh
import numpy as np
from itineraries import itineraries
from route import project, origin, out, cache


def edges(lines):
    # Small bounding boxes keep nearest-neighbour queries local on long ways.
    points, ids = sh.get_coordinates(lines, return_index=True)
    keep = np.flatnonzero(ids[:-1] == ids[1:])
    segments = sh.linestrings(np.stack([points[keep], points[keep + 1]], axis=1))
    return sh.STRtree(segments)


def nearest(points, index):
    idx = index.nearest(points)
    return sh.distance(points, index.geometries[idx])


def stats(d):
    return dict(
        median=round(float(np.median(d)), 2),
        p95=round(float(np.percentile(d, 95)), 2),
        max=round(float(np.max(d)), 2),
        within=[round(100 * float(np.mean(d <= m)), 3) for m in (3, 5, 10, 20, 30, 50, 100)],
    )


def spans(dist, metres, limit, merge=30):
    ids = np.flatnonzero(dist > limit)
    if not len(ids):
        return []
    groups = np.split(ids, np.where(np.diff(metres[ids]) > merge)[0] + 1)
    return [
        (int(metres[i[0]]), int(metres[i[-1]]), int(round(dist[i].max())), int(metres[i[dist[i].argmax()]]))
        for i in groups
    ]


def projected(path):
    a, b = project.transform(*np.asarray(path).T)
    return sh.LineString(np.column_stack([a - origin[0], origin[1] - b]))


def gps(path):
    # The Platoon download also has two short access routes. Only the first,
    # end-to-end track is comparable to the national route.
    trk = ElementTree.parse(path).find(".//{*}trk")
    pts = trk.findall(".//{*}trkpt")
    xy = projected([(float(p.get("lon")), float(p.get("lat"))) for p in pts])
    h = [float(p.findtext("{*}ele", "nan")) for p in pts]
    return xy, np.array(h)


def geodesy(data):
    """Check projection scale and the independent effect of slope. Keep all
    OSM corners and 10 m profile knots, even on tight bends or short ramps."""
    geod = Geod(ellps="GRS80")
    q = np.asarray(data["points"], dtype=float)
    d = np.r_[0, np.linalg.norm(np.diff(q, axis=0), axis=1).cumsum()]
    h = np.asarray(data["profile"], dtype=float) * 0.01
    at = np.arange(len(h)) * data["step"]
    t = np.unique(np.r_[d, at[at < d[-1]]])
    e = np.interp(t, d, q[:, 0]) + origin[0]
    n = origin[1] - np.interp(t, d, q[:, 1])
    lon, lat = project.transform(e, n, direction="INVERSE")
    _, _, flat = geod.inv(lon[:-1], lat[:-1], lon[1:], lat[1:])
    dy = np.diff(np.interp(t, at, h))
    slope = np.hypot(np.diff(t), dy)
    measured = np.hypot(flat, dy)
    metrics = {
        "geodesic": round(float(flat.sum()), 2),
        "projected3D": round(float(slope.sum()), 2),
        "geodesic3D": round(float(measured.sum()), 2),
    }
    print("Distance in metres", metrics)
    return metrics


def through_line(lines, stations, k):
    # Only measure a continuous line that comes close to BOTH end markers.
    # Never add parallel banks or branches together to create a route length.
    boundaries = (0, 1, 4, 11, 16, 26)
    a, b = (sh.Point(stations[n]["pos"]) for n in boundaries[k : k + 2])
    matches = [g for g in lines if max(g.distance(a), g.distance(b)) < 35]
    if len(matches) != 1:
        return None
    g = matches[0]
    return {
        "metres": round(abs(g.project(a) - g.project(b)), 2),
        "startOffset": round(g.distance(a), 2),
        "endOffset": round(g.distance(b), 2),
    }


def regular(path, step=5):
    # Equal distance weights even when the source changes logging frequency.
    p = sh.get_coordinates(path)
    d = np.r_[0, np.linalg.norm(np.diff(p, axis=0), axis=1).cumsum()]
    s = np.r_[np.arange(0, d[-1], step), d[-1]]
    return sh.points(np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1]))


def reference(path, stations, game, portal):
    pins = [sh.Point(stations[i]["pos"]) for i in (0, 1, 4, 11, 16, 26)]
    positions = sh.line_locate_point(path, pins)
    offsets = sh.distance(path, pins)
    legs = [
        round(float(b - a), 2) if a < b and max(offsets[i : i + 2]) <= 35 else None
        for i, (a, b) in enumerate(zip(positions, positions[1:]))
    ]
    samples = regular(path)
    to_portal = nearest(samples, portal)
    return dict(
        metres=round(path.length, 2),
        vertices=sh.get_num_coordinates(path).item(),
        reverse=stats(nearest(samples, game)),
        samples=len(samples),
        parts=legs,
        markerOffsets=np.round(offsets, 2).tolist(),
        portalWithin10cm=round(100 * float(np.mean(to_portal <= 0.1)), 3),
        portal95=round(float(np.percentile(to_portal, 95)), 3),
    )


def safety_sample(sources, stations):
    """Compare the public 100-record preview with the displayed course map.
    Match ordered vertices in projected metres after undoing Web Mercator.
    Comparing each point on a polyline avoids confusing a reused geometry
    with a separate field observation. Do not publish the preview geometry.
    """
    import csv
    from pyproj import Transformer
    from official import download_sample

    path = download_sample()
    csv.field_size_limit(12_000_000)
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = [
            r for r in csv.DictReader(f) if r["USE_YN"] == "Y" and r["ROAD_SN"] in ("1", "2", "3", "4", "5")
        ]
    from_map = Transformer.from_crs(3857, 5179, always_xy=True)
    counts = []
    matched = vertices = total = 0
    worst = 0
    through = []
    for idx, course in enumerate(sources):
        entries = [r for r in rows if r["ROAD_SN"] == str(idx + 1)]
        free = set(range(len(course)))
        parts = []
        for row in entries:
            coordinates = sh.get_coordinates(sh.from_wkt(row["GEOM"]))
            x, y = from_map.transform(*coordinates.T)
            coords = np.column_stack((x - origin[0], origin[1] - y))
            parts.append(sh.LineString(coords))
            total += len(coords)
            candidates = []
            for k in free:
                target = sh.get_coordinates(course[k])
                if coords.shape == target.shape:
                    error = np.linalg.norm(coords - target, axis=1)
                    candidates.append((float(error.max()), k))
            if candidates and min(candidates)[0] <= 0.01:
                peak, k = min(candidates)
                free.remove(k)
                worst = max(worst, peak)
                matched += 1
                vertices += len(coords)
        counts.append(len(parts))
        leg = through_line(parts, stations, idx)
        through.append(leg["metres"] if leg else None)
    return dict(
        lines=len(rows),
        vertices=total,
        counts=counts,
        matched=matched,
        matchedVertices=vertices,
        maxMatchedMm=round(1000 * worst, 2),
        portalLines=sum(map(len, sources)),
        parts=through,
    )


def vertical(path, elevations, game, y):
    return np.abs(height_deltas(path, elevations, game, y)[:, 3])


def height_deltas(path, elevations, game, y):
    # Compare each original GPX vertex near the route once. Interpolating a
    # long GPX chord instead of using the recorded vertices can cut a hillside.
    pts = sh.points(sh.get_coordinates(path))
    idx = game.nearest(pts)
    seg = game.geometries[idx]
    offset = sh.distance(seg, pts)
    close = (offset <= 18) & np.isfinite(elevations)
    part = sh.line_locate_point(seg, pts, normalized=True)
    estimate = y[idx] * (1 - part) + y[idx + 1] * part
    return np.column_stack((idx + part, offset, elevations, estimate - elevations))[close]


def height_audit(bikem, sprocketry, game, y, stations):
    from scipy.spatial import cKDTree

    records = []
    ridy = [gps(cache / f"ridy-{n}.gpx") for n in (17, 599, 19, 20, 22)]
    for group in [[bikem], [sprocketry], ridy]:
        values = np.concatenate([height_deltas(path, h, game, y) for path, h in group])
        errors = np.abs(values[:, 3])
        ranked = []
        for j in np.argsort(-errors, kind="stable"):
            edge, offset, alt, diff = values[j]
            m = float(np.interp(edge, np.arange(len(stations)), stations))
            if any(abs(p["at"] - m) < 500 for p in ranked):
                continue
            ranked.append(
                dict(
                    at=round(m, 2),
                    offset=round(float(offset), 2),
                    gpx=round(float(alt), 2),
                    model=round(float(alt + diff), 2),
                    delta=round(float(diff), 2),
                )
            )
            if len(ranked) == 3:
                break
        records.append(dict(**height_summary(errors), over15=int((errors > 15).sum()), ranked=ranked))
    # A mutual nearest pair can appear only once. Compare the two files
    # directly, without projecting either one onto the model.
    a, b = bikem
    c, d = sprocketry
    left, right = map(sh.get_coordinates, [a, c])
    dist, idx = cKDTree(right).query(left)
    _, back = cKDTree(left).query(right)
    valid = (back[idx] == np.arange(len(left))) & (dist <= 1) & np.isfinite(b) & np.isfinite(d[idx])
    # Compare at millimetre precision. 30 cm exactly is on the inclusive
    # boundary and can otherwise round just above it in floating point.
    matches = np.abs(np.rint(b[valid] * 1000) - np.rint(d[idx[valid]] * 1000))
    return dict(records=records, pairs=len(matches), close=int((matches <= 300).sum()))


def height_summary(errors):
    return (
        dict(
            n=len(errors),
            mean=round(float(errors.mean()), 2),
            p95=round(float(np.percentile(errors, 95)), 2),
        )
        if len(errors)
        else None
    )


def joined_han(lines, stations):
    """All simple routes between the two anchors, via the southern stamps.
    Join identical endpoints only. Do not snap to nearby roads, add closed
    side loops, or sum two alternative banks for a single leg.
    """
    from collections import defaultdict

    graph = defaultdict(list)
    for line in lines:
        a, b = line.coords[0], line.coords[-1]
        if a == b:
            continue
        graph[a].append(line)
        graph[b].append(sh.reverse(line))
    pins = sh.points([s["pos"] for s in stations[1:5]])
    routes = []

    def visit(chain, used):
        last = chain[-1]
        tail = last.coords[-1]
        if last.distance(pins[-1]) <= 35:
            coords = [chain[0].coords[0]]
            for line in chain:
                coords.extend(list(line.coords)[1:])
            path = sh.LineString(coords)
            d = sh.line_locate_point(path, pins)
            if max(sh.distance(path, pins)) <= 35 and min(np.diff(d)) > 0:
                routes.append(dict(pieces=len(chain), metres=round(float(d[-1] - d[0]), 2)))
            return
        for line in graph[tail]:
            if line.coords[-1] not in used:
                visit([*chain, line], used | {line.coords[-1]})

    for head, parts in graph.items():
        for line in parts:
            if line.distance(pins[0]) <= 35:
                visit([line], {head, line.coords[-1]})
    return sorted(routes, key=lambda p: p["metres"])


def chungju_gap(lines, stations, axis, m, dist):
    # The portal has no southern continuation to Tangeumdae. Measure the
    # game's mainline beyond the final matched endpoint, not the air gap.
    a, b = (stations[i]["at"] for i in (10, 11))
    ends = sh.points([line.coords[i] for line in lines for i in (0, -1)])
    s = sh.line_locate_point(axis, ends)
    match = (s >= a) & (s <= b) & (sh.distance(axis, ends) <= 35)
    at = float(s[match].max())
    mask = (m >= at) & (m <= b)
    return dict(
        start=round(at, 2),
        end=b,
        metres=round(b - at, 2),
        samples=int(mask.sum()),
        within10={
            name: round(float(100 * np.mean(dist[name][mask] <= 10)), 2)
            for name in ("bikem", "platoon", "sprocketry", "official", "majority")
        },
    )


def ridy_files(stations, game, portal, y):
    """These five GPX files are separate route cards, not one track.
    Keep endpoint gaps explicit and never add a synthetic connecting line.
    """
    from route import xy

    marks = {
        name: sh.Point(xy(lon, lat))
        for name, lon, lat in json.loads((cache / "booths-2.json").read_text(encoding="utf8"))
    }
    paths = []
    errors = []
    lengths = []
    parts = []
    prev = None
    for code, label in zip((17, 599, 19, 20, 22), (206, 545, 1299, 988, 3012)):
        path, elevations = gps(cache / f"ridy-{code}.gpx")
        pts = regular(path)
        mapped = nearest(pts, portal)
        to_game = nearest(pts, game)
        delta = vertical(path, elevations, game, y)
        first = sh.Point(path.coords[0])
        last = sh.Point(path.coords[-1])
        lengths.append(float(path.length))
        parts.append(
            dict(
                course=code,
                advertised=label,
                metres=round(path.length, 2),
                vertices=len(path.coords),
                samples=len(pts),
                gap=round(prev.distance(first), 2) if prev is not None else None,
                portal10=round(float(100 * np.mean(mapped <= 10)), 2),
                portalMax=round(float(mapped.max()), 2),
                game10=round(float(100 * np.mean(to_game <= 10)), 2),
                height=height_summary(delta),
            )
        )
        paths.append(path)
        errors.append(delta)
        prev = last

    def marker(index, st):
        return round(paths[index].distance(sh.Point(stations[st]["pos"])), 2)

    return dict(
        parts=parts,
        metres=round(sum(lengths), 2),
        height=height_summary(np.concatenate(errors)),
        ttukseom=round(paths[1].distance(marks["뚝섬전망콤플렉스인증센터"]), 2),
        gwangnaru=marker(1, 3),
        tangeum=marker(2, 11),
        dam=round(sh.Point(paths[2].coords[-1]).distance(marks["충주댐인증센터"]), 2),
    )


def hogye_comparison(nodes, ways, shape, steps, sources, tracks, extra):
    """Measure the two OSM alternatives independently between shared nodes.
    The terrain profile and the visual offsets do not enter either distance.
    """
    old = [
        943640482,
        706840010,
        561658208,
        706840011,
        706840012,
        706840016,
        438530682,
        943640479,
        943640478,
        438530681,
        707473979,
        943640477,
    ]
    path = [8737165498]
    for wid in old:
        branch = ways[wid][0]
        if path[-1] == branch[-1]:
            branch = branch[::-1]
        assert path[-1] == branch[0]
        path.extend(branch[1:])
    assert path[-1] == 4362692861
    start, end = [
        np.where((shape == np.array(nodes[n])).all(axis=1))[0].item() for n in (path[0], path[-1])
    ]
    assert start < end
    names = dict(official=edges(sources[3]))
    names.update({k: edges([v]) for k, v in tracks.items()})
    names["gpsroute"] = edges([extra])

    def check(coordinates):
        line = sh.LineString(coordinates)
        points = sh.line_interpolate_point(line, np.arange(0, line.length, 5))
        checks = {k: stats(nearest(points, index)) for k, index in names.items()}
        return dict(metres=round(float(line.length), 3), samples=len(points), checks=checks)

    return dict(
        start=round(float(steps[start]), 3),
        end=round(float(steps[end]), 3),
        former=check([nodes[n] for n in path]),
        current=check(shape[start : end + 1]),
    )


def fork_evidence(m, points, dist, sources, tracks, extra):
    """Measure between shared anchors rather than subtracting whole tracks.
    The comparison line for each leg must actually connect its two anchors.
    In particular the Namhangang map has a break and is not suitable here.
    """
    result = []
    probes = (
        ("wontong", 225830),
        ("hogye", 272650),
        ("nakdan", 333640),
        ("dalseong", 426360),
        ("musim", 456450),
        ("sinjeon", 498865),
        ("susan", 543581),
    )
    close = (dist["all"] <= 5) & (dist["official"] <= 5)
    for key, focus in probes:
        left, right = (225017, 225998) if key == "wontong" else (focus, focus)
        start = int(np.flatnonzero(close & (m < left))[-1])
        end = int(np.flatnonzero(close & (m > right))[0])
        pair = points[[start, end]]
        # The portal includes a downstream branch. Require a single source
        # linestring near both points, not a straight segment across a gap.
        lines = [
            line
            for line in sources[3 if key in ("wontong", "hogye") else 4]
            if max(sh.distance(pair, line)) <= 5
        ]
        if len(lines) != 1:
            raise ValueError("Ambiguous map line at " + key)
        links = {}
        error = 0.0
        for name, line in [("official", lines[0]), *tracks.items()]:
            a, b = sh.line_locate_point(line, pair)
            gap = float(max(sh.distance(pair, line)))
            if gap > 5 or (name != "official" and a >= b):
                raise ValueError("Wrong track direction or anchor at " + key)
            links[name] = round(float(abs(b - a)), 2)
            error = max(error, gap)
        result.append(
            dict(
                key=key,
                focus=focus,
                start=int(m[start]),
                end=int(m[end]),
                error=round(error, 2),
                metres=links,
            )
        )

    # The alignment near Wontonggyo is broken by a short bicycle=no link
    # in the OSM graph. Measure that edge directly, not the full trunk way.
    import pickle

    with gzip.open(cache / "network.pkl.gz", "rb") as f:
        nodes, ways = pickle.load(f)
    ids, tags, _ = ways[56023768]
    from wontong import ENDS, LINK

    a, b = ENDS
    assert tags["bicycle"] == "no" and ids.index(b) == ids.index(a) + 1
    blocked = sh.LineString([nodes[a], nodes[b]])
    side = sh.LineString([nodes[i] for i in ways[LINK][0]])
    adjacent = sh.LineString([nodes[i] for i in ids])
    previous = sh.LineString([nodes[i] for i in ways[1210262673][0]])
    road = json.loads((out / "roads.json").read_bytes())
    index = next(k for k, p in enumerate(road) if p[1] == LINK)
    lo, hi = road[index][0], road[index + 1][0]
    use = (m >= lo) & (m <= hi)
    assert use.sum() >= 24 and abs(hi - lo - side.length) < 0.01
    alignment = {
        k: round(float(dist[k][use].max()), 2)
        for k in ("official", "bikem", "platoon", "sprocketry", "gpsroute")
    }
    shape = np.asarray(json.loads((out / "route.json").read_bytes())["points"])
    steps = np.r_[0, np.linalg.norm(np.diff(shape, axis=0), axis=1).cumsum()]
    anchors = [
        np.where((shape == np.array(p)).all(axis=1))[0].item()
        for p in (previous.coords[0], previous.coords[-1])
    ]
    replacement = abs(float(steps[anchors[0]] - steps[anchors[1]]))
    report = dict(
        way=56023768,
        start=a,
        end=b,
        metres=round(blocked.length, 2),
        margin=[lo, hi],
        separation=round(side.distance(adjacent), 2),
        samples=int(use.sum()),
        maximum=alignment,
        former=round(previous.length, 2),
        replacement=round(replacement, 2),
    )
    return dict(
        pairs=result,
        access=report,
        hogye=hogye_comparison(nodes, ways, shape, steps, sources, tracks, extra),
    )


def registry(stations):
    # No coordinates are present in this inventory. Join only by a unique
    # centre name and river. Never move a stamp to the administrative address.
    import csv
    from rebuild import pinned_download

    src = pinned_download(
        "kwater-20260914.csv",
        "https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000007670542&fileDetailSn=1",
        "https://www.data.go.kr/data/15006196/fileData.do",
    )
    with src.open(encoding="cp949", newline="") as stream:
        records = list(csv.reader(stream))[1:]
    keep = {
        "아라 종주자전거길",
        "한강 종주자전거길",
        "새재 종주자전거길",
        "낙동강 종주자전거길",
        "오천자전거길",
    }

    def canonical(label):
        return "".join(label.split()).replace("낙동강하굿둑", "낙동강하구둑")

    indexed = {}
    for uid, river, name, addr, _, _, kind in records:
        if river not in keep:
            continue
        key = canonical(name)
        if key in indexed:
            raise ValueError("Ambiguous K-water stamp " + key)
        if kind not in ("유인", "무인"):
            raise ValueError(kind)
        indexed[key] = dict(id=int(uid), course=river, name=name, address=addr, kind=kind)
    aligned = [indexed.get(canonical(s["name"])) for s in stations]
    missing = [s["name"] for s, e in zip(stations, aligned) if e is None]
    if missing != ["팔당대교"]:
        raise ValueError("Review stamp list " + str(missing))
    return dict(total=len(records), matched=sum(bool(e) for e in aligned), entries=aligned)


def fourth_source(filename, axis, m, dist, spots):
    # Out-of-sample check. None of these lines, points or flags are used to
    # generate the journey or to choose between branches of the road network.
    tree = ElementTree.parse(filename)
    points = tree.findall("{*}wpt")
    pin = sh.points(
        sh.get_coordinates(projected([(float(p.get("lon")), float(p.get("lat"))) for p in points]))
    )
    d = sh.distance(pin, axis)
    markers = {p.findtext("{*}name").split()[0]: round(float(gap), 2) for p, gap in zip(points, d)}
    max_step = np.linalg.norm(np.diff(sh.get_coordinates(axis), axis=0), axis=1).max()
    review = []
    for a, b, _, at in spots:
        region = dist["gpsroute"][(m >= a) & (m <= b)]
        review.append(
            dict(
                station=at,
                n=len(region),
                min=round(float(region.min()), 2),
                max=round(float(region.max()), 2),
                within10=round(float(np.mean(region <= 10) * 100), 2),
            )
        )
    return dict(
        markers=len(pin),
        north=markers["뚝섬"],
        south=markers["광나루"],
        spaced=round(float(max_step), 2),
        intervals=review,
        unresolved=spans(dist["oneOfFour"], m, 30, 85),
    )


def pack_offsets(measured):
    # Retain the map classification on both sides of 10 m and 30 m. A
    # 10.03 m offset rounded down to 10.0 m would incorrectly appear green.
    packed = np.clip(np.rint(measured * 10), 0, 65535).astype("<u2")
    for boundary in (10, 30):
        packed[(measured > boundary) & (packed == boundary * 10)] += 1
    return packed


def inspect(trace, bikem, platoon, sprocketry):
    m, x, z, y, w, typ, code = np.fromfile(trace, dtype="<f8").reshape(-1, 7).T
    data = json.loads((out / "route.json").read_text(encoding="utf8"))
    ways = json.loads((out / "roads.json").read_text(encoding="utf8"))
    points = sh.points(x, z)
    sources = [
        [projected(a) for a in json.loads((cache / f"course-{i}.json").read_text())] for i in range(1, 6)
    ]
    official = [line for group in sources for line in group]
    bike, ele = gps(bikem)
    ride, _ = gps(platoon)
    trunk, trunk_elevations = gps(sprocketry)
    fourth_file = cache / "kukto-jongju.gpx"
    extra, _ = gps(fourth_file)
    columns = ["osm", "bikem", "platoon", "official", "sprocketry", "gpsroute"]
    portal = edges(official)
    trace_xy = sh.LineString(np.column_stack([x, z]))
    game = edges([trace_xy])
    # Neither the plaza approach nor the modelled right-hand connection
    # should be treated as OSM evidence in the comparison matrix.
    split = next(i for i, p in enumerate(ways) if p[1] < 0)
    raw = np.array(data["points"])
    d = np.r_[0, np.linalg.norm(np.diff(raw, axis=0), axis=1).cumsum()]
    start, end = [np.argmin(np.abs(d - ways[i][0])) for i in (split, split + 1)]
    original = sh.MultiLineString([raw[1 : start + 1], raw[end:]])
    assert abs(m[-1] - sh.length(sh.LineString(data["points"]))) < 0.01
    assert np.allclose(np.diff(m)[:-1], 5)
    # OSM is the input, therefore this is an internal geometry integrity check.
    # The Published guide lengths never enter these spatial calculations.
    dist = {
        "osm": nearest(points, edges(original.geoms)),
        "bikem": nearest(points, edges([bike])),
        "platoon": nearest(points, edges([ride])),
        "official": nearest(points, portal),
        "sprocketry": nearest(points, edges([trunk])),
        "gpsroute": nearest(points, edges([extra])),
    }
    dist["either"] = np.minimum(dist["bikem"], dist["platoon"])
    dist["both"] = np.maximum(dist["bikem"], dist["platoon"])
    # Some of these use OSM or reuse the government geometry. Agreement
    # measures proximity to other itineraries, not independent ground truth.
    dist["any"], dist["majority"], dist["all"] = np.sort(
        np.stack([dist[k] for k in ("bikem", "platoon", "sprocketry")]), axis=0
    )
    groups = ("oneOfFour", "twoOfFour", "threeOfFour", "fourOfFour")
    dist.update(
        zip(
            groups,
            np.sort(np.stack([dist[k] for k in ("bikem", "platoon", "sprocketry", "gpsroute")]), axis=0),
        )
    )
    summary = {k: stats(v) for k, v in dist.items()}
    # Also check the actual lateral riding line in its own right. Its agreement
    # with the source GPXs can differ from that of the road centreline.
    wx, wz, lateral = np.fromfile(str(trace) + ".rider", dtype="<f8").reshape(-1, 3).T
    assert len(wx) == len(m) and np.all(np.abs(lateral) < w - 0.299)
    wheels = sh.points(wx, wz)
    wheel_offsets = [nearest(wheels, edges([line])) for line in (bike, ride, trunk)]
    extra_wheel = nearest(wheels, edges([extra]))
    official_wheel = nearest(wheels, portal)
    wheel_packed = np.column_stack(
        [
            nearest(wheels, edges(original.geoms)),
            wheel_offsets[0],
            wheel_offsets[1],
            official_wheel,
            wheel_offsets[2],
            extra_wheel,
        ]
    )
    wheel_packed = pack_offsets(wheel_packed)
    (out / "rider.bin").write_bytes(gzip.compress(wheel_packed.tobytes(), mtime=0))
    gps_offsets = np.sort(wheel_offsets, axis=0)
    rider = {
        "any": stats(gps_offsets[0]),
        "majority": stats(gps_offsets[1]),
        "all": stats(gps_offsets[2]),
        "official": stats(official_wheel),
        "minEdge": round(float(np.min(w - np.abs(lateral))), 3),
        "path": round(float(np.hypot(np.diff(wx), np.diff(wz)).sum()), 2),
    }
    rider.update(zip(groups, map(stats, np.sort(wheel_offsets + [extra_wheel], axis=0))))
    rider["gpsroute"] = stats(extra_wheel)
    for label, val in summary.items():
        print(label, val, flush=True)
    # Quantized, georeferenced deviations only. No third-party track coordinates.
    packed = np.column_stack([dist[k] for k in columns])
    packed = pack_offsets(packed)
    (out / "deviations.bin").write_bytes(gzip.compress(packed.tobytes(), mtime=0))
    np.savez(cache / (Path(trace).stem + "-audit.npz"), chainage=m, **dist)
    checks = [reference(path, data["stations"], game, portal) for path in (bike, ride, trunk, extra)]
    height = height_summary(vertical(bike, ele, game, y))
    elevation_checks = height_audit((bike, ele), (trunk, trunk_elevations), game, y, m)
    print("Elevation", height, "reverse", checks, flush=True)
    stations = data["stations"]
    offsets = []
    station_checks = json.loads((cache / "station-checks.json").read_text(encoding="utf8"))
    positions = json.loads(Path(str(trace) + ".stations.json").read_text(encoding="utf8"))
    for st, pins, (at, px, pz) in zip(stations, station_checks, positions, strict=True):
        assert at == st["at"], "Re-run tools/trace.mjs after changing the route"
        q = sh.Point(st["pos"])
        assert q.distance(sh.Point(pins[pins["reference"]])) < 0.1
        stamp = sh.Point(px, pz)
        pins["pickup"] = [px, pz]
        offsets.append(round(q.distance(stamp), 1))
        pins["offsets"] = {
            k: round(sh.Point(pins[k]).distance(stamp), 1) for k in ("mois", "bike", "osm") if k in pins
        }
        pins["shift"] = round(sh.Point(pins["mois"]).distance(sh.Point(pins["bike"])), 1)
        pins["gpx"] = [round(q.distance(track), 1) for track in (bike, ride, trunk, extra)]
        # Keep the comparison distances, not a new copy of the provider's map.
        for k in ("mois", "bike"):
            del pins[k]
    print("Tags to stamps", offsets)
    sections = []
    starts = [0] + [stations[k]["at"] for k in (1, 4, 11, 16, 26)]
    for i, guide in enumerate([21, 56, 132, 100, 324]):
        a, b = starts[i], starts[i + 1]
        mask = (m >= a) & (m < b if i != 4 else m <= b)
        pct = {name: round(float(np.mean(dist[name][mask] <= 10) * 100), 2) for name in dist}
        sections.append(
            dict(
                start=a,
                end=b,
                guide=guide,
                metres=round(b - a, 2),
                within10=pct,
                continuous=through_line(sources[i], stations, i),
            )
        )
        print(stations[[0, 1, 4, 11, 16][i]]["name"], sections[-1])
    spots = sorted(spans(dist["any"], m, 30, 85), key=lambda s: -s[2])
    for key in ("any", "majority", "official", "osm"):
        print(key, "largest differences", sorted(spans(dist[key], m, 10, 180), key=lambda s: -s[2])[:10])
    lengths = np.diff(np.array([way[0] for way in ways] + [m[-1]]))
    coverage = {
        key: round(sum(float(d) for way, d in zip(ways, lengths) if way[i]), 1)
        for key, i in [("taggedWidth", 4), ("taggedSurface", 5), ("relation", 8)]
    }
    profiles = json.loads((out / "ways.json").read_text(encoding="utf8"))
    rides = {1: 0, 2: 0}
    for rec, nxt in zip(profiles, profiles[1:]):
        if len(rec) > 8 and rec[8]:
            rides[abs(rec[8])] += nxt[0] - rec[0]
    rider.update(
        lane=round(rides[1], 2),
        track=round(rides[2], 2),
        noFoot=round(sum(d for rec, d in zip(ways, lengths) if rec[9][4]), 2),
    )
    print("Rider placement", rider)
    continuity = dict(
        han=joined_han(sources[1], stations),
        chungju=chungju_gap(sources[2], stations, sh.LineString(data["points"]), m, dist),
    )
    ridy = ridy_files(stations, game, portal, y)
    paths = dict(bikem=bike, platoon=ride, sprocketry=trunk)
    forks = fork_evidence(m, points, dist, sources, paths, extra)
    continuity["itineraries"] = itineraries(sources, stations, paths, sh.LineString(data["points"]))
    fourth = fourth_source(fourth_file, extra, m, dist, spots)
    from guide_legs import pieces

    diagrams = pieces(data, sources, [bike, ride, trunk, extra])
    from link_review import review

    roads_check = review(data, profiles, ways, m, x, z, dist, [bike, ride, trunk, extra])
    report = dict(
        roadCheck=roads_check,
        diagrams=diagrams,
        registry=registry(stations),
        fourth=fourth,
        forks=forks,
        continuity=continuity,
        ridy=ridy,
        rider=rider,
        columns=columns,
        samples=len(m),
        step=5,
        length=float(m[-1]),
        smoothed=round(trace_xy.length, 2),
        projectionOrigin=origin,
        geometry=geodesy(data),
        safety=safety_sample(sources, stations),
        summary=summary,
        checks=checks,
        height=height,
        profiles=elevation_checks,
        sections=sections,
        stationOffsets=offsets,
        stationChecks=station_checks,
        coverage=coverage,
        spots=spots,
        limits=[3, 5, 10, 20, 30, 50, 100],
    )
    (out / "audit.json").write_text(
        json.dumps(report, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print("Rendered horizontal length", report["smoothed"], "m. Coverage", coverage)
    print("5 m samples", len(m), "review segments", len(spots))


if __name__ == "__main__":
    inspect(
        *(
            sys.argv[1:]
            or [
                cache / "rendered.f64",
                cache / "bikem.gpx",
                cache / "platoon.gpx",
                cache / "sprocketry.gpx",
            ]
        )
    )
