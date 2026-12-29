"""Independent checks against MOLIT / NTIC's directed road links.

The source represents road topology and uses displaced carriageways. It
does not show bicycle paths or physical lane centres. Never snap to it.
Read a batch at a time and keep compact evidence, not the link shapes.
"""

import numpy as np
import pyogrio
from pyproj import Transformer
import shapely as sh
from route import cache, origin

FILE = "ITS-20261217.zip"
SOURCE = "https://www.its.go.kr/opendata/nodelinkFileSDownload/DF_224/0"
PAGE = "https://www.its.go.kr/nodelink/nodelinkRef"
COLUMNS = [
    "LINK_ID",
    "ROAD_TYPE",
    "ROAD_RANK",
    "ROAD_NAME",
    "ROAD_NO",
    "LANES",
    "MAX_SPD",
    "F_NODE",
    "T_NODE",
]


def local_links(data):
    path = "/vsizip/" + (cache / FILE).resolve().as_posix() + "/MOCT_LINK.shp"
    info = pyogrio.read_info(path, encoding="CP949")
    to_native = Transformer.from_crs(5179, info["crs"], always_xy=True)
    to_tour = Transformer.from_crs(info["crs"], 5179, always_xy=True)
    x0, y0 = origin
    xy = np.asarray(data["points"])
    native = np.array(to_native.transform(x0 + xy[:, 0], y0 - xy[:, 1])).T
    fence = sh.buffer(sh.LineString(native).simplify(4), 133, quad_segs=3)
    sh.prepare(fence)

    def relative(x, y):
        u, v = to_tour.transform(x, y)
        return u - x0, y0 - v

    selected = []
    with pyogrio.open_arrow(
        path, encoding="CP949", use_pyarrow=True, columns=COLUMNS, batch_size=24576, bbox=fence.bounds
    ) as (_, reader):
        for batch in reader:
            geom = sh.from_wkb(batch["wkb_geometry"].to_numpy(zero_copy_only=False))
            mask = sh.intersects(fence, geom)
            if not mask.any():
                continue
            values = batch.filter(mask).select(COLUMNS)
            lines = sh.transform(geom[mask], relative, interleaved=False)
            selected.extend(zip(*[values[key].to_pylist() for key in COLUMNS], lines))
    return info["features"], selected


def candidates(items, xy, station_ids, limit=25):
    """Match direction at the nearest point. Ignore long extrapolations at
    dangling endpoints, where the directions can agree by coincidence."""
    links = np.array([item[-1] for item in items])
    indexes = sh.STRtree(links)
    samples = sh.points(xy[station_ids])
    selected, j = indexes.query(samples, predicate="dwithin", distance=limit)
    i = station_ids[selected]
    q = sh.line_locate_point(links[j], samples[selected])

    def interpolate(m):
        return sh.get_coordinates(sh.line_interpolate_point(links[j], m))

    nearest = interpolate(q)
    tangent = interpolate(q + 3) - interpolate(np.maximum(q - 3, 0))
    tangent /= np.maximum(np.linalg.norm(tangent, axis=1, keepdims=True), 1e-8)
    along = xy[np.minimum(i + 1, len(xy) - 1)] - xy[np.maximum(i - 1, 0)]
    along /= np.maximum(np.linalg.norm(along, axis=1, keepdims=True), 1e-8)
    dot = (tangent * along).sum(axis=1)
    shift = nearest - xy[i]
    forward = (shift * tangent).sum(axis=1)
    right = shift[:, 1] * along[:, 0] - shift[:, 0] * along[:, 1]
    distance = np.linalg.norm(shift, axis=1)
    valid = (abs(dot) >= np.cos(np.radians(20))) & (abs(forward) <= 4)
    # A group of parallel links is evidence of proximity only. Select
    # at most one per direction based on distance and a stable ID tie-break.
    order = np.lexsort((j, distance, i))
    matches = {}
    for k in order[valid[order]]:
        key = int(i[k]), bool(dot[k] > 0)
        matches.setdefault(key, (int(j[k]), float(distance[k]), float(right[k])))
    return matches


def shared_samples(profiles, m):
    index = np.searchsorted([s[0] for s in profiles], m, side="right") - 1
    return np.flatnonzero(np.asarray([s[7] for s in profiles])[index])


