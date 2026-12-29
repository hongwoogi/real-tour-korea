"""Recover missing water polygons in the travelling corridor.

The inventory and remote sensing have different dates. Preserve the complete
mapped shoreline including islands. Only extend it where persistent water and
spectral evidence agree beyond the mapped margins. The source rasters share
Sentinel-2 ancestry, so the second check is not independent verification.
"""

import json
import numpy as np
from affine import Affine
from scipy import ndimage as nd
import shapely as sh
from shapely.geometry import shape
from rasterio.features import rasterize, shapes

from route import out
import colour

TILE = 4096
PIXEL = 8
SIDE = TILE // PIXEL


def ground_track(route):
    ways = json.loads((out / "ways.json").read_bytes())
    xy = sh.get_coordinates(route)
    measures = np.r_[0, np.linalg.norm(np.diff(xy, axis=0), axis=1).cumsum()]
    ranges = np.searchsorted(np.array([w[0] for w in ways]), 0.5 * (measures[1:] + measures[:-1])) - 1
    plain = np.array([w[3] == 0 for w in ways])[ranges]
    return sh.linestrings(np.stack((xy[:-1][plain], xy[1:][plain]), axis=1))


def join_channels(channels, extra, shore, reserved, ridden):
    """Narrow gaps left by dry zones, bridge decks and mixed pixels.

    Sample transverse profiles along named and unnamed OSM rivers. Only join
    flanking observations on the same river. Keep the estimate conservative
    and flag it separately from every optically supported cell.
    """
    from shapely.ops import substring

    water = sh.STRtree(extra)
    joins = []
    count = 0
    for river, _, _, kind, _ in channels:
        if kind != "river" or river.length < 90 or not len(water.query(river, predicate="intersects")):
            continue
        xy = sh.get_coordinates(river)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
        m = np.arange(0, s[-1], 8)
        center = np.column_stack([np.interp(m, s, dim) for dim in xy.T])
        tangent = np.gradient(center, axis=0)
        normal = np.column_stack([-tangent[:, 1], tangent[:, 0]])
        normal /= np.maximum(np.linalg.norm(normal, axis=1)[:, None], 0.0001)
        offsets = np.arange(-64, 65, 8)
        cross = center[:, None, :] + normal[:, None, :] * offsets[None, :, None]
        wet = np.zeros((len(center), len(offsets)), bool)
        ids, _ = water.query(sh.points(cross.reshape(-1, 2)), predicate="within")
        wet.reshape(-1)[ids] = True
        supported = (wet[:, 6:11].sum(axis=1) >= 2) & (wet.sum(axis=1) >= 3)
        spans = np.flatnonzero(np.diff(np.r_[False, ~supported, False])).reshape(-1, 2)
        for a, b in spans:
            if a < 4 or b + 4 > len(m) or b - a > 90:
                continue
            if supported[a - 4 : a].sum() < 3 or supported[b : b + 4].sum() < 3:
                continue
            # The two profiles must bracket a genuine interruption. Do not
            # overwrite an island inside a mapped body or a mapped channel.
            path = substring(river, m[a - 2], m[b + 1])
            if len(shore.query(path, predicate="dwithin", distance=24)):
                continue
            profiles = wet[np.r_[a - 4 : a, b : b + 4]].sum(axis=1)
            half = float(np.clip(np.median(profiles) * 8 * 0.34, 7, 24))
            candidate = path.buffer(half, quad_segs=3)
            for layer, margin in ((ridden, 12), (reserved, 6)):
                ids = layer.query(candidate, predicate="dwithin", distance=margin)
                if len(ids):
                    candidate = candidate.difference(sh.union_all(sh.buffer(layer.geometries[ids], margin)))
            pieces = [g for g in sh.get_parts(candidate) if g.area >= 220]
            if pieces:
                count += 1
                joins.extend(pieces)
    return joins, count


