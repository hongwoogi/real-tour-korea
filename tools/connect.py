"""Follow OSM road nodes through the MOIS sequence of stamp centres."""

from collections import defaultdict
from heapq import heappop, heappush
from math import hypot
import gzip
import pickle
import numpy as np
import shapely as sh
from scipy.spatial import cKDTree
from route import cache


def priority(tags, member):
    road = tags.get("highway")
    bike = tags.get("bicycle")
    marked = bike in ("designated", "yes", "permissive")
    if road in ("construction", "steps") or tags.get("motorroad") == "yes":
        return 0
    if (
        bike in ("no", "private", "use_sidepath")
        or tags.get("access") in ("private", "no", "customers")
        and not marked
    ):
        return 0
    if not marked and road in ("trunk", "trunk_link") and not member:
        return 0
    if member:
        return 1
    if road == "sidepath":
        return 1.2
    if road == "cycleway" or marked:
        return 1.9
    if road in ("path", "track", "unclassified", "residential", "living_street", "service"):
        return 3.8
    if road in ("tertiary", "tertiary_link"):
        return 4.5
    if road in ("footway", "pedestrian"):
        return 5.3
    if road in ("primary", "secondary", "primary_link", "secondary_link"):
        return 7
    return 0


class Network:
    def __init__(self):
        with gzip.open(cache / "network.pkl.gz", "rb") as f:
            self.nodes, self.ways = nodes, ways = pickle.load(f)
        network_nodes = sorted(
            {v for line, t, group in ways.values() if group and priority(t, True) for v in line}
        )
        self.ids = network_nodes
        self.nearest = cKDTree([nodes[n] for n in network_nodes])
        self.adjacency = adjacency = defaultdict(dict)
        # Use node IDs, including at underpasses where a projected intersection
        # in two dimensions does not describe a connection.
        for wid, (line, t, members) in ways.items():
            multiplier = priority(t, bool(members))
            if not multiplier:
                continue
            if not members:
                multiplier *= 3
            direction = t.get(
                "oneway:bicycle", t.get("oneway", "yes" if t.get("junction") == "roundabout" else "no")
            )
            for a, b in zip(line, line[1:]):
                if a == b:
                    continue
                x, z = nodes[a]
                u, v = nodes[b]
                cost = hypot(x - u, z - v) * multiplier
                if direction != "-1":
                    adjacency[a][b] = (cost, wid)
                if direction not in ("yes", "1", "true"):
                    adjacency[b][a] = (cost, wid)

    def shortest(self, start, finish, visited):
        queue = [(0, start)]
        costs = {start: 0}
        prev = {}
        while queue:
            cost, a = heappop(queue)
            if cost > costs[a]:
                continue
            if a == finish:
                result = []
                while a != start:
                    parent, wid = prev[a]
                    result.append((parent, a, wid))
                    a = parent
                return result[::-1]
            for b, (weight, wid) in self.adjacency[a].items():
                if b in visited:
                    continue
                d = weight + cost
                if d < costs.get(b, float("inf")):
                    costs[b] = d
                    prev[b] = (a, wid)
                    heappush(queue, (d, b))
        return None

    def stops(self, stations):
        return [self.ids[k] for k in self.nearest.query([p["pos"] for p in stations])[1]]

    def points(self, chain):
        return np.array([self.nodes[chain[0][0]], *[self.nodes[i] for _, i, _ in chain]])


def connect(stations):
    net = Network()
    ids = net.stops(stations)
    # Sangju Sangpunggyo's booth sits on a spur. The junction is the game
    # stop; backtracking down the same strip would overlay two road meshes.
    ids[16] = 5416464222
    chain = []
    visited = set()
    for k, (a, b) in enumerate(zip(ids, ids[1:])):
        # The MOIS south Han itinerary goes over Mokhaenggyo before Tangeumdae.
        # Prevent a nearer, connected bypass on the opposite side of the lake.
        # Stay on the north-bank alignment shown by the MOIS map near Susan
        # and Samnangjin. The shorter south-bank route is another itinerary.
        # At Samunjin the public course follows the curve of way 444773533
        # before joining 277953861. Taking 531385065 cuts off that bend.
        # Hogye. The sign at Buljeonggyo turns right before Mungyeong-daero,
        # onto the separate cycleway. Preserve the bypass on the north bank
        # past the barricade at Gyeontangyo, returning via Byeoramgyo. Left
        # to its own weights the solver leaves the trail halfway to rejoin
        # the mapped bicycle relation on the opposite side of the highway.
        via = {
            10: [11949229714, 3865815834],
            15: [
                8737165498,
                14333184862,
                14333184836,
                9063488537,
                426785227,
                426785203,
                4809203409,
                4809203408,
                4362692861,
            ],
            21: [2823881039],
            24: [4183839927, 7324393149, 5609663394, 9252519845],
        }.get(k, [])
        targets = [a, *via, b]
        for u, v in zip(targets, targets[1:]):
            leg = net.shortest(u, v, visited)
            if not leg:
                raise ValueError(f"Missing road connection at {stations[k]['name']} ({u} to {v})")
            visited.update(q[0] for q in leg)
            chain.extend(leg)
    assert all(e[1] == f[0] for e, f in zip(chain, chain[1:]))
    # Guard the seven complete or partial OSM ways against a future graph
    # edit. Both endpoints are real connected nodes, including the return
    # to the south-bank cycleway opposite the end of the bridge.
    i = next(i for i, e in enumerate(chain) if e[0] == 8737165498)
    j = next(i for i, e in enumerate(chain) if e[0] == 4362692861)
    assert [chain[n][2] for n in range(i, j) if n == i or chain[n][2] != chain[n - 1][2]] == [
        1345131781,
        1573620500,
        766835096,
        488624514,
        488624515,
        488624511,
        561658206,
    ]
    nodes = [chain[0][0], *[e[1] for e in chain]]
    assert len(set(nodes)) == len(nodes), "route doubles back on itself"
    coords = np.array([[24.6, 28.85], *[net.nodes[n] for n in nodes]])
    dist = np.linalg.norm(np.diff(coords, axis=0), axis=1)
    if np.min(dist) <= 0:
        raise ValueError("overlapping road nodes")
    at = np.r_[0, dist.cumsum()]
    route = sh.LineString(coords)
    # Retain exact way boundaries and tags. The renderer need not infer a
    # road from the nearest parallel line across a river, bridge, or junction.
    records = [(0, 0, dict(highway="plaza", surface="paving_stones"), [])]
    for i, (_, _, wid) in enumerate(chain, 1):
        if records[-1][1] == wid:
            continue
        _, t, members = net.ways[wid]
        records.append((float(at[i]), wid, t, [m[0] for m in members]))
    with gzip.open(cache / "selected.pkl.gz", "wb") as f:
        pickle.dump(records, f)
    print(
        "Connected edges",
        len(chain),
        "from",
        len(records) - 1,
        "ways, with",
        round(at[1], 2),
        "m plaza approach",
        flush=True,
    )
    return route
