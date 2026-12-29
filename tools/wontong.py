"""A short game-only right-hand connector by Jungwon-daero, Suanbo.

The two arms of relation 8281515 snap to different vertices of a national
road on which bicycles are prohibited. Do not break that restriction, edit
the source PBF or follow the trunk. The MOIS guide and four published route
comparisons are on the same side of the road. A review of the public street
view (October 2026) also shows the paved margin leading past the bus stop.

Derive the estimated centre from OSM endpoints and the local highway normal.
No street imagery or third-party GPX coordinates enter the generated mesh.
"""

import numpy as np
import shapely as sh

LINK = -1
TRUNK = 56023768
INCOMING = 37387969
OUTGOING = 580957495
ENDS = (436551466, 5559970485)
ANCHORS = (5045517688, 5559970487)


def connect_margin(nodes, ways):
    # Trim only the two endpoint snaps in this local rendering graph. Their
    # original full shapes are still available for the source comparisons.
    first, t1, m1 = ways[INCOMING]
    second, t2, m2 = ways[OUTGOING]
    through, highway, _ = ways[TRUNK]
    a, b = ENDS
    u, v = ANCHORS
    assert (first[-1], second[0]) == ENDS and through[through.index(a) + 1] == b
    assert highway.get("bicycle") == "no" and int(highway["lanes"]) == 2
    assert m1[0][0] == m2[0][0] == 8281515
    assert u in first and v in second and LINK not in ways
    # Do not silently drop any intersecting street if OSM is revised.
    loose = set(first[first.index(u) + 1 : -1] + second[1 : second.index(v)])
    assert not any(loose.intersection(l) for k, (l, _, _) in ways.items() if k not in (INCOMING, OUTGOING))
    start, end = np.asarray(nodes[a]), np.asarray(nodes[b])
    direction = end - start
    gap = np.linalg.norm(direction)
    direction /= gap
    right = np.array([-direction[1], direction[0]])
    assert 22 < gap < 23 and (np.asarray(nodes[u]) - start) @ right > 7
    chain = [u]
    # A two-lane carriageway, shoulder and estimated 3.2 m side road.
    # Follow the curve of the approach and the diverging ramp at its end.
    for i, (forward, outside) in enumerate(
        [(-48.0, 6.9), (-30.0, 5.95), (-12.0, 5.55), (0.0, 5.45), (gap, 5.4), (40.0, 5.4)], 1
    ):
        assert -i not in nodes
        nodes[-i] = np.round(start + direction * forward + right * outside, 2).tolist()
        chain.append(-i)
    chain.append(v)
    spur = sh.LineString([nodes[i] for i in chain])
    trunk = sh.LineString([nodes[i] for i in through])
    # Centreline spacing, not a measured legal clearance.
    separation = spur.distance(trunk)
    if separation < 5.1 or not 120 < spur.length < 130:
        raise ValueError("Review roadside geometry at Wontong")
    ways[INCOMING] = (first[: first.index(u) + 1], t1, m1)
    ways[OUTGOING] = (second[second.index(v) :], t2, m2)
    ways[LINK] = (chain, dict(highway="sidepath", name="원통교 방면 연결 구간", oneway="yes"), [])
    print(
        "Wontong margin",
        round(spur.length, 2),
        "m, minimum distance to trunk axis",
        round(separation, 2),
        "m",
    )