def survey_links(data, profiles, m, xy):
    from collections import Counter

    total, items = local_links(data)
    ids = shared_samples(profiles, m)
    matches = candidates(items, xy, ids, 15)
    fwd = [i for i in ids if (i, True) in matches]
    both = [i for i in fwd if (i, False) in matches]
    decks = []
    for deck in data["roadDecks"]:
        start, end = deck["start"], deck["end"]
        samples = ids[(m[ids] >= start) & (m[ids] < end)]
        pairs = {}
        for i in samples:
            if (i, True) not in matches or (i, False) not in matches:
                continue
            up, down = (items[matches[i, forward][0]] for forward in [True, False])
            if not up[3] or up[3] in ("-", "미상") or up[3] != down[3]:
                continue
            pairs[i] = (up[3], up[5], down[5])
        counts = Counter(pairs.values())
        common = counts.most_common(1)
        top, n = common[0] if common else (("", 0, 0), 0)
        anchor = (start + end) * 0.5
        i = min((i for i in pairs if pairs[i] == top), key=lambda i: abs(m[i] - anchor), default=None)
        codes = [] if i is None else [items[matches[i, f][0]][0] for f in (True, False)]
        decks.append(
            dict(
                name=deck["name"],
                way=deck["way"],
                at=round(anchor, 2) if i is None else float(m[i]),
                samples=len(samples),
                matched=n,
                road=top[0],
                outbound=top[1],
                inbound=top[2],
                ids=codes,
            )
        )
    print(
        "NTIC",
        total,
        "links,",
        len(items),
        "near route, shared",
        len(ids),
        "forward",
        len(fwd),
        "both",
        len(both),
    )
    return dict(
        release="2026-12-17",
        total=total,
        local=len(items),
        samples=len(ids),
        forward=len(fwd),
        both=len(both),
        within10=sum(1 for i in fwd if matches[i, True][1] <= 10),
        decks=decks,
    )


def bridge_pixels(p0, p1):
    """Check bright bands across open river, away from the banks. The
    bilinear profile locates a band only, not a sub-pixel survey pin."""
    import rasterio
    from rasterio.windows import Window
    from scipy.ndimage import map_coordinates
    from route import project

    direction = p1 - p0
    direction /= np.linalg.norm(direction)
    across = np.array([-direction[1], direction[0]])
    offsets = np.arange(-35, 36)
    at = np.arange(120, 360, 3)
    xy = p0 + at[:, None, None] * direction + offsets[None, :, None] * across
    lon, lat = project.transform(origin[0] + xy[:, :, 0], origin[1] - xy[:, :, 1], direction="INVERSE")
    with rasterio.open(cache / "worldcover/N35E128.tif") as f:
        u, v = ~f.transform * (lon, lat)
        u -= 0.5
        v -= 0.5
        x, y = int(u.min()) - 3, int(v.min()) - 3
        box = Window(x, y, int(u.max()) - x + 4, int(v.max()) - y + 4)
        rgb = f.read([1, 2, 3], window=box).astype(np.float32)
    assert np.all(rgb > 0)
    sampled = np.stack([map_coordinates(band, [v - y, u - x], order=1) for band in rgb])
    avg = sampled.reshape(3, 4, 20, len(offsets)).mean(axis=(0, 2))
    return offsets[avg.argmax(axis=1)].tolist()


def review(data, profiles, roads, m, x, z, dist, tracks):
    import bisect

    xy = np.column_stack([x, z])
    records = survey_links(data, profiles, m, xy)
    starts = [r[0] for r in roads]
    # Threshold the original floating point values, not the rounded UI bins.
    errors = dist["oneOfFour"]
    idx = np.flatnonzero(errors > 10)
    gaps = []
    for group in np.split(idx, np.flatnonzero(np.diff(idx) > 1) + 1):
        if not len(group):
            continue
        i = int(group[np.argmax(errors[group])])
        r = roads[bisect.bisect_right(starts, m[i]) - 1]
        gaps.append(
            dict(
                start=int(m[group[0]]),
                end=int(m[group[-1]]),
                n=len(group),
                at=int(m[i]),
                way=r[1],
                name=r[2],
                metres=round(float(errors[i]), 3),
                official=round(float(dist["official"][i]), 2),
            )
        )
    records["gaps"] = gaps
    deck = next(d for d in data["roadDecks"] if d["way"] == 37398218)
    pts = np.asarray(data["points"], dtype=float)
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    start, end = deck["start"], deck["end"]
    mask = (m >= start) & (m < end)
    raw = np.column_stack([np.interp(m[mask], along, col) for col in pts.T])
    lines = np.array([sh.LineString(t) for t in tracks])
    original = sh.distance(sh.points(raw)[None, :], lines[:, None]).min(axis=0)
    corrected = errors[mask]
    p0, p1 = pts[[np.argmin(abs(along - q)) for q in [start, end]]]
    peaks = bridge_pixels(p0, p1)

    def stats(d):
        return [round(float(np.mean(d)), 2), round(float(np.max(d)), 2), int(np.sum(d > 10))]

    records["bakjin"] = dict(
        samples=len(corrected), raw=stats(original), rendered=stats(corrected), peaks=peaks
    )
    print("Bakjin bridge", records["bakjin"], "remaining groups", len(gaps), len(idx))
    return records
