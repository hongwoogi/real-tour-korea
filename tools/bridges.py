"""Infer coherent approach and deck grades for the background street network.

Run after land.py and trace.mjs. Keep original OSM plan geometry. An elevation
every 24 m or less on each original edge connects across shared vertices. These
are constraints on an inferred visual profile, not surveyed bridge heights.
"""

import gzip
import json
import math
import sys

import osmium
import shapely as sh
from collections import defaultdict

import numpy as np
from scipy.ndimage import map_coordinates
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import dijkstra
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from route import cache, out, origin, project
from structures import OFFSET
from city_terrain import read_offsets

INTERVAL = 24
N = 129 * 129
# Selected pairs of OSM ways that cross the navigable reach; local bridges
# over tributaries must not be raised with the main canal. The navigation
# allowance is ~16 m at EL 3.5 m (K-water). Deck thickness is modelled.
CANAL = {
    228172779,
    1432329323,
    1190751334,
    1190751335,
    148749426,
    546778045,
    436165297,
    1054178845,
    225527511,
    1314761867,
    226732546,
    184240362,
    211926773,
    309944030,
    46893273,
    46893283,
    230636967,
    230636964,
    1182147799,
    226939708,
    226939710,
}

# K-water specifications refer to the full bridge. Where OSM represents
# separate carriageways, split the listed width evenly between the two.
OTHER_RAIL = {"subway", "narrow_gauge"}
GUPO = {165287999, 583559598}
WIDTHS = {
    228172779: 17.25,
    1432329323: 17.25,
    225527511: 16.75,
    1314761867: 16.75,
    226732546: 12.9,
    184240362: 11.5,
    211926773: 13.7,
    309944028: 13.7,
    309944030: 13.7,
    309944035: 13.7,
    1432329269: 13.7,
    230636967: 11.5,
    230636964: 9.75,
    1182147799: 9.75,
    1432261500: 13.5,
    1432261504: 13.5,
    152989134: 11.9,
    148749426: 18,
    546778045: 18,
    153042830: 15.35,
    867638577: 15.35,
}


def bridge_tags(path, bridges):
    """Associate OSM metadata using exactly the plan coordinates in land.py."""
    archive = cache / "bridge-tags.json"
    if path is None:
        return {tuple(a): b for a, b in json.loads(archive.read_text(encoding="utf8"))}
    starts = {row[:2] for row in bridges}
    course = json.loads((out / "route.json").read_text(encoding="utf8"))
    region = sh.LineString(course["points"]).simplify(10).buffer(1570)
    sh.prepare(region)
    tags = {}
    ways = (
        osmium.FileProcessor(path)
        .with_locations()
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(osmium.filter.KeyFilter("bridge"))
    )
    for w in ways:
        if w.tags.get("bridge") == "no" or not w.nodes or not w.nodes[0].location.valid():
            continue
        x, y = project.transform(w.nodes[0].lon, w.nodes[0].lat)
        metro = w.tags.get("railway") in OTHER_RAIL and w.tags.get("tunnel", "no") == "no"
        if not metro and (round(x - origin[0]), round(origin[1] - y)) not in starts:
            continue
        coords = np.array([(n.lon, n.lat) for n in w.nodes if n.location.valid()])
        if len(coords) < 2:
            continue
        a, b = project.transform(*coords.T)
        shape = sh.LineString(np.column_stack((a - origin[0], origin[1] - b))).simplify(0.91)
        line = tuple(np.rint(sh.get_coordinates(shape)).astype(int).ravel().tolist())
        if line in bridges or (metro and shape.length > 23 and region.intersects(shape)):
            tags[line] = {**dict(w.tags), "id": w.id}
    archive.write_text(
        json.dumps([[line, data] for line, data in tags.items()], ensure_ascii=False), encoding="utf8"
    )
    return tags


