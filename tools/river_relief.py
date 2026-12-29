"""Resolve narrow waterside paths where one DEM follows a nearby ridge.

Only used by the offline build. Distances are EPSG:5179 metres along version 7.
Photo checks establish the side of a cutting and continuity, not survey heights.
"""

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

# Incheon Institute, 경인아라뱃길 명소화 방안, p.224 (main channel).
ARA_NORMAL = 2.70
# Interior control, OSM way, window, transition length. Abort on a route change.
BANKS = [
    (10000, 300536477, 3050, 14500, 260),
    (133330, 745445076, 132960, 133740, 170),
    (165050, 712410881, 164520, 165470, 155),
    (213250, 643056996, 212860, 213640, 185),
    (544350, 417299283, 543790, 544930, 140),
]


def ease(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def banks(s, h, cut, roads):
    """Separate the towpath from cliff returns, before fitting structural decks."""
    refs = np.array([r[0] for r in roads])
    central = nd.gaussian_filter1d(nd.median_filter(cut[2], size=13), 3.3)
    # The broad, uncut reaches give a useful typical height for the canal
    # path. Blend that prior with the left shore, high enough above NWL for
    # the retaining wall. Do not extend over the climb to the long bridge.
    typical = np.median(central[(s > 3510) & (s < 6610)])
    assert 5.2 < typical < 6.9
    shore = nd.gaussian_filter1d(nd.median_filter(cut[1], size=21), 6.5)
    towpath = typical + 0.29 * (shore - np.median(shore[(s > 3510) & (s < 6610)]))
    # At Yeoju, even the centre cell becomes indistinguishable from the
    # river. Bound the fit from below by an estimated 2.6 m of freeboard.
    targets = [
        np.clip(towpath, ARA_NORMAL + 2.5, ARA_NORMAL + 3.65),
        np.maximum(central, nd.gaussian_filter1d(cut[0], 4.5) + 2.6),
        central,
        central,
        central,
    ]
    for (at, way, start, end, fade), goal in zip(BANKS, targets, strict=True):
        assert roads[np.searchsorted(refs, at, side="right") - 1][1] == way
        h += ease(np.minimum(s - start, end - s) / fade) * (goal - h)


def reject_spikes(base, recent):
    """Compare the two 32 m samples and their local relief before blending.

    Some older cells over a broad river differ by hundreds of metres, even
    between adjacent pixels. Where there is agreement, leave both sources
    intact. A mountainside can span many metres per cell, so raise the
    tolerance with the local range and use the joint neighbourhood to avoid
    mistaking a true ridge for a spike. The fitter takes a one-cell halo.
    """
    valid = np.isfinite(recent)
    fresh = np.where(valid, recent, base)
    low = nd.minimum_filter(fresh, 3)
    high = nd.maximum_filter(fresh, 3)
    # Limit how far a single rooftop or a bridge may raise the tolerance.
    scale = np.minimum(29.0, (high - low) * 0.39)
    delta = np.abs(base - fresh)
    excess = np.maximum(np.maximum(base - high, low - base), 0)
    trust = ease((delta - 17.0 - scale) / 20.0) * ease((excess - 4.0) / 13.0)
    trust = np.maximum(trust, ease((delta - 47.0 - scale) / 28.0))
    # Korea has no deep inland depressions. Preserve coastal zeroes, tidal
    # flats and modest datum differences while rejecting large negative dips.
    trust = np.maximum(trust, ease((-base - 3.0) / 9.0))
    return trust[1:-1, 1:-1]


class RiverTerrain:
    """Use identical XY footprints on both sides of a streamed tile edge."""

    def __init__(self, sample, seondong):
        windows = [(a, b) for _, _, a, b, _ in BANKS] + [(seondong["start"], seondong["end"])]
        points = np.concatenate([sample(np.arange(a, b + 1, 10)) for a, b in windows])
        self.banks = cKDTree(points)
        # Only the main waterway on the left side of the path, clear of the
        # locks and adjacent fields. End caps taper in the same country grid.
        s = np.arange(3090, 18060, 10)
        f = sample(s + 30) - sample(s - 30)
        right = np.column_stack([-f[:, 1], f[:, 0]]) / np.linalg.norm(f, axis=1)[:, None]
        self.channel = cKDTree(sample(s) - right * 60)

    def blend(self, xx, zz):
        def mask(tree, core, outer):
            if (
                tree.maxes[0] < xx[0, 0] - outer
                or tree.mins[0] > xx[0, -1] + outer
                or tree.maxes[1] < zz[0, 0] - outer
                or tree.mins[1] > zz[-1, 0] + outer
            ):
                return 0.0
            d = tree.query(np.stack([xx, zz], axis=-1), distance_upper_bound=outer)[0]
            return ease((outer - d) / (outer - core))

        return mask(self.banks, 220.0, 420.0), mask(self.channel, 97.0, 160.0)
