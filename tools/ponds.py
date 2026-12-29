"""Keep small isolated basins as vector shorelines, separate from river stages."""

import json

import numpy as np
import shapely as sh

from route import cache


def separate(raw, route):
    # hydrology.supplemented has already used all OSM outlines as exclusions.
    # Do not select river channels, adjacent basins or water crossed by the ride.
    water = raw["water"]
    info = raw["water_info"]
    index = sh.STRtree(water + raw["supplemental"] + raw["joins"])
    lines = sh.STRtree([q[0] for q in raw["channels"]])
    sh.prepare(route)
    detached = set()
    rows = []
    for i, (geometry, (sid, kind, channel, name)) in enumerate(zip(water, info)):
        if channel or kind not in ("", "pond", "lake", "reservoir", "basin", "pool"):
            continue
        if geometry.area > 9000 or not sh.dwithin(route, geometry, 340) or sh.dwithin(route, geometry, 8):
            continue
        if len(index.query(geometry, predicate="dwithin", distance=14)) != 1:
            continue
        if len(lines.query(geometry, predicate="dwithin", distance=6)):
            continue
        parts = sh.get_parts(geometry)
        if len(parts) != 1 or parts[0].geom_type != "Polygon":
            continue
        poly = sh.set_precision(sh.simplify(parts[0], 0.25), 0.5)
        if poly.geom_type != "Polygon" or poly.is_empty or not poly.is_valid:
            continue
        if abs(poly.area / geometry.area - 1) > 0.06:
            continue

        def pack(ring):
            return np.rint(np.array(ring.coords)[:-1] * 2).astype(int).ravel().tolist()

        rings = [pack(poly.exterior), *[pack(h) for h in poly.interiors]]
        rows.append([sid, "pond", "", "", name, rings])
        detached.add(i)
    assert len(rows) == len(set(row[0] for row in rows))
    # Any change to the hydrology or the route invalidates the intermediate.
    (cache / "ponds.json").write_text(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print("Separate water polygons", len(detached), flush=True)
    return [shape for i, shape in enumerate(water) if i not in detached]