class Survey:
    def __init__(self):
        self.susan = json.loads((out / "route.json").read_bytes()).get("susan")
        self.context = json.loads((out / "context.json").read_text(encoding="utf8"))
        self.dems = {}
        self.bridges = {}
        self.roads = set()
        self.paths = []
        for x, z in self.context["tiles"]:
            path = out / "land" / f"{x}_{z}.bin"
            self.paths.append(path)
            data = gzip.decompress(path.read_bytes())
            relief = np.frombuffer(data, "<i2", 2 * N).reshape(2, 129, 129).cumsum(axis=2).astype("f") * 0.1
            bank = np.frombuffer(data, "i1", 513**2, 4 * N + 513**2).reshape(513, 513)
            vector = json.loads(data[OFFSET:])
            self.dems[x, z] = (relief, bank.copy(), read_offsets(vector))
            for line, w, *_ in vector[1]:
                self.bridges[tuple(line)] = w
            for line, w, *_ in vector[2]:
                if w >= 3 or w < 0:
                    self.roads.update([tuple(line[:2]), tuple(line[-2:])])

    def heights(self, points):
        tiles = np.floor_divide(points, 4096).astype(int)
        ordered = defaultdict(list)
        for i, key in enumerate(tiles):
            ordered[tuple(key)].append(i)
        result = np.full((len(points), 3), np.nan)
        for key, indices in ordered.items():
            if key not in self.dems:
                continue
            dem, bank, offset = self.dems[key]
            coords = (points[indices] - np.array(key) * 4096).T[::-1]
            for j, field in enumerate([*dem, bank]):
                result[indices, j] = map_coordinates(
                    field, coords / (8 if j == 2 else 32), order=1, mode="nearest"
                )
            if offset is not None:
                result[indices, 0] += (
                    map_coordinates(offset, coords / 8, order=1, mode="nearest", output=np.float64) * 0.1
                )
        unknown = np.isnan(result[:, 0])
        if unknown.any():
            # Remote ends of some long ways extend beyond the game corridor.
            ok = ~unknown
            result[unknown] = result[ok][cKDTree(points[ok]).query(points[unknown])[1]]
        return result.T

    def build(self, path=None):
        tags = bridge_tags(path, self.bridges)
        inventory = cache / "measured-bridges.json"
        specs = (
            {int(k): v for k, v in json.loads(inventory.read_text(encoding="utf8")).items()}
            if inventory.exists()
            else {}
        )
        guided = set()
        facilities = set()
        adjusted = 0
        self.metro = defaultdict(set)
        for line, t in tags.items():
            if t.get("railway") not in OTHER_RAIL:
                continue
            # On resume, the previous pass has already appended these
            # subway links to the land tiles. Reinsert them in the same
            # order as on a clean build before pairing parallel tracks.
            self.bridges.pop(line, None)
            self.bridges[line] = 4.5
            g = sh.LineString(np.array(line).reshape(-1, 2))
            for e, north in g.segmentize(512).coords:
                tile = (math.floor(e / 4096), math.floor(north / 4096))
                self.metro[tile].add(line)
        assert all(k in tags for k in self.bridges), (
            "Bridge metadata does not match the current OSM extract"
        )
        ridden = {row[1] for row in json.loads((out / "roads.json").read_text(encoding="utf8"))}
        self.attrs = {}
        named = defaultdict(list)
        rails = set()
        ids = {}
        groups = {}
        for line in self.bridges:
            coords = list(zip(line[::2], line[1::2]))
            path = [ids.setdefault(coords[0], len(ids))]
            for a, b in zip(coords, coords[1:]):
                n = max(1, math.ceil(math.dist(a, b) / INTERVAL))
                for i in range(1, n + 1):
                    p = tuple(u + (v - u) * i / n for u, v in zip(a, b))
                    path.append(ids.setdefault(p, len(ids)))
            groups[line] = np.array(path)
        coords = np.asarray(list(ids.keys()))
        base, water, bank = self.heights(coords)
        m, x, z, road, half, span, _ = np.fromfile(cache / "rendered.f64", dtype="<f8").reshape(-1, 7).T
        route = np.column_stack([x, z])
        tangent = np.gradient(route, axis=0)
        tangent /= np.maximum(0.01, np.linalg.norm(tangent, axis=1)[:, None])
        d, j = cKDTree(route).query(coords)
        lower = np.zeros(len(coords))
        targets = np.zeros(len(coords))
        weights = np.zeros(len(coords))
        edges = {}
        crossings = set()
        overBike = set()
        beside = []
        linked = set()
        dry = np.maximum(base, water + 1.1)
        # Bridge axes in opposite directions sometimes differ by only a
        # carriageway. Tie their elevations across the water using the name
        # and layer; avoid coupling flyovers at different levels.
        for line, group in groups.items():
            t = tags[line]
            name = t.get("bridge:name:ko") or t.get("bridge:name") or t.get("name")
            if not name or t.get("oneway") != "yes" or t.get("highway", "").endswith("_link"):
                continue
            if np.linalg.norm(np.diff(coords[group], axis=0), axis=1).sum() < 120:
                continue
            key = (name, t.get("layer", "1"))
            for other in named[key]:
                if np.linalg.norm(coords[group].mean(0) - coords[other].mean(0)) > 1600:
                    continue
                f = coords[group[0]] - coords[group[-1]]
                g = coords[other[0]] - coords[other[-1]]
                if f @ g > -0.92 * np.linalg.norm(f) * np.linalg.norm(g):
                    continue
                delta, indices = cKDTree(coords[other]).query(coords[group])
                for a, b, s in zip(group, other[indices], delta):
                    if s < 26:
                        beside.append((a, b))
            named[key].append(group)
        for line, group in groups.items():
            p = coords[group]
            delta = np.diff(p, axis=0)
            dist = np.linalg.norm(delta, axis=1)
            for a, b, s in zip(group, group[1:], dist):
                if a != b:
                    edges[min(a, b), max(a, b)] = max(0.4, s)
            f = np.gradient(p, axis=0)
            f /= np.maximum(0.01, np.linalg.norm(f, axis=1)[:, None])
            idx = j[group]
            cosine = np.abs((f * tangent[idx]).sum(axis=1))
            w = self.bridges[line]
            near = d[group]
            t = tags[line]
            rail = t.get("railway") in ("rail", "light_rail", *OTHER_RAIL)
            combined = t["id"] in ridden
            if rail:
                rails.add(line)
            if combined:
                linked.add(line)
            typ = 1 if rail else 2 if combined else 0
            oneway = t.get("oneway") in ("yes", "1", "-1")
            actual = t.get("width", "")
            if actual.replace(".", "", 1).isdigit() and 4 <= float(actual) <= 36:
                w = float(actual)
            w = WIDTHS.get(t["id"], w)
            spec = specs.get(t["id"])
            if spec:
                facilities.update(spec["records"])
                spec["heightModel"] = False
                spec["widthModel"] = t["id"] not in WIDTHS
                if spec["widthModel"]:
                    w = spec["width"]
                    adjusted += 1
            canal = t["id"] in CANAL
            self.attrs[line] = [typ, int(oneway), t["id"], int(canal)]
            if spec:
                self.attrs[line].append(spec)
            if rail:
                assert not spec
                self.attrs[line].extend(
                    [
                        None,
                        None,
                        None,
                        [
                            t.get("name:ko") or t.get("name", ""),
                            int(t.get("electrified") == "contact_line"),
                        ],
                    ]
                )
            self.bridges[line] = w
            # Resolve a fork where the cycle track both shares the deck
            # and returns underneath it. A nearest-point search alone may
            # select the lower pass, raising the upper deck twice.
            same = (span[idx] == 1) & (cosine > 0.86) & (near < w * 0.5 + half[idx] + 3.2)
            adjacent = False
            if not rail and not combined and len(group) >= 4 and same.mean() >= 0.60:
                along = np.r_[0, np.cumsum(dist)]
                ref = np.flatnonzero(same)
                fwd = 1 if m[idx[ref[-1]]] > m[idx[ref[0]]] else -1
                predicted = along * fwd + np.median((m[idx] - along * fwd)[ref])
                alt = np.rint(predicted[:, None] * 0.2).astype(int) + np.arange(-7, 8)
                alt = np.clip(alt, 0, len(m) - 1)
                scores = np.linalg.norm(p[:, None] - route[alt], axis=2)
                scores += np.where(span[alt] == 1, 0, 1e3)
                q = alt[np.arange(len(alt)), np.argmin(scores, axis=1)]
                new_distance = np.linalg.norm(route[q] - p, axis=1)
                direction = np.abs((tangent[q] * f).sum(axis=1))
                use = (direction > 0.84) & (span[q] == 1) & (new_distance < w * 0.5 + half[q] + 3.75)
                idx = np.where(use, q, idx)
                cosine = np.where(use, direction, cosine)
                near = np.where(use, new_distance, near)
                # Keep the car deck next to a separate bicycle strip. The
                # official total width may include that strip already.
                lateral = ((route[q] - p) * np.column_stack((-f[:, 1], f[:, 0]))).sum(axis=1)
                if use.mean() > 0.65 and np.min(abs(lateral[use]) - half[q[use]]) >= 1.4:
                    side = np.sign(np.median(lateral[use]))
                    cut = np.clip(0.5 * w - abs(lateral[use]) + half[q[use]] + 0.56, 0, w * 0.43)
                    inset = float(np.percentile(cut, 93))
                    if not spec:
                        self.attrs[line].append(None)
                    self.attrs[line].append([round(w - inset, 2), round(-side * 0.5 * inset, 2)])
                    adjacent = True
            shared = (
                (span[idx] == 1)
                & (cosine > 0.8)
                & (near < 0.5 * w + half[idx] + (3.75 if adjacent else 2))
                & (not rail)
            )
            if combined:
                shared |= near < 0.5 * w + half[idx] + 5
            # A low-angle overlap with the riverside trail is very common
            # along the Han (the cycle route goes under a viaduct). Protect
            # both ends of any 24 m edge that could cross the riding corridor.
            crossing = (near < np.sqrt((0.5 * w + half[idx] + 2.7) ** 2 + 12**2)) & (cosine < 0.88)
            parallel = (near < 0.5 * w + half[idx] + 2.1) & (cosine >= 0.88)
            over = (parallel | crossing) & (span[idx] != 2) & ~shared
            if not rail and not t.get("highway", "").startswith(("motorway", "trunk")):
                end = (idx > 2) & (idx < len(span) - 3)
                end[end] = (span[idx[end] - 2] == 1) | (span[idx[end] + 2] == 1)
                over &= ~(end & (cosine > 0.82))
            for k in group[over]:
                overBike.add(k)
            # Short culverts should follow the banks. A long crossing must
            # clear the river and carry its own beams and roadside barriers.
            lift = np.clip(dist.sum() * 0.015 + 1.7, 2.4, 10.8)
            bed = base[group]
            wet = water[group]
            blend = np.clip((bank[group] + 6) / 26, 0, 1)
            target = (1 - blend) * (wet + lift) + blend * (dry[group] + 0.56)
            # The inventory gives maximum height above terrain or water.
            # Over a channel, use it as a vertical target near midspan
            # and blend into the banks. Never treat it as elevation.
            if (
                spec
                and not combined
                and not canal
                and 3.5 <= spec["height"] <= 55
                and (bank[group] < 0).any()
            ):
                stage = spec["offset"] + np.r_[0.0, np.cumsum(dist)]
                along = np.clip(stage / spec["total"], 0, 1)
                crown = np.sin(np.pi * along)
                amount = np.clip((9 - bank[group]) / 15, 0, 1)
                top = wet + spec["height"] * (0.85 + 0.15 * crown)
                target += amount * (top - target)
                guided.add(t["id"])
                spec["heightModel"] = True
            cutoff = np.maximum(0, wet + (1 - blend) * min(lift * 0.61, 6.2))
            target = np.maximum(target, cutoff)
            cutoff = np.maximum(cutoff, np.where((bank[group] > 8) & ~shared, bed + 0.12, 0))
            cutoff = np.where(over, np.maximum(cutoff, road[idx] + (8.45 if w >= 7 else 7.2)), cutoff)
            if canal:
                channel = bank[group] < 7
                cutoff = np.where(channel, np.maximum(cutoff, np.maximum(22.6, wet + 19.3)), cutoff)
                target = np.where(channel, cutoff + 0.8, target)
            target = np.where(shared, road[idx] - 0.39, target)
            weight = np.where(shared, 14.0, 1.0)
            if t["id"] in GUPO:
                # Level platforms on Busan Metro Line 3, with an open ground
                # floor over the cycleway. Absolute platform height estimated.
                weight[:] = 18.0
                cutoff[:] = np.maximum(cutoff, 23.9)
                target[:] = cutoff
            for k in [0, len(group) - 1]:
                node = group[k]
                xy = tuple(coords[node])
                if xy in self.roads:
                    crossings.add(xy)
                    if bank[node] > 4 and not shared[k]:
                        target[k] = bed[k] + 0.22
                        weight[k] = 6.0
            if t["id"] == 92185480:
                # Paldang Dam. The deck sits above the operating pool, even
                # where the 30 m DEM averages the lower river into the crest.
                # Estimate the road level over the gates, then let the same
                # grade solver tie it into the two existing approaches.
                stage = np.r_[0.0, np.cumsum(dist)]
                target = np.maximum(cutoff, 30.4 - np.maximum(0, 36 - stage) * 0.042)
                weight[:] = 3500.0
                cutoff = np.maximum(cutoff, target - 0.02)
            if self.susan and t["id"] in self.susan["ways"]:
                # A single 23 m deck carries both directions and the raised
                # path. Anchor all four pieces to the same height at each cut.
                from susan import profile as deck_heights

                target = deck_heights(p, self.susan)
                weight[:] = 5000.0
                cutoff = target - 0.01
                if spec:
                    spec["heightModel"] = True
                    guided.add(t["id"])
            np.maximum.at(lower, group, cutoff)
            np.add.at(weights, group, weight)
            np.add.at(targets, group, weight * target)
        # Adjacent, named railway viaducts can be two halves of the same
        # double track. A trail passing just under one edge cannot put one
        # half on the ground and the other at viaduct level. Limit their
        # relative grade but leave different layers and lines independent.
        track_edges = set()
        twin_edges = {}
        twins = defaultdict(list)
        for line, group in groups.items():
            if line not in rails:
                continue
            for a, b in zip(group, group[1:]):
                track_edges.add((min(a, b), max(a, b)))
            t = tags[line]
            name = t.get("name:ko") or t.get("name")
            if not name:
                continue
            key = (name, t.get("layer", "1"), t.get("railway"))
            p = coords[group]
            f = np.gradient(p, axis=0)
            f /= np.maximum(0.1, np.linalg.norm(f, axis=1))[:, None]
            for other, g in twins[key]:
                q = coords[other]
                d, idx = cKDTree(q).query(p)
                valid = (d < 14.5) & (d > 2.7) & (np.abs((f * g[idx]).sum(axis=1)) > 0.98)
                delta = q[idx] - p
                side = np.abs(delta[:, 0] * f[:, 1] - delta[:, 1] * f[:, 0])
                for i in np.where(valid & (side > 3.1) & (side < 12.75))[0]:
                    a, b = group[i], other[idx[i]]
                    k = min(a, b), max(a, b)
                    if k not in edges:
                        twin_edges[k] = max(4.0, d[i])
            twins[key].append((group, f))
        # Fit a smooth vertical profile over the connected bridge graph.
        # Road clearance on one span also affects the neighbouring spans.
        u, v = np.array(list(edges)).T
        length = np.array(list(edges.values()))
        count = len(coords)
        i = np.arange(len(length))
        M = coo_matrix(
            (np.r_[np.ones(len(i)), -np.ones(len(i))], (np.r_[i, i], np.r_[u, v])), shape=(len(i), count)
        ).tocsr()
        system = diags(weights) + M.T @ diags((34 / length) ** 2) @ M
        if beside:
            left, right = np.array(beside).T
            i = np.arange(len(left))
            pair = coo_matrix(
                (np.r_[np.ones(len(i)), -np.ones(len(i))], (np.r_[i, i], np.r_[left, right])),
                shape=(len(i), count),
            ).tocsr()
            system += 18 * pair.T @ pair
        # The deck is substantially smoother than the terrain. Propagate
        # active height constraints across transition curves before grading.
        fit = spsolve(system, targets)
        for _ in range(3):
            active = fit < lower
            strength = active * 5.0
            fit = spsolve(system + diags(strength), targets + strength * lower)
        fit = np.maximum(fit, lower)
        # A shortest-path envelope of the lower bounds enforces a common
        # maximum 6% slope in both directions, including at shared nodes.
        top = math.ceil(float(max(fit))) + 1
        cost = np.array([edges[e] * (0.026 if e in track_edges else 0.06) for e in edges])
        across = np.array(list(twin_edges.values())) * 0.023
        cost = np.r_[cost, cost, top - fit, across, across]
        a, b = np.array(list(twin_edges), dtype=int).reshape(-1, 2).T
        head = np.r_[u, v, np.full(count, count), a, b]
        tail = np.r_[v, u, np.arange(count), b, a]
        graph = coo_matrix((cost, (head, tail)), shape=(count + 1, count + 1)).tocsr()
        grade = top - dijkstra(graph, directed=True, indices=count)[:-1]
        assert np.all(grade >= lower - 1e-5)
        assert np.max(abs(grade[u] - grade[v]) / length) <= 0.06001
        height = np.rint(10 * grade).astype(int)
        self.profiles = {line: height[group].tolist() for line, group in groups.items()}
        self.attach = {p: int(height[ids[p]]) for p in crossings}
        stats = dict(
            railDeckWires=sum(self.attrs[k][7][1] for k in rails),
            twinRails=len(twin_edges),
            metroBridges=sum(tags[k].get("railway") in OTHER_RAIL for k in rails),
            profiledWidths=sum(a[2] in WIDTHS for a in self.attrs.values()),
            canalBridges=sum(a[3] for a in self.attrs.values()),
            railBridges=len(rails),
            sharedBridges=len(linked),
            bridgeWays=len(groups),
            deckSamples=len(coords),
            bridgeJoins=len(crossings),
            crossingSamples=len(overBike),
        )
        stats.update(
            sideDecks=sum(len(a) > 5 and a[5] is not None for a in self.attrs.values()),
            inventoryWays=sum(len(a) > 4 and a[4] is not None for a in self.attrs.values()),
            inventoryRecords=len(facilities),
            inventoryWidths=adjusted,
            inventoryProfiles=len(guided),
        )
        self.context["counts"].update(stats)
        self.context["deckInterval"] = INTERVAL
        print(
            stats,
            "deck limits",
            np.quantile(grade, [0, 0.5, 0.95, 1]).round(1),
            "nodes over bike route",
            len(overBike),
        )
        print(
            "Approximate deck height above sampled surface",
            np.quantile(grade - base, [0, 0.05, 0.5, 0.95, 0.99, 1]).round(1),
        )

    def save(self):
        updated = bridge_count = 0
        for path in self.paths:
            data = gzip.decompress(path.read_bytes())
            vector = json.loads(data[OFFSET:])
            changed = False
            key = tuple(map(int, path.stem.split("_")))
            existing = {tuple(row[0]) for row in vector[1]}
            for extra in sorted(self.metro[key] - existing):
                vector[1].append([list(extra), 4.5])
                changed = True
            bridge_count += len(vector[1])
            for row in vector[1]:
                key = tuple(row[0])
                props = [self.bridges[key], self.profiles[key], *self.attrs[key]]
                if row[1:] != props:
                    row[1:] = props
                    changed = True
            for row in vector[2]:
                line, w = row[:2]
                near = [self.attach.get(tuple(line[:2])), self.attach.get(tuple(line[-2:]))]
                extra = near if (w >= 3 or w < 0) and near != [None, None] else []
                if len(row) > 4:
                    extra = [*(extra or [None, None]), *row[4:]]
                if row[2:] != extra:
                    row[2:] = extra
                    changed = True
            if not changed:
                continue
            blob = data[:OFFSET] + json.dumps(vector, ensure_ascii=False, separators=(",", ":")).encode()
            tmp = path.with_suffix(".bin.tmp")
            tmp.write_bytes(gzip.compress(blob, compresslevel=7, mtime=0))
            tmp.replace(path)
            updated += 1
        self.context["counts"]["bridges"] = bridge_count
        (out / "context.json").write_text(json.dumps(self.context, separators=(",", ":")), encoding="utf8")
        print("Tiles changed", updated)


if __name__ == "__main__":
    survey = Survey()
    if len(sys.argv) > 1 and sys.argv[1] == "--index":
        bridge_tags(sys.argv[2], survey.bridges)
    else:
        survey.build(sys.argv[1] if len(sys.argv) > 1 else None)
        survey.save()
