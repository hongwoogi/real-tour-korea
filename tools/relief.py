"""Elevation in local Korean grid metres.

Copernicus GLO-30 samples digital *surfaces*, including some canopy and
rooftops. Cross-sections plus the older Terrarium grid provide a road-bed
estimate. Neither a trail profile nor an 8/16 m resampling is a LiDAR survey.
"""

from concurrent.futures import ThreadPoolExecutor
import json
import requests
import numpy as np
from scipy import ndimage as nd
import rasterio
from route import project, origin, out, cache


def fetch(key):
    a, b = key
    name = f"Copernicus_DSM_COG_10_N{a}_00_E{b}_00_DEM"
    path = cache / (name + ".tif")
    if not path.exists():
        url = "https://copernicus-dem-30m.s3.amazonaws.com/" + name + "/" + name + ".tif"
        r = requests.get(url, timeout=100)
        r.raise_for_status()
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(r.content)
        with rasterio.open(tmp) as f:
            assert f.width == f.height == 3600
        tmp.replace(path)
    return key, path


class Elevation:
    def __init__(self):
        with ThreadPoolExecutor(3) as pool:
            self.files = dict(
                pool.map(fetch, [(37, 126), (37, 127), (36, 127), (36, 128), (35, 128), (35, 129)])
            )
        # Only the offline builder reads the raster files.
        self.block = {}

    def sample(self, x, z):
        lon, lat = project.transform(x + origin[0], origin[1] - z, direction="INVERSE")
        result = np.full_like(lon, np.nan, dtype="f")
        for (a, b), path in self.files.items():
            use = (lat > a) & (lat <= a + 1) & (lon >= b) & (lon < b + 1)
            if not use.any():
                continue
            if path not in self.block:
                with rasterio.open(path) as src:
                    self.block[path] = src.read(1)
            ij = np.array([(1 + a - lat[use]) * 3600, (lon[use] - b) * 3600])
            result[use] = nd.map_coordinates(self.block[path], ij, order=1, mode="nearest")
        return result


from separation import separate
from river_relief import banks


