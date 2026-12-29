"""Blend Seoul's 1:5000 contours and spot elevations into the riverside DEM.

The reference heights describe points, not an entire road deck. Keep the
horizontal alignment immutable and validate with withheld spot elevations.
Run after land.py, before trace.mjs and the bridge/approach solvers.
"""

from base64 import b64encode, b64decode
from collections import defaultdict
import gzip
import json
import pickle
import math
from zipfile import ZipFile

import numpy as np
import pyogrio
from pyproj import Transformer
from scipy.spatial import cKDTree, Delaunay
import scipy.ndimage as nd
import shapely as sh

from city_services import fetch
from route import out, origin, cache
from structures import OFFSET

SIZE = 4096
N = 129**2
SOURCE = "OA-22241.zip"
# Padding is necessary at both ends for unbiased triangles on the edges.
EDGE = 1700


def smooth(x):
    t = np.clip(x, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def survey():
    return fetch(
        SOURCE,
        "inf/nio_download.do?&useCache=false",
        {"infId": "OA-22241", "seq": 2, "seqNo": "", "infSeq": 1},
        "OA-22241/F/1/datasetView.do",
    )


def read(filename, layer, route=None):
    with ZipFile(filename) as archive:
        name = next(n for n in archive.namelist() if n.endswith("/" + layer + ".shp"))
    meta, _, wkb, fields = pyogrio.raw.read("/vsizip/" + filename.as_posix() + "/" + name, encoding="cp949")
    assert meta["crs"] == "EPSG:5174"
    values = fields[list(meta["fields"]).index("HEIGHT")]
    shape = sh.from_wkb(wkb)
    # Preserve the old Korean datum of the source shapefiles. A newer
    # central belt projection has a similar name with different offsets.
    conversion = Transformer.from_crs(5174, 5179, always_xy=True)
    if route is not None:
        x, y = conversion.transform(route[:, 0] + origin[0], origin[1] - route[:, 1], direction="INVERSE")
        around = sh.LineString(np.c_[x, y]).simplify(30).buffer(EDGE + 100)
        sh.prepare(around)
        keep = sh.intersects(around, shape)
        shape = sh.intersection(sh.simplify(shape[keep], 0.65), around)
        shape = sh.segmentize(shape, 9)
        ids = np.flatnonzero(keep)
    else:
        ids = np.arange(len(shape))
    xy, ix = sh.get_coordinates(shape, return_index=True)
    e, n = conversion.transform(*xy.T)
    uid = ids[ix]
    return np.c_[e - origin[0], origin[1] - n], values[uid], uid, len(wkb)


def partition(positions):
    cells = defaultdict(list)
    for i, tile in enumerate(np.floor_divide(positions, SIZE).astype(int)):
        cells[tuple(tile)].append(i)
    return cells


def construction_decks():
    # A bridge closed for reconstruction does not appear in the list of
    # rendered spans, but its former deck can still be a spot height in
    # the older survey. Keep these as obstacles for the survey only.
    with gzip.open(cache / "network.pkl.gz", "rb") as stream:
        nodes, ways = pickle.load(stream)
    for refs, tags, _ in ways.values():
        if tags.get("highway") != "construction" or tags.get("bridge", "no") == "no":
            continue
        try:
            width = float(tags.get("width", tags.get("width:carriageway", 0)))
        except ValueError:
            width = 0
        if not 1 <= width < 70:
            lanes = tags.get("lanes", "")
            width = min(int(lanes) * 3.25, 40) if lanes.isdigit() else 7
        yield tuple(v for node in refs for v in nodes[node]), width


class Landscape:
    def __init__(self, anchors, manifest):
        self.keys = []
        self.data = {}
        ways = {}
        for x, z in manifest["tiles"]:
            center = np.array([x + 0.5, z + 0.5]) * SIZE
            if anchors.query(center)[0] > EDGE + SIZE * 0.71 + 80:
                continue
            key = (x, z)
            self.keys.append(key)
            data = gzip.decompress((out / "land" / f"{x}_{z}.bin").read_bytes())
            dem = np.frombuffer(data, "<i2", N * 2).reshape(2, 129, 129).cumsum(axis=2) * 0.1
            bank = np.frombuffer(data, "i1", 513**2, 4 * N + 513**2).reshape(513, 513)
            self.data[key] = [*dem, bank]
            for line, width, *_ in json.loads(data[OFFSET:])[1]:
                ways[tuple(line)] = width
        for line, width in construction_decks():
            if any(
                (math.floor(x / SIZE), math.floor(z / SIZE)) in self.data
                for x, z in zip(line[::2], line[1::2])
            ):
                ways[line] = width
        self.geometry = [sh.LineString(np.asarray(line).reshape(-1, 2)) for line in ways]
        self.decks = sh.STRtree(self.geometry)
        self.half = np.asarray(list(ways.values())) * 0.5

    def obstacles(self, xy):
        pts = sh.points(xy)
        a, b = self.decks.query(pts, predicate="dwithin", distance=self.half.max() + 4)
        mask = sh.distance(pts[a], self.decks.geometries[b]) <= self.half[b] + 3
        on = np.zeros(len(pts), dtype=bool)
        on[a[mask]] = True
        return on

    def base(self, xy):
        data = np.full((len(xy), 3), np.nan)
        for tile, ids in partition(xy).items():
            if tile not in self.data:
                continue
            q = (xy[ids] - np.array(tile) * SIZE).T[::-1]
            for j, raster in enumerate(self.data[tile]):
                data[ids, j] = nd.map_coordinates(
                    raster, q / (8 if j == 2 else 32), order=1, mode="nearest", output=np.float64
                )
        return data.T


class Survey:
    def __init__(self, data, manifest):
        self.profile = np.asarray(data["profile"]) * 0.01
        self.stations = np.arange(len(self.profile)) * data["step"]
        pts = np.asarray(data["points"])
        arc = np.r_[0, np.linalg.norm(np.diff(pts, axis=0), axis=1).cumsum()]
        chain = np.arange(18500, 68500, 4)
        path = np.column_stack([np.interp(chain, arc, p) for p in pts.T])
        self.centre = cKDTree(path)
        self.base = Landscape(self.centre, manifest)
        filename = survey()
        xy, h, uid, self.spot_total = read(filename, "N3P_F002")
        sep, index = self.centre.query(xy, distance_upper_bound=EDGE)
        region = sep < EDGE
        xy = xy[region]
        h = h[region]
        uid = uid[region]
        self.m = chain[index[region]]
        self.distance = sep[region]
        self.pos = xy
        self.heights = h
        self.ids = uid
        coarse, water, bank = self.base.base(xy)
        self.coarse = coarse
        self.wet = (bank < 0) | ~np.isfinite(coarse)
        self.over = self.base.obstacles(xy)
        clear = ~(self.over | self.wet) & (self.ids % 5 != 3)
        # Keep low points at an underpass. Discard bridges, flyovers and
        # locations on water when building the underlying bare ground.
        dist, near = cKDTree(xy[clear]).query(xy, k=6)
        local = np.percentile(h[clear][near], 38, axis=1)
        self.elevated = self.over & ((h - local > 3.25) | (dist[:, 1] > 200))
        self.keep = ~(self.elevated | self.wet)
        q, y, ids, self.line_total = read(filename, "N3L_F001", path)
        # Reduce dense vertices while preserving exact contour levels.
        _, keys = np.unique(np.c_[np.rint(q / 3.8), y], axis=0, return_index=True)
        keys = keys[self.centre.query(q[keys], distance_upper_bound=EDGE)[0] < EDGE]
        self.lines = q[keys]
        self.levels = y[keys]
        self.nlines = len(np.unique(ids[keys]))
        self.line_ids = ids[keys]
        self.path = path
        self.marks = chain
        self.station = np.interp(self.m, self.stations, self.profile)
        print(
            "Seoul",
            len(h),
            "spot elevations, usable",
            int(self.keep.sum()),
            "elevated",
            int(self.elevated.sum()),
            "wet",
            int(self.wet.sum()),
            self.nlines,
            "contours,",
            len(self.lines),
            "vertices",
        )


def load():
    data = json.loads((out / "route.json").read_bytes())
    meta = json.loads((out / "context.json").read_bytes())
    return Survey(data, meta), data, meta


class Relief:
    def __init__(self, t, used):
        points = np.r_[t.pos[used], t.lines]
        z = np.r_[t.heights[used], t.levels]
        _, i = np.unique(np.round(points, 2), axis=0, return_index=True)
        self.xy = points[i]
        self.height = z[i]
        self.mesh = Delaunay(self.xy)
        self.centre = t.centre

    def surface(self, p, base, sep):
        # The triangular mesh is local. Fade out when a long edge across
        # the river / city boundary cannot be supported by points nearby.
        cell = self.mesh.find_simplex(p)
        transform = self.mesh.transform[cell]
        ab = np.einsum("ijk,ik->ij", transform[:, :2], p - transform[:, 2])
        w = np.column_stack([ab, 1 - ab.sum(axis=1)])
        tri = self.mesh.simplices[cell]
        estimates = (w * self.height[tri]).sum(axis=1)
        length = np.linalg.norm(p[:, None] - self.xy[tri], axis=2)
        spacing = (w * length).sum(axis=1)
        confidence = (1 - smooth((spacing - 98) / 103)) * (1 - smooth((sep - 1160) / 310))
        confidence[cell < 0] = 0
        return base + (estimates - base) * confidence, confidence


def table(x, z, count, step):
    i = np.arange(count) * step
    return np.stack(np.meshgrid(i + SIZE * x, i + SIZE * z), axis=-1).reshape(-1, 2)


def sample(grid, xy, key, step):
    coords = (xy - np.asarray(key) * SIZE).T[::-1] / step
    return nd.map_coordinates(grid, coords, order=1, mode="nearest", output=np.float64)


def base8(tile):
    # Upsample the 32 m grid at the exact same nodes as the client.
    step = np.arange(513) * 0.25
    v, u = np.meshgrid(step, step)
    return nd.map_coordinates(tile, [u, v], order=1, mode="nearest")


class MeshGrid:
    def __init__(self, t, model):
        self.ground = {}
        self.detail = {}
        self.quality = {}
        coarse_samples = 0
        real_cells = 0
        for tile in t.base.keys:
            current = t.base.data[tile][0]
            xy = table(*tile, 129, 32)
            sep = model.centre.query(xy, distance_upper_bound=1470)[0]
            use = sep < 1470
            if not use.any():
                continue
            ground = current.copy()
            height, prob = model.surface(xy[use], current.ravel()[use], sep[use])
            if not (prob > 0).any():
                continue
            ground.ravel()[use] = np.rint(height * 10) * 0.1
            self.ground[tile] = ground
            confidence = np.zeros_like(current, dtype="u1")
            confidence.ravel()[use] = np.clip(np.rint(prob * 15), 0, 15).astype("u1")
            self.quality[tile] = confidence
            coarse_samples += int((confidence[:-1, :-1] > 0).sum())
            if not (sep < 490).any():
                continue
            # The distant shell reads the coarse grid. Store only a signed
            # residual at near range, in 0.1 m units, with a feathered seam.
            xy = table(*tile, 513, 8)
            coarse = base8(ground)
            sep = model.centre.query(xy, distance_upper_bound=480)[0]
            use = sep < 480
            y, q = model.surface(xy[use], coarse.ravel()[use], sep[use])
            delta = (y - coarse.ravel()[use]) * (1 - smooth((sep[use] - 340) / 140))
            detail = np.zeros_like(coarse, dtype="i1")
            detail.ravel()[use] = np.clip(np.rint(delta * 10), -127, 127).astype("i1")
            detail[::4, ::4] = 0
            real_cells += np.count_nonzero(detail[:-1, :-1])
            if detail.any():
                self.detail[tile] = detail
        self.coarse_samples = coarse_samples
        self.real_cells = int(real_cells)
        print(
            "Terrain",
            coarse_samples,
            "coarse nodes and",
            real_cells,
            "fine offsets from",
            len(self.detail),
            "tiles",
            flush=True,
        )

    def sample(self, xy, base):
        result = base.copy()
        weight = np.zeros_like(result)
        for key, indices in partition(xy).items():
            if key not in self.ground:
                continue
            result[indices] = sample(self.ground[key], xy[indices], key, 32)
            weight[indices] = sample(self.quality[key], xy[indices], key, 32) / 15
            if key in self.detail:
                result[indices] += sample(self.detail[key], xy[indices], key, 8) * 0.1
        return result, weight


def residuals(test, old, new):
    def summary(a):
        return [round(float(v), 3) for v in (np.mean(a), np.median(a), np.percentile(a, 90))]

    return dict(count=len(test), old=summary(abs(test - old)), updated=summary(abs(test - new)))


def test(t):
    # A reproducible holdout for validating the packed grid, never used
    # for fitting the evaluation mesh. Exclude locations on bridges.
    check = (t.ids % 5 == 3) & (t.distance <= 900) & t.keep & ~t.over
    model = Relief(t, t.keep & ~check)
    mesh = MeshGrid(t, model)
    prediction, _ = mesh.sample(t.pos[check], t.coarse[check])
    scores = residuals(t.heights[check], t.coarse[check], prediction)
    profile, _, _ = ride(t, mesh, t.keep & ~check)
    nearby = check & (t.distance <= 10)
    scores["road"] = residuals(
        t.heights[nearby], t.station[nearby], np.interp(t.m[nearby], t.stations, profile)
    )
    print("Withheld", scores, flush=True)
    return scores


def ride(t, grid, active):
    ways = json.loads((out / "ways.json").read_bytes())
    spans = [(a[0], b[0]) for a, b in zip(ways, ways[1:]) if a[3] in (1, 2) and 18000 < a[0] < 68500]
    selected = (t.stations >= 18500) & (t.stations < 68500)
    s = t.stations[selected]
    old = t.profile[selected]
    p = np.column_stack([np.interp(s, t.marks, q) for q in t.path.T])
    approx, weight = grid.sample(p, old)
    # Point estimates very close to a mapped path give its elevation more
    # directly than interpolation across an embankment. Only make short,
    # smoothly varying corrections close to those reference heights.
    usable = active & (t.distance <= 10)
    for a, b in spans:
        usable &= (t.m < a - 12) | (t.m > b + 12)
    nearby = t.m[usable]
    distance = abs(s[:, None] - nearby)
    support = np.exp(-0.5 * (distance / 61) ** 2) * np.exp(-0.5 * (t.distance[usable] / 6) ** 2)
    weight_sum = support.sum(axis=1)
    reference = support @ t.heights[usable] / np.maximum(weight_sum, 1e-8)
    follow = np.minimum(0.93, weight_sum * 1.14) * smooth((weight_sum - 0.005) / 0.09)
    target = approx + np.clip(reference - approx, -5, 5) * follow
    # Avoid transferring water surfaces, buildings or the roof over the
    # path to a bridge deck. Preserve the vertical alignment from relief.py.
    preserve = np.zeros_like(old)
    for a, b in spans:
        preserve = np.maximum(preserve, 1 - smooth((np.maximum(a - s, s - b) - 12) / 66))
    confidence = weight * (1 - preserve) * smooth((s - 19000) / 540) * smooth((66900 - s) / 540)
    med = nd.median_filter(target, 13, mode="nearest")
    target = nd.gaussian_filter1d(np.clip(target, med - 0.95, med + 0.95), 2.33, mode="nearest")
    target = old + confidence * (target - old)
    # Bound the grade of new approaches without moving deck endpoints.
    fixed = (preserve > 0.999) | (confidence < 0.01)
    margin = np.where(s > 59900, 1.05, 0.69)
    y = target.copy()
    for flip in (False, True, False):
        for i in range(len(y) - 2, -1, -1) if flip else range(1, len(y)):
            if fixed[i]:
                continue
            j = i + 1 if flip else i - 1
            y[i] = max(y[j] - margin[i], min(y[j] + margin[i], y[i]))
    y += smooth(confidence) * 0.86 * (nd.gaussian_filter1d(y, 1.36) - y)
    result = t.profile.copy()
    result[selected] = np.round(y, 2)
    support = np.zeros_like(t.stations, dtype="u1")
    support[selected] = np.round(confidence * 15).astype("u1")
    return result, support, usable


def encode(grid):
    if grid is None:
        return "", 0
    # Overlap one row and column. Each 128 m square is self-contained and
    # costs a single table lookup even when interpolation spans its edge.
    indices = []
    values = []
    for j in range(32):
        for i in range(32):
            cell = grid[j * 16 : j * 16 + 17, i * 16 : i * 16 + 17]
            if cell.any():
                values.append(cell.tobytes())
                indices.append(j * 32 + i)
    if not indices:
        return "", 0
    table = np.asarray([len(indices), *indices], "<u2").tobytes()
    binary = table + b"".join(values)
    return b64encode(binary).decode("ascii"), len(binary)


def read_offsets(fields):
    if len(fields) < 12 or not fields[11] or not fields[11][1]:
        return None
    blob = b64decode(fields[11][1])
    count = int.from_bytes(blob[:2], "little")
    keys = np.frombuffer(blob, "<u2", count, 2)
    values = np.frombuffer(blob, "i1", offset=2 + count * 2).reshape(count, 17, 17)
    patch = np.zeros((513, 513), dtype="i1")
    for slot, d in zip(keys, values):
        y, x = divmod(int(slot), 32)
        patch[y * 16 : y * 16 + 17, x * 16 : x * 16 + 17] = d
    return patch


def compare_plans(data, old_profile):
    # Existing GPX elevations are a second comparison, not surveyed road
    # heights. The same points and 18 m gate are used for both profiles.
    from audit import gps
    from rebuild import TRACKS, pinned_download

    p = np.asarray(data["points"])
    length = np.r_[0, np.linalg.norm(np.diff(p, axis=0), axis=1).cumsum()]
    part = (length > 18000) & (length < 69000)
    edge = sh.LineString(p[part])
    start = length[part][0]
    s = np.arange(len(old_profile)) * data["step"]
    new_profile = np.asarray(data["profile"]) * 0.01
    scores = {}
    for name in ("bikem", "ridy-599", "sprocketry"):
        key = name + ".gpx"
        path = pinned_download(key, TRACKS[key])
        line, height = gps(path)
        points = sh.points(sh.get_coordinates(line))
        keep = sh.dwithin(edge, points, 18) & np.isfinite(height)
        measures = start + sh.line_locate_point(edge, points[keep])
        selected = (measures >= 18500) & (measures < 68500)
        scores[name] = residuals(
            height[keep][selected],
            np.interp(measures[selected], s, old_profile),
            np.interp(measures[selected], s, new_profile),
        )
    return scores


def write(t, grid, data, meta, score):
    y, support, used = ride(t, grid, t.keep)
    assert np.max(abs(np.diff(y))) * 10 <= 12.3
    assert np.max(abs(y - t.profile)) < 24
    flags = np.where(t.wet, 2, np.where(t.elevated, 1, np.where(used, 3, 0)))
    around = t.distance < 480
    ids = np.flatnonzero(around)
    local = partition(t.pos[ids])
    count = 0
    sizes = []
    for tile in grid.ground.keys() | local.keys():
        x, z = tile
        if tile not in t.base.data:
            continue
        path = out / "land" / f"{x}_{z}.bin"
        raw = gzip.decompress(path.read_bytes())
        fields = json.loads(raw[OFFSET:])
        if tile in grid.ground:
            ground = grid.ground[tile]
            heights = np.rint(ground * 10).astype("<i2")
            diff = np.diff(heights, axis=1, prepend=np.zeros((len(heights), 1), dtype="<i2")).astype("<i2")
            raw = diff.tobytes() + raw[2 * N :]
            confidence = np.pad(grid.quality[tile].ravel(), (0, 1))
            confidence = b64encode((confidence[::2] + 16 * confidence[1::2]).tobytes()).decode()
        else:
            confidence = ""
        code, length = encode(grid.detail.get(tile))
        if length:
            sizes.append(length)
        rows = []
        if tile in local:
            for i in ids[local[tile]]:
                u, v = np.rint((t.pos[i] - np.asarray(tile) * SIZE) * 10).astype(int)
                rows.extend(
                    [int(u), int(v), round(float(t.heights[i]) * 100), int(flags[i]), int(t.ids[i]) + 1]
                )
                count += 1
        while len(fields) < 9:
            fields.append([])
        while len(fields) < 11:
            fields.append(None)
        fields[11:12] = [[confidence, code, rows]]
        content = raw[:OFFSET] + json.dumps(fields, separators=(",", ":"), ensure_ascii=False).encode()
        tmp = path.with_suffix(".bin.tmp")
        tmp.write_bytes(gzip.compress(content, compresslevel=7, mtime=0))
        tmp.replace(path)
    data["profile"] = np.rint(y * 100).astype(int).tolist()
    first, last = np.flatnonzero(support)[[0, -1]]
    # Store confidence on the existing 10 m route profile, as runs so the
    # accuracy panel can distinguish bridge decks from terrain estimates.
    mask = (support > 0).astype(int)
    starts = np.flatnonzero(np.diff(mask, prepend=0) == 1)
    ends = np.flatnonzero(np.diff(mask, append=0) == -1)
    runs = np.column_stack([starts, ends]) * data["step"]
    selected = (t.marks >= t.stations[first]) & (t.marks <= t.stations[last])
    assert selected.any()
    result = dict(
        points=t.spot_total,
        contours=t.line_total,
        localPoints=len(t.pos),
        usable=int(t.keep.sum()),
        nearby=int(used.sum()),
        inMap=count,
        localContours=t.nlines,
        coarse=grid.coarse_samples,
        fine=grid.real_cells,
        tiles=len(sizes),
        gridBytes=sum(sizes),
        peakBytes=max(sizes),
        confidenceRuns=runs.tolist(),
        samples=int(mask.sum()),
        validation=score,
    )
    result["gps"] = compare_plans(data, t.profile)
    meta["terrainSurvey"] = result
    meta["dem"].append("Seoul OA-22241")
    (out / "route.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    (out / "context.json").write_text(
        json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(
        "Ground and track",
        count,
        "map points",
        int(mask.sum()),
        "profile samples",
        int(used.sum()),
        "path controls",
        sum(sizes),
        "bytes",
        max(sizes),
        "max",
    )


if __name__ == "__main__":
    survey_data, data, meta = load()
    if "terrainSurvey" in meta:
        raise RuntimeError("Use the output of land.py and relief.py before fusing survey data")
    validation = test(survey_data)
    if validation["updated"][0] >= validation["old"][0]:
        raise ValueError("Municipal terrain check failed")
    mesh = MeshGrid(survey_data, Relief(survey_data, survey_data.keep))
    write(survey_data, mesh, data, meta, validation)
