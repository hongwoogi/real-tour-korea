"""Extract OSM polygons, ways, buildings and the five bike routes into a temporary spatial cache."""

from pathlib import Path
import sys
import json
import re
import gzip
import pickle
import osmium
import numpy as np
import shapely as sh
from route import out as directory, project, origin, cache

path = Path(sys.argv[1])
course = json.loads((directory / "route.json").read_text(encoding="utf8"))
corridor = sh.buffer(sh.simplify(sh.LineString(course["points"]), 120), 2950)
sh.prepare(corridor)


def local(xy):
    x, y = project.transform(xy[:, 0], xy[:, 1])
    return np.column_stack((x - origin[0], origin[1] - y))


# Coarse WGS84 bounds for the high-volume first pass.
def lonlat(xz):
    lon, lat = project.transform(xz[:, 0] + origin[0], origin[1] - xz[:, 1], direction="INVERSE")
    return np.column_stack((lon, lat))


near = sh.transform(sh.buffer(sh.simplify(corridor, 170), 1100), lonlat)
sh.prepare(near)
factory = osmium.geom.WKBFactory()


def shape(w, isarea):
    try:
        raw = factory.create_multipolygon(w) if isarea else factory.create_linestring(w)
        g = sh.from_wkb(bytes.fromhex(raw))
        if not g.intersects(near):
            return None
        g = sh.transform(g, local)
        if g.intersects(corridor):
            return g
    except (RuntimeError, ValueError, sh.GEOSException):
        pass
    return None


def number(s, fallback=0):
    result = re.search(r"\d+(?:\.\d+)?", s)
    return float(result.group()) if result else fallback


route_ids = {4145848, 8280682, 8280693, 8281515, 8283141}
bike = {}
for r in osmium.FileProcessor(str(path), osmium.osm.RELATION).with_filter(
    osmium.filter.IdFilter(list(route_ids))
):
    for k, member in enumerate(r.members):
        if member.type == "w":
            bike[member.ref] = (r.id, k, member.role)
print("bicycle member ways", len(bike), flush=True)

# Carry all closed-water multipolygons including their islands, and differentiate forest from crops.
areas = osmium.filter.KeyFilter("natural", "landuse", "waterway", "leisure", "water")
fp = osmium.FileProcessor(str(path)).with_areas(areas)
fp.with_filter(osmium.filter.EntityFilter(osmium.osm.AREA | osmium.osm.WAY))
fp.with_filter(
    osmium.filter.KeyFilter(
        "building", "natural", "highway", "railway", "landuse", "waterway", "leisure", "water", "aeroway"
    )
)
out = {
    k: []
    for k in [
        "coast",
        "water",
        "water_info",
        "channels",
        "wood",
        "town",
        "field",
        "park",
        "building",
        "road",
        "bridge",
        "bike",
        "rail",
        "track",
    ]
}
roads = {
    "motorway": 14,
    "trunk": 12,
    "primary": 11,
    "secondary": 9,
    "tertiary": 7,
    "residential": 5,
    "unclassified": 5,
    "motorway_link": 6,
    "trunk_link": 6,
    "primary_link": 5,
    "secondary_link": 5,
    "tertiary_link": 5,
    "service": 4,
    "cycleway": 3,
    "footway": 2,
    "pedestrian": 3,
    "path": 2,
    "track": 3,
    "living_street": 4,
}
for e in fp:
    if e.is_area():
        t = e.tags
        a = t.get("natural")
        b = t.get("landuse")
        if a == "water" or t.get("waterway") == "riverbank" or "water" in t:
            key = "water"
        elif a in ["wood", "scrub"] or b == "forest":
            key = "wood"
        elif b in ["residential", "retail", "industrial", "commercial", "construction", "railway"]:
            key = "town"
        elif b in ["farmland", "orchard", "vineyard", "greenhouse_horticulture"]:
            key = "field"
        elif b in ["grass", "village_green"] or t.get("leisure") in ["park", "golf_course", "pitch"]:
            key = "park"
        else:
            continue
        g = shape(e, True)
        if g is None or g.area < 80:
            continue
        if key == "water":
            sid = e.orig_id() if e.from_way() else -e.orig_id()
            out["water_info"].append(
                (sid, t.get("water", ""), t.get("waterway", ""), t.get("name:ko", t.get("name", "")))
            )
        out[key].append(g)
        continue
    if len(e.nodes) < 2:
        continue
    t = e.tags
    is_bike = e.id in bike
    coast = t.get("natural") == "coastline"
    if not is_bike and not coast:

        def close(i):
            node = e.nodes[i]
            return (
                node.location.valid()
                and 126.55 < node.lon < 129.10
                and 35.01 < node.lat < 37.69
                and sh.contains_xy(near, node.lon, node.lat)
            )

        if not (
            close(0)
            or (not e.is_closed() and close(-1))
            or (len(e.nodes) > 20 and any(close(i) for i in range(20, len(e.nodes) - 1, 20)))
        ):
            continue
    kind = t.get("highway")
    building = t.get("building")
    rail = t.get("railway") in ("rail", "light_rail")
    channel = (
        t.get("waterway") in ("river", "canal", "stream")
        and t.get("intermittent") != "yes"
        and not t.get("tunnel")
    )
    if not (kind in roads or is_bike or coast or rail or building or channel):
        continue
    g = shape(e, False)
    if g is None or g.length < 1:
        continue
    if channel:
        out["channels"].append((g, e.id, t.get("name", ""), t.get("waterway"), number(t.get("width", ""))))
    if is_bike:
        out["bike"].append((g, *bike[e.id], kind, e.id))
    if building and e.is_closed() and g.length > 14:
        height = number(t.get("height", ""))
        levels = number(t.get("building:levels", ""))
        out["building"].append(
            (
                g,
                round(height or levels * 3.07, 1),
                building,
                t.get("name", ""),
                1 if height else 2 if levels else 0,
                t.get("roof:shape", ""),
                t.get("roof:colour", ""),
            )
        )
    elif coast:
        out["coast"].append(g)
    elif kind in roads or rail:
        if "tunnel" in t and t.get("tunnel") != "no":
            continue
        bridge = t.get("bridge", "no") != "no"
        w = roads.get(kind, 5)
        if w >= 5:
            w = min(30, max(w, number(t.get("lanes", "")) * 3))
        what = "bridge" if bridge else "rail" if rail else "track" if w <= 3 else "road"
        out[what].append((g, w, t.get("name", "")))
with gzip.open(cache / "corridor.pkl.gz", "wb", compresslevel=3) as f:
    pickle.dump(out, f, protocol=5)
print({k: len(v) for k, v in out.items()}, flush=True)
