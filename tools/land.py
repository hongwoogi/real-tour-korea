"""Build the travelling map in 4,096 m squares in local EPSG:5179 coordinates.

Each gzip member packs the relief, water level, land cover, signed bank proximity
and vector records for one square. Decoding uses the browser DecompressionStream.
"""

import json
import gzip
import pickle
import math
import itertools
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict, Counter
import requests
import numpy as np
from PIL import Image
import shapely as sh
from scipy import ndimage as nd
from rasterio.features import rasterize
from affine import Affine
from route import project, origin, cache, out
from cover import Cover
from relief import Elevation
from buildings import merge_osm, style, contextualise

with gzip.open(cache / "corridor.pkl.gz", "rb") as f:
    raw = pickle.load(f)
raw["building"] = merge_osm(raw["building"])
with gzip.open(cache / "streetdata.pkl.gz", "rb") as f:
    furniture, boundaries, wire_counts = pickle.load(f)
source = json.loads((out / "route.json").read_text(encoding="utf8"))
route = sh.LineString(source["points"])
directory = out / "land"
directory.mkdir(parents=True, exist_ok=True)
size = 4096


def coords(g, unit=1):
    return np.rint(sh.get_coordinates(g) * unit).astype(int).ravel().tolist()


def coast():
    # Close the two coastal chains on the water side outside the travel area.
    chains = sh.get_parts(sh.line_merge(sh.MultiLineString(raw["coast"])))
    islands = [sh.Polygon(c) for c in chains if c.is_closed]
    for c in chains:
        if c.is_closed:
            continue
        west, bottom, east, top = c.bounds
        if east < -1900:
            islands.append(sh.Polygon([*list(c.coords), (-5800, bottom), (-5800, top)]))
    for c in chains:
        if c.is_closed:
            continue
        west, bottom, east, top = c.bounds
        if west > 200000:
            ring = [*list(c.coords), (218000, 280000), (202000, 280000)]
        elif east > 0:
            ring = [*list(c.coords), (-6200, top), (-6200, bottom)]
        else:
            continue
        sea = sh.Polygon(ring).buffer(0)
        for island in islands:
            if island.intersects(sea):
                sea = sea.difference(island.buffer(0))
        yield sea


ocean = list(coast())
raw["water"].extend(ocean)


def at(x, z):
    return math.floor(x / size), math.floor(z / size)


# All tiles touching the route buffer, with larger features retained on the horizon.
simplified = route.simplify(27)
bounds = sh.buffer(simplified, 2650)
sh.prepare(bounds)
box_set = set()
for x, z in sh.get_coordinates(simplified.segmentize(230)):
    a, b = at(x, z)
    for i, j in itertools.product(range(a - 1, a + 2), range(b - 1, b + 2)):
        if (i, j) not in box_set and bounds.intersects(
            sh.box(i * size, j * size, (i + 1) * size, (j + 1) * size)
        ):
            box_set.add((i, j))
tiles = sorted(box_set, key=lambda b: b[0] ** 2 + b[1] ** 2)


def tile_id(t):
    return str(t[0]) + "_" + str(t[1])


print("land tiles", len(tiles), flush=True)

# Generate the RGB terrain tiles and check missing river polygons in one read.
from hydrology import supplemented

cover = Cover()
water_stats = supplemented(raw, tiles, cover, route)
# Signed distance on the rider's right-hand axis to the nearest mapped shore.
edges = sh.boundary(raw["water"] + raw["supplemental"] + raw["joins"])
tree = sh.STRtree(edges)
s = np.arange(0, route.length + 50, 50)
vertices = sh.get_coordinates(route)
measures = np.r_[0, np.linalg.norm(np.diff(vertices, axis=0), axis=1).cumsum()]


def sample(u):
    return np.column_stack([np.interp(u, measures, dim) for dim in vertices.T])


from river_relief import RiverTerrain, ARA_NORMAL, reject_spikes

river_terrain = RiverTerrain(sample, source["seondong"])
f = sample(s + 21) - sample(s - 21)
p = sample(s)
near = tree.nearest(sh.points(p))
q = sh.get_coordinates(sh.shortest_line(sh.points(p), edges[near]))[1::2]
vec = q - p
shore = np.clip(np.linalg.norm(vec, axis=1), 1, 2400) * np.where(
    f[:, 0] * vec[:, 1] - f[:, 1] * vec[:, 0] < 0, -1, 1
)
print("shore", shore[:15].round().astype(int), flush=True)


def source_xy(x, z):
    lon, lat = project.transform(x + origin[0], origin[1] - z, direction="INVERSE")
    u = (lon + 180) / 360 * 4096
    v = (1 - np.arcsinh(np.tan(np.deg2rad(lat))) / math.pi) / 2 * 4096
    return u, v


dem = {}