def profile():
    data = json.loads((out / "route.json").read_text(encoding="utf8"))
    ways = json.loads((out / "ways.json").read_text(encoding="utf8"))
    pos = np.array(data["points"])
    m = np.r_[0, np.linalg.norm(np.diff(pos, axis=0), axis=1).cumsum()]
    step = 10
    s = np.arange(0, m[-1] + step, step)

    def point(u):
        return np.column_stack([np.interp(u, m, dim) for dim in pos.T])

    f = point(s + 16) - point(s - 16)
    right = np.column_stack([-f[:, 1], f[:, 0]]) / np.maximum(1, np.linalg.norm(f, axis=1)[:, None])
    p = point(s)
    grid = np.stack([p + i * right for i in (-33, -16, 0, 16, 33)])
    model = Elevation()
    cut = model.sample(grid[:, :, 0], grid[:, :, 1])
    assert np.isfinite(cut).all()
    # Reject isolated tall returns and preserve rises on genuine mountain roads.
    base = (
        np.array(data["heights"])[:, 0] if "heights" in data else np.load(cache / "terrarium-profile.npy")
    )
    np.save(cache / "terrarium-profile.npy", base)
    historic = np.interp(s, np.arange(len(base)) * 50, base)
    raw = 0.55 * cut[2] + 0.45 * np.percentile(cut, 39, axis=0)
    floor = nd.percentile_filter(raw, 22, size=13, mode="nearest")
    urban = nd.gaussian_filter1d(np.clip((np.ptp(cut, axis=0) - 7) / 18, 0, 1), 3)
    measured = raw - urban * np.maximum(0, raw - floor - 2.3) * 0.72
    mix = nd.gaussian_filter1d(measured, 2.1, mode="nearest")
    deviation = np.abs(mix - historic)
    w = 0.69 - 0.25 * np.clip((deviation - 3) / 17, 0, 1)
    h = historic * (1 - w) + mix * w
    h = np.maximum(0.82, h)
    # At the Seondong sports fields, Mapzen rises above 40 m and drops
    # below 10 m on a straight floodbank. The 30 m DSM is consistent along
    # the path and its landward side. Reject the motorway deck above it.
    roads = json.loads((out / "roads.json").read_bytes())
    k = next(k for k, row in enumerate(roads) if row[1] == 579439111)
    start, stop = roads[k][0], roads[k + 1][0]
    assert 1880 < stop - start < 1930
    target = nd.gaussian_filter1d(nd.median_filter(cut[2], size=23, mode="nearest"), 3.6)
    fade = np.clip(np.minimum(s - start, stop - s) / 98, 0, 1)
    h += (target - h) * fade * fade * (3 - 2 * fade)
    banks(s, h, cut, roads)
    data["seondong"] = dict(way=579439111, start=start, end=stop)
    # Use a locally fitted grade under hills. A DSM describes the surface
    # above a tunnel, and often follows the water instead of a bridge deck.
    spans = []
    for a, b in zip(ways, ways[1:]):
        if a[3] not in (1, 2):
            continue
        if spans and spans[-1][1] == a[0] and spans[-1][2] == a[3]:
            spans[-1][1] = b[0]
        else:
            spans.append([a[0], b[0], a[3]])
    for a, b, k in spans:
        if b - a < 34:
            continue
        if k == 2:
            inset = clamp((b - a) * 0.24, 34, 90)
            u = np.interp(a - inset, s, h)
            v = np.interp(b + inset, s, h)
            rise = clamp(v - u, -0.056 * (b - a), 0.056 * (b - a))
            ends = (u + v) * 0.5 + np.array([-0.5, 0.5]) * rise
            target = np.interp(s, [a, b], ends)
            fade = np.clip(1 - np.maximum(a - s, s - b) / inset, 0, 1)
        else:
            if b - a < 68:
                continue
            inset = clamp((b - a) * 0.36, 36, 110)
            left = np.median(np.interp(a - np.linspace(0, inset, 10), s, h))
            right = np.median(np.interp(b + np.linspace(0, inset, 10), s, h))
            mid = (s >= a) & (s <= b)
            low = np.percentile(np.min(cut[:, mid], axis=0), 10)
            # Some bridges span a deep ravine, so don't bound the deck by
            # a fixed maximum above the valley floor.
            minimum = low + min(4.6, (b - a) * 0.022)
            u = max(minimum, left)
            v = max(minimum, right)
            slope = clamp(v - u, -0.027 * (b - a), 0.027 * (b - a))
            t = np.clip((s - a) / (b - a), 0, 1)
            target = (u + v) * 0.5 + (t - 0.5) * slope + min(0.83, 0.0025 * (b - a)) * np.sin(t * np.pi)
            fade = np.clip(1 - np.maximum(a - s, s - b) / inset, 0, 1)
        h += (target - h) * fade * fade * (3 - 2 * fade)
    # Use the pass height in the national Saejae guide as a local control.
    saddle = data["stations"][14]
    pass_at = saddle.get("access", {}).get("pinAt", saddle["at"]) + 18
    h += np.exp(-0.5 * ((s - pass_at) / 394) ** 2) * (548 - np.interp(pass_at, s, h))
    h = np.minimum(h, 548)
    h[:35] = h[35]
    h[-5:] = h[-5]
    for row in (h, h[::-1]):
        for i in range(1, len(row)):
            row[i] = min(row[i], row[i - 1] + step * 0.122)
    h = nd.gaussian_filter1d(h, 2.43, mode="nearest")
    h[:32] = h[32]
    h[-4:] = h[-4]
    data["overpasses"] = separate(pos, m, s, ways, h)
    data.pop("heights", None)
    data["step"] = step
    data["profile"] = np.rint(h * 100).astype(int).tolist()
    (out / "route.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(
        len(h),
        "road elevations",
        round(h.min(), 2),
        round(h.max(), 2),
        "peak at",
        s[h.argmax()],
        "gain",
        round(np.maximum(0, np.diff(h)).sum()),
        "max grade",
        round(np.max(np.abs(np.diff(h))) * 10, 2),
    )
    for a in data["stations"]:
        print(a["name"], round(a["at"]), round(np.interp(a["at"], s, h), 1))


def clamp(x, a, b):
    return min(b, max(a, x))


if __name__ == "__main__":
    profile()
