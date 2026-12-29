"""OSM access roads between the through route and off-route stamp sites.

These short paths are displayed separately. They never increase the length
of the through route. Stop at the nearest point on the tagged road, without
inventing the last few metres of travel across a car park or a private lot.
"""

import gzip
import pickle
import shapely as sh
import numpy as np
from route import cache

# Negative IDs indicate travel against the source coordinate order on two-way roads.
branches = {
    "행촌교차로": (8739736950, [943934259, -1546247628, -1546247627, -943975975]),
    "이화령휴게소": (3362978527, [561768361]),
    "합천창녕보": (7024604415, [-1435820316, -931165950]),
}


def approaches(stations, main):
    with gzip.open(cache / "network.pkl.gz", "rb") as f:
        nodes, ways = pickle.load(f)
    for row in stations:
        if row["name"] not in branches:
            continue
        node, ids = branches[row["name"]]
        pts = [nodes[node]]
        tail = node
        for key in ids:
            seq, tags, _ = ways[abs(key)]
            if key < 0:
                seq = seq[::-1]
            assert seq[0] == tail
            assert tags.get("oneway:bicycle", tags.get("oneway", "no")) not in (
                ("-1",) if key > 0 else ("yes", "1", "true")
            )
            assert tags.get("bicycle", "yes") not in ("no", "private", "dismount")
            assert tags.get("access") not in ("no", "private")
            pts.extend(nodes[k] for k in seq[1:])
            tail = seq[-1]
        start = sh.Point(pts[0])
        assert main.distance(start) < 0.02
        at = main.project(start)
        pin = sh.Point(row["pos"])
        road = sh.LineString(pts)
        distance = road.project(pin)
        along = np.r_[0, np.linalg.norm(np.diff(pts, axis=0), axis=1).cumsum()]
        path = [list(p) for s, p in zip(along, pts) if s < distance - 0.01]
        path.append(list(road.interpolate(distance).coords[0]))
        gap = pin.distance(road)
        assert 1 < gap < 18 and distance < 350
        row["at"] = round(at, 2)
        row["access"] = dict(
            node=node,
            ways=ids,
            line=path,
            metres=round(distance, 2),
            gap=round(gap, 2),
            pinAt=round(main.project(pin), 2),
        )
    assert all(a["at"] < b["at"] for a, b in zip(stations, stations[1:]))
