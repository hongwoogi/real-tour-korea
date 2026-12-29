"""Retain mapped outdoor ground surfaces near the ride, including inner rings."""

import gzip, json, sys, math
from collections import Counter
from structures import OFFSET
import osmium
import numpy as np
import shapely as sh
from route import out, cache, project, origin


def extract(pbf):
    ride = sh.LineString(json.loads((out / "route.json").read_text(encoding="utf8"))["points"])
    route = ride.simplify(4)
    search = route.simplify(48).buffer(490)
    sh.prepare(search)
    sh.prepare(route)
    polys = []
    fp = osmium.FileProcessor(str(pbf)).with_areas(
        osmium.filter.KeyFilter(
            "amenity", "leisure", "aeroway", "landuse", "area:highway", "highway", "railway", "man_made"
        )
    )
    fp.with_filter(osmium.filter.EntityFilter(osmium.osm.AREA))
    fp.with_filter(
        osmium.filter.KeyFilter(
            "amenity", "leisure", "landuse", "railway", "aeroway", "area:highway", "highway", "man_made"
        )
    )
    fac = osmium.geom.WKBFactory()
    counts = Counter()

    def xy(p):
        x, y = project.transform(p[:, 0], p[:, 1])
        return np.column_stack((x - origin[0], origin[1] - y))

    for e in fp:
        t = e.tags
        if (
            t.get("building", "no") != "no"
            or t.get("indoor") == "yes"
            or t.get("location") in ("roof", "underground", "indoor")
            or t.get("layer", "0") != "0"
            or t.get("bridge", "no") != "no"
        ):
            continue
        label = ""
        if t.get("amenity") == "parking" and t.get("parking", "surface") in (
            "surface",
            "street_side",
            "lane",
            "unmarked",
            "layby",
        ):
            label = "parking"
        elif t.get("amenity") == "bicycle_parking":
            label = "bicycles"
        elif t.get("leisure") in (
            "pitch",
            "track",
            "playground",
            "skate_park",
            "running_track",
            "fitness_station",
            "swimming_pool",
        ):
            label = t["leisure"]
        elif (
            t.get("highway") == "pedestrian"
            and t.get("area") == "yes"
            or t.get("area:highway") in ("footway", "pedestrian", "cycleway", "service")
        ):
            label = "plaza"
        elif t.get("landuse") in (
            "plant_nursery",
            "greenhouse_horticulture",
            "orchard",
            "farmland",
            "allotments",
            "farmyard",
            "vineyard",
        ):
            label = t["landuse"]
        elif t.get("railway") == "platform":
            label = "platform"
        elif t.get("aeroway") in ("apron", "helipad"):
            label = t["aeroway"]
        elif t.get("man_made") in ("pier", "breakwater", "quay"):
            label = t["man_made"]
        else:
            continue
        try:
            g = sh.from_wkb(bytes.fromhex(fac.create_multipolygon(e)))
            if not g.is_valid:
                g = sh.make_valid(g)
            g = sh.transform(g, xy)
            if not g.intersects(search):
                continue
        except (RuntimeError, ValueError, sh.GEOSException):
            continue
        for polygon in sh.get_parts(g):
            if polygon.geom_type != "Polygon" or polygon.area < 12 or not sh.dwithin(route, polygon, 340):
                continue
            poly = sh.simplify(polygon, 0.39)

            def ring(g):
                return np.rint(np.array(g.coords)[:-1] * 2).astype(int).ravel().tolist()

            rings = [ring(poly.exterior), *[ring(h) for h in poly.interiors]]
            sid = e.orig_id() if e.from_way() else -e.orig_id()
            polys.append(
                [
                    sid,
                    label,
                    t.get("sport", ""),
                    t.get("surface", ""),
                    t.get("name:ko", t.get("name", "")),
                    rings,
                ]
            )
            counts[label] += 1
    print(counts)
    (cache / "outdoors.json").write_text(
        json.dumps(polys, separators=(",", ":"), ensure_ascii=False), encoding="utf8"
    )


