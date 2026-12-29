"""Roadside furniture and linear infrastructure from the Korean OSM extract."""

import json, gzip, pickle, sys
from collections import Counter
import osmium
import shapely as sh
import numpy as np
from route import origin, project, cache, out

keys = {
    "natural": {"tree": "tree"},
    "highway": {
        "street_lamp": "lamp",
        "traffic_signals": "signal",
        "crossing": "crosswalk",
        "bus_stop": "bus",
    },
    "amenity": {
        "bench": "bench",
        "shelter": "shelter",
        "bicycle_parking": "rack",
        "drinking_water": "fountain",
        "bicycle_repair_station": "pump",
        "toilets": "toilet",
    },
    "man_made": {"windmill": "mill", "water_tower": "tank"},
    "power": {"tower": "tower", "pole": "pole"},
    "barrier": {"bollard": "bollard", "cycle_barrier": "bollard"},
    "railway": {"level_crossing": "railcross"},
    "tourism": {"viewpoint": "view"},
}


def build(path):
    data = json.loads((out / "route.json").read_text(encoding="utf8"))
    route = sh.LineString(data["points"]).simplify(8)
    ring = route.buffer(535)
    sh.prepare(ring)

    def inverse(p):
        a, b = project.transform(p[:, 0] + origin[0], origin[1] - p[:, 1], direction="INVERSE")
        return np.column_stack([a, b])

    zone = sh.transform(ring, inverse)
    sh.prepare(zone)
    lower = route.buffer(156)
    sh.prepare(lower)
    raw = []
    supports = {}
    terminals = {}
    selected = set(a for group in keys.values() for a in group)
    for n in osmium.FileProcessor(path, osmium.osm.NODE).with_filter(osmium.filter.KeyFilter(*keys)):
        if not (126.56 < n.lon < 129.10 and 35.0 < n.lat < 37.70):
            continue
        if n.tags.get("power") in ("portal", "generator"):
            terminals[n.id] = 1 if n.tags.get("power") == "portal" else 2
        for k, v in n.tags:
            if v not in selected:
                continue
            kind = keys.get(k, {}).get(v)
            if not kind:
                continue
            if kind == "tower":
                supports[n.id] = (n.lon, n.lat)
            if sh.contains_xy(zone, n.lon, n.lat):
                x, y = project.transform(n.lon, n.lat)
                x -= origin[0]
                z = origin[1] - y
                if kind in ("tower", "tank", "mill") or sh.contains_xy(lower, x, z):
                    raw.append([kind, round(x, 1), round(z, 1)])
            break
    print("Point features", Counter(t[0] for t in raw), flush=True)
    paths = []
    used = set()
    on_route = set()
    local_pylons = sum(t[0] == "tower" for t in raw)
    for w in (
        osmium.FileProcessor(path)
        .with_locations()
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(osmium.filter.KeyFilter("barrier", "power", "natural", "waterway"))
    ):
        t = w.tags
        kind = (
            "wire"
            if t.get("power") == "line"
            else "tree_row"
            if t.get("natural") == "tree_row"
            else t.get("barrier")
        )
        if kind not in (
            "wire",
            "tree_row",
            "fence",
            "guard_rail",
            "retaining_wall",
            "wall",
            "hedge",
            "handrail",
        ):
            continue
        if len(w.nodes) < 2:
            continue
        # Retain long ways whose ends lie beyond the local corridor.
        # Filtering by just the first OSM node drops entire river crossings.
        coords = np.array([(n.lon, n.lat) for n in w.nodes if n.location.valid()])
        if len(coords) != len(w.nodes):
            continue
        a, b = project.transform(*coords.T)
        shape = sh.LineString(np.column_stack((a - origin[0], origin[1] - b)))
        if kind == "wire":
            if not ring.intersects(shape):
                continue
            # Keep whole spans through the boundary. A cable cut exactly
            # at the buffer would appear to float in the middle of a river.
            xy = np.array(shape.coords)
            lines = sh.linestrings(np.stack([xy[:-1], xy[1:]], axis=1))
            mask = np.flatnonzero(sh.intersects(ring, lines))
            refs = [n.ref for n in w.nodes]
            for consecutive in np.split(mask, np.flatnonzero(np.diff(mask) > 1) + 1):
                if not len(consecutive):
                    continue
                a0, b0 = consecutive[0], consecutive[-1] + 2
                full = sh.LineString(xy[a0:b0])
                if full.length < 3:
                    continue
                used.update(refs[a0:b0])
                # Preserve the distinction between towers, substation portals,
                # generator terminals and unclassified points of the alignment.
                power = t.get("voltage", "")
                cables = t.get("cables", "")
                status = [terminals.get(i, 0 if i in supports else 3) for i in refs[a0:b0]]
                info = [
                    w.id,
                    int(power) // 1000 if power.isdigit() else 0,
                    int(cables) if cables.isdigit() else 0,
                    status,
                ]
                paths.append((full, kind, info))
            continue
        shape = shape.simplify(0.23)
        if shape.length < 3 or not lower.intersects(shape):
            continue
        for g in sh.get_parts(shape.intersection(lower)):
            if g.length >= 3:
                paths.append((g, kind, None))
    for node in sorted(used & supports.keys()):
        x, y = project.transform(*supports[node])
        x -= origin[0]
        z = origin[1] - y
        if sh.contains_xy(ring, x, z):
            on_route.add(node)
        else:
            raw.append(["tower", round(x, 1), round(z, 1)])
    numbers = dict(
        routeTowers=local_pylons,
        linkedTowers=len(on_route),
        extraTowers=len(used & supports.keys()) - len(on_route),
        wireRuns=sum(k == "wire" for g, k, _ in paths),
        wireSections=sum(len(g.coords) - 1 for g, k, _ in paths if k == "wire"),
        wireTagged=sum(bool(meta and meta[2]) for _, _, meta in paths),
        wireVoltage=sum(bool(meta and meta[1]) for _, _, meta in paths),
        wirePortal=sum(terminals.get(i) == 1 for i in used),
        wirePlant=sum(terminals.get(i) == 2 for i in used),
        wireUnknown=len(used - supports.keys() - terminals.keys()),
    )
    print("Transmission lines", numbers, flush=True)
    print("Linear features", Counter(k for g, k, _ in paths), flush=True)
    with gzip.open(cache / "streetdata.pkl.gz", "wb") as f:
        pickle.dump((raw, paths, numbers), f)


if __name__ == "__main__":
    build(sys.argv[1])
