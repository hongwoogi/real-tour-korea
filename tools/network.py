"""Extract the topological network used by the five cross-country routes.

Include all relation members, even outside the earlier MOIS crop, and other
highways near them. Keeping OSM node IDs prevents interpolating through a
river or treating road decks at different elevations as a junction.
"""

import sys
import gzip
import pickle
from collections import defaultdict

import numpy as np
import osmium
import shapely as sh
from route import db, project, origin, cache

relations = (4145848, 8280682, 8280693, 8281515, 8283141)
fields = (
    "highway",
    "access",
    "foot",
    "bicycle",
    "bicycle:conditional",
    "oneway",
    "oneway:bicycle",
    "tunnel",
    "bridge",
    "layer",
    "covered",
    "width",
    "width:carriageway",
    "lanes",
    "incline",
    "surface",
    "cycleway",
    "cycleway:both",
    "cycleway:left",
    "cycleway:right",
    "smoothness",
    "sidewalk",
    "area",
    "indoor",
    "footway",
    "location",
    "level",
    "segregated",
    "motorroad",
    "construction",
    "name",
    "name:ko",
    "lit",
    "ref",
    "crossing",
    "junction",
)
types = {
    "cycleway",
    "primary",
    "primary_link",
    "secondary",
    "secondary_link",
    "tertiary",
    "tertiary_link",
    "path",
    "track",
    "footway",
    "pedestrian",
    "service",
    "residential",
    "living_street",
    "unclassified",
    "trunk",
    "trunk_link",
    "steps",
    "construction",
    "bridleway",
    "corridor",
}


def build(path):
    course, stops = db()
    members = defaultdict(list)
    for rel in osmium.FileProcessor(path, osmium.osm.RELATION).with_filter(
        osmium.filter.IdFilter(list(relations))
    ):
        for k, m in enumerate(rel.members):
            if m.type == "w":
                members[m.ref].append((rel.id, k, m.role))
    src = sh.buffer(course.simplify(150), 4100)

    def lonlat(xz):
        a, b = project.transform(xz[:, 0] + origin[0], origin[1] - xz[:, 1], direction="INVERSE")
        return np.column_stack((a, b))

    def local(coords):
        x, y = project.transform(coords[:, 0], coords[:, 1])
        return np.column_stack((x - origin[0], origin[1] - y))

    outer = sh.transform(src, lonlat)
    sh.prepare(outer)
    fp = osmium.FileProcessor(path).with_locations()
    fp.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
    fp.with_filter(osmium.filter.KeyFilter("highway"))
    coords = {}
    ways = {}
    for way in fp:
        if len(way.nodes) < 2:
            continue
        if way.id not in members:
            t = way.tags
            if t.get("highway") not in types or t.get("area") == "yes":
                continue

            # A long feeder road can enter the course at the very last node.
            # For example, the connector to the Hapcheon bridge does exactly this.
            def in_range(i):
                node = way.nodes[i]
                if not node.location.valid() or not (
                    126.52 < node.lon < 129.17 and 34.97 < node.lat < 37.72
                ):
                    return False
                return sh.contains_xy(outer, node.lon, node.lat)

            if not (
                in_range(0) or in_range(-1) or any(in_range(i) for i in range(20, len(way.nodes) - 1, 20))
            ):
                continue
        if not all(n.location.valid() for n in way.nodes):
            continue
        for n in way.nodes:
            if n.ref not in coords:
                coords[n.ref] = (n.lon, n.lat)
        ways[way.id] = (
            [n.ref for n in way.nodes],
            {k: v for k, v in way.tags if k in fields},
            members.get(way.id, []),
        )
    # Reproject the shared nodes once and keep centimetre coordinates.
    keys = list(coords)
    xy = np.round(local(np.array(list(coords.values()))), 2).tolist()
    nodes = dict(zip(keys, xy))
    from wontong import connect_margin

    connect_margin(nodes, ways)
    print("graph:", len(nodes), "nodes", len(ways), "ways", len(members), "members", flush=True)
    print("missing members:", set(members) - set(ways), flush=True)
    with gzip.open(cache / "network.pkl.gz", "wb", compresslevel=2) as f:
        pickle.dump((nodes, ways), f, protocol=5)


if __name__ == "__main__":
    build(sys.argv[1])
