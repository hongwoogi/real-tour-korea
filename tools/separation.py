"""Find grade-separated crossings of the route with itself.

Only real, non-adjacent OSM intersections with an explicit bridge above a
ground-level way are eligible. No change to plan coordinates or distances.
The 30 m surface model cannot distinguish the upper from the lower deck.
Fit both approaches together with bounded grades and minimum clearance.
"""

import numpy as np
import shapely as sh
from scipy.optimize import minimize, LinearConstraint


def separate(pos, m, s, ways, h):
    segments = sh.linestrings(np.stack((pos[:-1], pos[1:]), axis=1))
    a, b = sh.STRtree(segments).query(segments, predicate="crosses")
    locations = []
    for i, j in zip(a[a < b], b[a < b]):
        xy = segments[i].intersection(segments[j])
        first, second = [float(m[k] + segments[k].project(xy)) for k in (i, j)]

        def road(v):
            return next(q for q in reversed(ways) if q[0] <= v)

        if {road(first)[3], road(second)[3]} != {0, 1}:
            continue
        upper, lower = (first, second) if road(first)[3] == 1 else (second, first)
        # These are rendering clearances, not surveyed deck elevations.
        # A short pedestrian crossing at a weir has only a short ramp.
        gap = 5.15 if abs(upper - lower) < 115 else 7.65
        locations.append([round(upper, 2), round(lower, 2)])
        if np.interp(upper, s, h) - np.interp(lower, s, h) > gap - 0.16:
            continue
        fit(s, h, upper, lower, gap, road)
    return locations


def fit(s, h, top, low, clearance, road):
    use = np.flatnonzero((np.abs(s - top) < 235) | (np.abs(s - low) < 235))
    subset = s[use]
    active = h[use]
    step = s[1] - s[0]
    eye = np.eye(len(use))
    d = np.diff(eye, axis=0)[np.diff(use) == 1]
    d2 = np.diff(eye, n=2, axis=0)[use[2:] - use[:-2] == 2]
    edge = np.minimum(abs(subset - top), abs(subset - low)) > 210
    # Bound vertical curvature and longitudinal grade. Keep end values
    # fixed to join the measured profile without an abrupt jump.
    mid = (subset[1:] + subset[:-1]) * 0.5
    deck = np.array([road(u)[3] == 1 for u in mid[np.diff(use) == 1]])
    limit = np.maximum(np.abs(d @ active), np.where(deck, 0.041, 0.108) * step)
    constraints = [
        LinearConstraint(d, -limit, limit),
        LinearConstraint(eye[edge], active[edge], active[edge]),
    ]
    bend = np.maximum(np.abs(d2 @ active), step * 0.047)
    constraints.append(LinearConstraint(d2, -bend, bend))

    def sample(v):
        i = np.searchsorted(subset, v) - 1
        p = (v - subset[i]) / step
        return eye[i] * (1 - p) + eye[i + 1] * p

    rows = []
    # Additional samples across the deck avoid the clearance collapsing
    # at the edge of a sloping or oblique crossing.
    r = 9 if clearance < 6 else 14 if abs(top - low) < 175 else 18
    for a in (-r, 0, r):
        for b in (-r, 0, r):
            rows.append(sample(top + a) - sample(low + b))
    constraints.append(LinearConstraint(np.array(rows), clearance, np.inf))
    # Penalize displacement, steep new ramps, and sharp grade changes.
    weight = np.where(np.abs(subset - top) < np.abs(subset - low), 1.55, 1.0)
    F = np.diag(weight) + 7.0 * d.T @ d + 190.0 * d2.T @ d2
    g = np.diag(weight) @ active + 7.0 * d.T @ (d @ active)
    fun = lambda v: 0.5 * (v - active) @ F @ (v - active) + (F @ active - g) @ (v - active)
    result = minimize(
        fun,
        active,
        method="SLSQP",
        jac=lambda v: F @ v - g,
        constraints=constraints,
        options={"maxiter": 450, "ftol": 1e-7},
    )
    if not result.success or min(np.array(rows) @ result.x) < clearance - 0.001:
        raise ValueError((top, low, result.message))
    h[use] = result.x