def supplemented(raw, tiles, cover, route):
    shore = sh.STRtree(raw["water"])
    # OSM lines can indicate a narrow channel even where both banks are
    # absent. Never invent a fixed width from the centreline alone.
    river = sh.STRtree([r[0] for r in raw["channels"]])
    reserved = sh.STRtree([p[0] for name in ("road", "rail", "track", "building") for p in raw[name]])
    ridden = sh.STRtree(ground_track(route))
    parts = []

    def observe(i, j, bands):
        ox, oz = i * TILE, j * TILE
        # Align each 8 m sample with the centre of the colour texel. The
        # terrain output later samples these shapes at grid intersections.
        land = cover.read(ox + 4, oz + 4, spacing=PIXEL)[:-1, :-1]
        water = land == 80
        if not np.any(water):
            return
        _, g, _, nir = bands
        pad = 8
        bounds = sh.box(ox - pad * 8, oz - pad * 8, ox + TILE + pad * 8, oz + TILE + pad * 8)
        affine = Affine(8, 0, ox, 0, 8, oz)

        def mask(index, radius=0, touched=False):
            ids = index.query(bounds)
            if not len(ids):
                return np.zeros((SIDE, SIDE), bool)
            labels = rasterize(
                index.geometries[ids],
                out_shape=(SIDE + 2 * pad,) * 2,
                default_value=1,
                dtype="uint8",
                transform=affine * Affine.translation(-pad, -pad),
                all_touched=touched,
            )
            flags = nd.maximum_filter(labels, 2 * radius + 1) if radius else labels
            return flags[pad:-pad, pad:-pad].astype(bool)

        mapped = mask(shore)
        far = ~nd.maximum_filter(mapped, size=7)
        if np.count_nonzero(water & far) < 3:
            return
        channels = mask(river, 4, True)
        # A green / near-IR ratio tolerating mixed bank pixels. Require a
        # stronger signal outside OSM waterways and reject dark no-data.
        candidate = (
            water & (nir > 0.001) & (g > 0.002) & (nir < 0.15) & (g > nir * np.where(channels, 0.61, 0.82))
        )
        if not (candidate & far).any():
            return
        # Patch a single mixed pixel only if it is water in WorldCover.
        candidate |= water & (nd.convolve(candidate.astype("u1"), np.ones((3, 3), "u1")) >= 6)
        candidate &= ~(mapped | mask(reserved, 0, True) | mask(ridden, 1, True))
        components, n = nd.label(candidate)
        if not n:
            return
        sizes = np.bincount(components.flat)
        supported = np.bincount(components[channels & far], minlength=n + 1)
        outside = np.bincount(components[far], minlength=n + 1)
        # Exclude one-pixel slivers at already surveyed banks. Require a
        # substantial body away from recorded river lines, e.g. a reservoir.
        use = (sizes >= 9) & ((supported >= 3) | ((sizes >= 32) & (outside >= 15)))
        use[0] = False
        if not np.any(use):
            return
        result = use[components]
        for geom, _ in shapes(result.astype("u1"), mask=result, transform=affine):
            parts.append(shape(geom))

    colour.process(tiles, observe)
    # Join tile cuts before simplification, including at district boundaries.
    # Round off source pixel stair-steps while keeping channels passable.
    merged = sh.union_all(sh.buffer(parts, 0))
    outlines = sh.get_parts(merged)
    extra = []
    for polygon in outlines:
        curved = polygon.simplify(3.25).buffer(3.7, quad_segs=2).buffer(-3.7, quad_segs=2).simplify(1.65)
        for item in sh.get_parts(curved):
            if item.area > 440:
                extra.append(item)
    raw["supplemental"] = extra
    with_channel = np.unique(river.query(extra, predicate="dwithin", distance=36)[0])
    fills, count = join_channels(raw["channels"], extra, shore, reserved, ridden)
    raw["joins"] = fills
    stats = {"waterFeatures": len(extra), "waterChannels": len(with_channel), "waterJoins": count}
    print("Water inferred from persistent and spectral masks", stats, flush=True)
    return stats