def need(keys):
    def fetch(key):
        x, y = key
        path = cache / f"{x}-{y}.png"
        if not path.exists():
            for i in range(4):
                try:
                    r = requests.get(
                        f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/{x}/{y}.png",
                        timeout=24,
                    )
                    r.raise_for_status()
                    path.write_bytes(r.content)
                    break
                except requests.RequestException:
                    if i == 3:
                        raise
        im = np.asarray(Image.open(path), dtype=np.float32)
        return key, im[:, :, 0] * 256 + im[:, :, 1] + im[:, :, 2] / 256 - 32768

    with ThreadPoolExecutor(5) as workers:
        dem.update(workers.map(fetch, keys))


def topo(x, z):
    u, v = source_xy(x, z)
    left = math.floor(u.min() - 0.005)
    top = math.floor(v.min() - 0.005)
    right = math.floor(u.max() + 0.005)
    bottom = math.floor(v.max() + 0.005)
    if any((i, j) not in dem for i in range(left, right + 1) for j in range(top, bottom + 1)):
        need([(i, j) for i in range(left, right + 1) for j in range(top, bottom + 1) if (i, j) not in dem])
    atlas = np.block([[dem[i, j] for i in range(left, right + 1)] for j in range(top, bottom + 1)])
    return nd.map_coordinates(atlas, [(v - top) * 256 - 0.5, (u - left) * 256 - 0.5], order=1)


# Prepare land use polygons and simple raster masks for streets and building sites.
layers = []


def layer(shapes, value):
    gs = sh.simplify(shapes, 2.0)
    layers.append((gs, sh.STRtree(gs), value))


layer(raw["town"], 3)
layer(raw["field"], 4)
layer(raw["wood"], 2)
layer(raw["park"], 5)
layer(raw["joins"], 193)
layer(raw["supplemental"], 129)
# Roadside distances above include all original shorelines. Small isolated
# ponds use a local grade and the actual polygon instead of the 8 m mask.
from ponds import separate

large_water = separate(raw, route)
water_stats["ponds"] = len(raw["water"]) - len(large_water)
layer(large_water, 1)
layer([q[0] for q in raw["road"] + raw["rail"]], 6)
layer([q[0] for q in raw["building"]], 7)
vectors = defaultdict(lambda: [[], [], [], [], []])
for kind, x, z in furniture:
    vectors[at(x, z)][3].append([kind, x, z])
for g, kind, meta in boundaries:
    line = coords(g, 2)
    for box in set(at(*p) for p in g.segmentize(500).coords):
        vectors[box][4].append([line, kind, meta] if meta else [line, kind])
buffers = {}


def select(items, radius):
    if radius not in buffers:
        b = sh.buffer(simplified, radius)
        sh.prepare(b)
        buffers[radius] = b
    return sh.intersects(buffers[radius], [q[0] for q in items])


# Building tags control material and module size. Keep heights when surveyed.
near_houses = select(raw["building"], 625)
far_houses = select(raw["building"], 1700)
counts = Counter(water_stats)
for (g, height, kind, name, code, roof, color, src), nearby, inrange in zip(
    raw["building"], near_houses, far_houses
):
    apartment = kind in ["apartments", "dormitory"] or "아파트" in name
    industrial = kind in ["industrial", "warehouse", "manufacture", "greenhouse", "hangar"]
    tower = kind in ["office", "hotel", "commercial", "retail"]
    if not nearby and (not inrange or not (apartment or height > 16 or g.length > 155)):
        continue
    if g.length < 21 and not height:
        continue
    tag = 1 if apartment else 2 if industrial else 3 if tower else 0
    footprint = g.simplify(0.5 if nearby else 1.4)
    points = coords(footprint, 2)[:-2]
    if len(points) >= 6:
        key = at(*g.coords[0])
        if key not in box_set:
            continue
        if height < 1.5 or height > 560:
            height, code = 0, 0
        counts[["estimated", "tagHeight", "storeys"][code]] += 1
        counts[["osm", "overtureOSM", "eastAsia"][src]] += 1
        outline, hexcol = style(roof, color)
        if outline:
            counts["roofShapes"] += 1
        vectors[key][0].append([points, round(height * 10), tag, code, outline, hexcol, src])
for k, distance in [("bridge", 1570), ("road", 470), ("rail", 480), ("track", 350)]:
    flags = select(raw[k], distance)
    for (g, width, name), valid in zip(raw[k], flags):
        if not valid:
            continue
        bridge = k == "bridge" and width >= 4 and g.length > 23
        if g.length < 12:
            continue
        points = coords(g.simplify(0.91))
        if bridge:
            # Long spans are referred to by every tile they cross. The renderer deduplicates them.
            for box in set(at(*pt) for pt in g.segmentize(512).coords):
                vectors[box][1].append([points, int(width)])
        else:
            for box in set(at(*pt) for pt in g.segmentize(512).coords):
                vectors[box][2].append([points, int(-width if k == "rail" else width)])
