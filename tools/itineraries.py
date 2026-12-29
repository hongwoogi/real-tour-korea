"""Measure end-to-end alternatives in the published portal linework.

Do not use the game's chainage, chosen OSM ways, or nominal lengths for
any portion of these sums. A short GPX connection is necessary at Chungju.
Only scalar measurements are exported.
"""

from collections import defaultdict

import numpy as np
import shapely as sh
from shapely.ops import substring

from checkpoints import pins


def paths(lines, start, finish):
    """All simple paths between exact vertices in the portal.

    An individually digitised line is a distinct edge. Closed service loops
    and dead ends are not through journeys. Never snap nearby parallel ways.
    """
    graph = defaultdict(list)
    for line in lines:
        a, b = line.coords[0], line.coords[-1]
        if a == b:
            continue
        graph[a].append(line)
        graph[b].append(sh.reverse(line))

    def visit(at, used, parts):
        if at == finish:
            yield sh.LineString([start] + [c for edge in parts for c in list(edge.coords)[1:]])
        else:
            for edge in graph[at]:
                end = edge.coords[-1]
                if end not in used:
                    yield from visit(end, used | {end}, parts + [edge])

    yield from visit(start, {start}, [])


def nearest_end(lines, pin):
    return min(
        (line.coords[i] for line in lines for i in (0, -1)), key=lambda xy: pin.distance(sh.Point(xy))
    )


def itineraries(sources, stations, tracks, axis):
    # Portal and public marker positions constrain the branch and order.
    # Do not require an exact hit at a rounded marker or at a game-only stop.
    markers = pins()
    q = [sh.Point(st["pos"]) for st in stations]
    a = nearest_end(sources[0], q[0])
    b = nearest_end(sources[2], q[11])
    (passroad,) = sources[3]
    if q[11].distance(sh.Point(passroad.coords[-1])) < q[11].distance(sh.Point(passroad.coords[0])):
        passroad = sh.reverse(passroad)
    c, d = map(sh.Point, [passroad.coords[0], passroad.coords[-1]])
    (river,) = [l for l in sources[4] if l.distance(d) < 35 and l.distance(q[-1]) < 35]
    if river.project(d) >= river.project(q[-1]):
        raise ValueError("Check river direction")
    # The Saejae polyline passes the Sangju marker and returns along
    # part of the next course. Clip each line at the same marker.
    entry = passroad.project(q[16])
    main = substring(river, river.project(q[16]), river.project(q[-1]))
    gap = passroad.interpolate(entry).distance(sh.Point(main.coords[0]))
    after = entry + main.length
    if (
        max(
            q[0].distance(sources[0][0]),
            q[11].distance(c),
            q[16].distance(passroad),
            gap,
            q[16].distance(main),
            q[26].distance(main),
        )
        > 35
    ):
        raise ValueError("Review route terminals")

    # Use GPX pieces only between the two specific line ends. No chord or
    # surrogate legs. Report even the gaps we omit at joins.
    links = {}
    for key, track in tracks.items():
        entry, exit = sh.line_locate_point(track, [sh.Point(b), c])
        gaps = sh.distance(track, [sh.Point(b), c])
        usable = bool(exit > entry and max(gaps) <= 35)
        links[key] = dict(
            metres=round(float(exit - entry), 2) if usable else None, gaps=np.round(gaps, 2).tolist()
        )
    lengths = [p["metres"] for p in links.values() if p["metres"] is not None]
    if not lengths:
        raise ValueError("Missing Chungju GPX continuation")

    branches = {"south": "광나루자전거공원", "north": "뚝섬전망콤플렉스"}
    first = {k: [] for k in branches}
    for line in paths(sum(sources[:3], []), a, b):
        for key, via in branches.items():
            stops = [*q[:3], sh.Point(markers[via]), sh.Point(markers["팔당대교"]), *q[5:11]]
            if max(sh.distance(line, stops)) > 35:
                continue
            at = sh.line_locate_point(line, stops)
            if min(np.diff(at)) <= 0:
                continue
            first[key].append(float(line.length - at[0]))
    options = {}
    for key, segments in first.items():
        if not segments:
            raise ValueError("No portal path via " + key)
        options[key] = dict(
            count=len(segments),
            lower=round(min(segments), 2),
            upper=round(max(segments), 2),
            minTotal=round(min(segments) + after + min(lengths), 2),
            maxTotal=round(max(segments) + after + max(lengths), 2),
        )

    # The second river polyline joins the main line at one end only.
    # It cannot be part of a through path without visiting the junction twice.
    pavilion = sh.Point(markers["영남루"])
    (spur,) = [l for l in sources[4] if l.distance(pavilion) < 35]
    junction = sh.Point(nearest_end([spur], main))
    if main.distance(junction) > 0.01 or main.distance(pavilion) < 35:
        raise ValueError("Review river branch")
    return dict(
        options=options,
        links=links,
        after=round(after, 2),
        join=round(gap, 2),
        split=round(sh.Point(b).distance(c), 2),
        miryang=dict(
            metres=round(spur.length, 2),
            at=round(axis.project(junction), 2),
            junction=round(axis.distance(junction), 2),
            main=round(main.distance(pavilion), 2),
            gpx=[round(t.distance(pavilion), 2) for t in tracks.values()],
        ),
    )