def publish():
    manifest = json.loads((out / "context.json").read_text(encoding="utf8"))
    tiles = {tuple(key): [] for key in manifest["tiles"]}
    zones = json.loads((cache / "outdoors.json").read_text(encoding="utf8"))
    ponds = json.loads((cache / "ponds.json").read_text(encoding="utf8"))
    assert len(ponds) == manifest["counts"]["ponds"]
    assert not {q[0] for q in zones} & {q[0] for q in ponds}
    zones.extend(ponds)
    counts = Counter()
    for sid, label, sport, surface, name, rings in sorted(zones):
        points = [np.array(r).reshape(-1, 2) * 0.5 for r in rings]
        polygon = sh.Polygon(points[0], points[1:])
        if not polygon.is_valid:
            polygon = max(
                (p for p in sh.get_parts(sh.make_valid(polygon)) if p.geom_type == "Polygon"),
                key=lambda p: p.area,
            )
            polygon = sh.set_precision(polygon, 0.5)
            if polygon.geom_type != "Polygon":
                polygon = max(sh.get_parts(polygon), key=lambda p: p.area)

            def ring(g):
                return np.rint(np.array(g.coords)[:-1] * 2).astype(int).ravel().tolist()

            rings = [ring(polygon.exterior), *[ring(h) for h in polygon.interiors]]
        assert polygon.is_valid and not polygon.is_empty, (sid, polygon)
        box = sh.oriented_envelope(polygon)
        corner = np.array(box.exterior.coords)
        directions = np.diff(corner, axis=0)[:2]
        lengths = np.linalg.norm(directions, axis=1) * 0.5
        dx, dz = directions[int(lengths.argmax())]
        yaw = math.atan2(dz, dx) % math.pi
        ext = [
            *polygon.bounds,
            round(box.centroid.x, 2),
            round(box.centroid.y, 2),
            round(max(lengths), 2),
            round(min(lengths), 2),
            round(yaw, 6),
            round(polygon.area),
        ]
        packed = [sid, label, sport, surface, name, rings, ext]
        if len(rings) > 1 and label not in ("farmland", "greenhouse_horticulture", "orchard"):
            # Preserve every hole, including the 23 narrow tree islands
            # within the plaza at the Eulsukdo end of the tour.
            vertices = {
                pair: i
                for i, pair in enumerate(
                    (row[j], row[j + 1]) for row in rings for j in range(0, len(row), 2)
                )
            }
            mesh = sh.constrained_delaunay_triangles(polygon)
            assert abs(mesh.area - polygon.area) < 1e-6
            triangles = []
            for tri in sh.get_parts(mesh):
                a, b, c = (vertices[round(x * 2), round(z * 2)] for x, z in list(tri.exterior.coords)[:3])
                triangles.append(sorted((a, b, c)))
            packed.append([k for triangle in sorted(triangles) for k in triangle])
        x0, z0, x1, z1 = map(lambda d: math.floor(d / 4096), polygon.bounds)
        found = False
        for x in range(x0, x1 + 1):
            for z in range(z0, z1 + 1):
                if (x, z) in tiles and polygon.intersects(
                    sh.box(x * 4096, z * 4096, (x + 1) * 4096, (z + 1) * 4096)
                ):
                    tiles[x, z].append(packed)
                    found = True
        assert found, sid
        counts[label] += 1
    changed = 0
    for (x, z), rows in tiles.items():
        path = out / "land" / f"{x}_{z}.bin"
        data = gzip.decompress(path.read_bytes())
        fields = json.loads(data[OFFSET:])
        if fields[7:8] == [rows] or not rows and len(fields) == 7:
            continue
        assert len(fields) >= 7
        blob = (
            data[:OFFSET]
            + json.dumps(
                [*fields[:7], rows, *fields[8:]], ensure_ascii=False, separators=(",", ":")
            ).encode()
        )
        tmp = path.with_suffix(".bin.tmp")
        tmp.write_bytes(gzip.compress(blob, compresslevel=7, mtime=0))
        tmp.replace(path)
        changed += 1
    manifest["counts"].update(
        plots=len(zones),
        plotTypes=dict(sorted(counts.items())),
        taggedSurfaces=sum(bool(e[3]) for e in zones),
    )
    (out / "context.json").write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf8")
    print("Outdoor surfaces", len(zones), "changed tiles", changed, counts)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        extract(sys.argv[1])
    publish()