counts.update(wire_counts)
contextualise(vectors, tiles, counts)
counts.update(
    dict(
        zip(
            ["buildings", "bridges", "roads", "features", "boundaries"],
            map(int, np.sum([[len(a) for a in vectors[t]] for t in tiles], axis=0)),
        )
    )
)
print("local vectors", counts, flush=True)


def encode(t):
    tx, tz = t
    x = tx * size
    z = tz * size
    # Extra halo ensures that shoreline and smoothed water levels agree across tile boundaries.
    pad = 256
    width = (size + 2 * pad) // 8 + 1
    transform = Affine(8, 0, x - pad - 4, 0, 8, z - pad - 4)
    area = sh.box(x - pad - 8, z - pad - 8, x + size + pad + 8, z + size + pad + 8)
    land = np.zeros((width, width), dtype=np.uint8)
    for shapes, tree, kind in layers:
        ids = tree.query(area)
        if len(ids):
            rasterize(
                shapes[ids], out=land, default_value=kind, transform=transform, all_touched=kind in (6, 7)
            )
        if kind == 1:
            bodies = land.copy()
            wet = (land & 63) == 1
    land[wet] = bodies[wet]
    counts["waterJoinCells"] += int(np.count_nonzero(land[32:-33, 32:-33] == 193))
    counts["waterCells"] += int(np.count_nonzero(land[32:-33, 32:-33] == 129))
    counts["mappedWaterCells"] += int(np.count_nonzero(land[32:-33, 32:-33] == 1))
    if wet.any() and not wet.all():
        near = nd.distance_transform_edt(~wet) - nd.distance_transform_edt(wet)
        water_distance = np.sign(near) * (np.abs(near) - 0.5) * 8
    else:
        water_distance = np.full_like(land, -80 if wet.all() else 80, dtype=np.int8)
    # Sample the DEM at 32 m and estimate a low-pass water surface from low-lying cells.
    grid = np.arange(-pad - 32, size + pad + 33, 32)
    xx, zz = np.meshgrid(grid + x, grid + z)
    base = topo(xx, zz)
    recent = elevation.sample(xx, zz)
    spikes = reject_spikes(base, recent)
    xx, zz, base, recent = (a[1:-1, 1:-1] for a in (xx, zz, base, recent))
    rel = np.where(np.isfinite(recent), 0.68 * recent + 0.32 * base, base)
    trust, canal = river_terrain.blend(xx, zz)
    trust = np.maximum(trust, spikes)
    stats = spikes[8:-9, 8:-9]
    counts["rejectedDEM"] += int(np.count_nonzero(stats > 0.999))
    counts["softenedDEM"] += int(np.count_nonzero((stats > 0) & (stats <= 0.999)))
    rel += trust * np.where(np.isfinite(recent), recent - rel, 0.0)
    river = wet[::4, ::4]
    lower = nd.minimum_filter(np.where(river, rel, 9999.0), size=7)
    low = nd.minimum_filter(rel, size=7)
    lower = np.where(lower > 9000.0, low, lower)
    level = nd.gaussian_filter(lower, 1.37) - 0.35
    if tx <= 0 or (x > 201000 and z > 262000):
        level = np.where(level < 2, 0, level)
    level = np.maximum(level, 0)
    level += canal * (ARA_NORMAL - level)
    rel = np.maximum(nd.gaussian_filter(rel, 0.46), 0)

    def heights(src):
        a = np.rint(src[8:-8, 8:-8] * 10).astype("<i2")
        return np.diff(a, axis=1, prepend=np.zeros((len(a), 1), dtype="<i2")).astype("<i2").tobytes()

    # 129*129 delta-encoded int16 grids, then two 513*513 categorical / distance grids.
    data = heights(rel) + heights(level)
    data += land[32:-32, 32:-32].tobytes()
    data += np.clip(water_distance[32:-32, 32:-32], -80, 80).astype(np.int8).tobytes()
    data += cover.read(x, z).tobytes()
    data += json.dumps(vectors[t], separators=(",", ":")).encode()
    blob = gzip.compress(data, compresslevel=7, mtime=0)
    (directory / (tile_id(t) + ".bin")).write_bytes(blob)
    return len(blob)


total = 0
elevation = Elevation()
for i, t in enumerate(tiles):
    total += encode(t)
    if i % 30 == 0:
        print(i, t, round(total / 1e6, 1), "MB", flush=True)


def output_json(name, obj):
    (out / name).write_text(json.dumps(obj, separators=(",", ":")), encoding="utf8")


output_json(
    "context.json",
    dict(
        shore=shore.round().astype(int).tolist(),
        tiles=tiles,
        counts=counts,
        dem=["Copernicus GLO-30", "Mapzen Terrarium"],
    ),
)
print(len(tiles), "tiles,", round(total / 1e6, 2), "MB", len(dem), "elevation tiles", flush=True)
