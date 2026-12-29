"""Project ESA WorldCover's median 2021 Sentinel-2 RGBNIR composite onto the ride.

Read just the intersecting level-zero blocks of the six Cloud Optimized GeoTIFFs.
The 8 m grids sample the 10 m source. Use the same bands for colour
and for checking water candidates in hydrology.py.
"""

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from itertools import product
from math import floor
import json
import time

import requests
import numpy as np
import rasterio
from rasterio.warp import transform_bounds
from rasterio.windows import Window
from scipy.ndimage import map_coordinates
from PIL import Image
from route import origin, project, cache, out

directory = cache / "worldcover"
directory.mkdir(exist_ok=True, parents=True)
size, pixel = 4096, 8
base = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/"


def region(i, j):
    x, z = i * size, j * size
    w, s, e, n = transform_bounds(
        5179,
        4326,
        origin[0] + x - 32,
        origin[1] - z - size - 32,
        origin[0] + x + size + 32,
        origin[1] - z + 32,
    )
    for a, b in product(range(floor(s), floor(n) + 1), range(floor(w), floor(e) + 1)):
        yield (
            (a, b),
            (
                max(0, floor((w - b) * 12000)),
                max(0, floor((a + 1 - n) * 12000)),
                min(11999, floor((e - b) * 12000)),
                min(11999, floor((a + 1 - s) * 12000)),
            ),
        )


def fetch(key, start=0, end=65535):
    name = f"N{key[0]}E{key[1]}"
    url = base + f"{name[:3]}/ESA_WorldCover_10m_2021_v200_{name}_S2RGBNIR.tif"
    part = directory / f"{name}-{start}-{end}.part"
    if not part.exists() or part.stat().st_size != end - start + 1:
        for attempt in range(5):
            try:
                with requests.get(
                    url, headers={"Range": f"bytes={start}-{end}"}, stream=True, timeout=(10, 70)
                ) as r:
                    r.raise_for_status()
                    if not r.headers.get("content-range", "").startswith(f"bytes {start}-{end}/"):
                        raise ValueError("missing or incorrect byte range")
                    blob = r.content
                if len(blob) != end - start + 1:
                    raise ValueError("incomplete block")
                tmp = part.with_suffix(".tmp")
                tmp.write_bytes(blob)
                tmp.replace(part)
                break
            except (requests.RequestException, ValueError):
                if attempt == 4:
                    raise
                time.sleep(1 + 2 * attempt)
    return key, start, part


def retrieve(tiles):
    blocks = defaultdict(set)
    for i, j in tiles:
        for key, (x0, y0, x1, y1) in region(i, j):
            blocks[key].update(
                product(range(x0 // 1024, x1 // 1024 + 1), range(y0 // 1024, y1 // 1024 + 1))
            )
    paths = {}
    with ThreadPoolExecutor(5) as pool:
        jobs = []
        for key, _, header in pool.map(fetch, blocks):
            paths[key] = path = directory / f"N{key[0]}E{key[1]}.tif"
            path.write_bytes(header.read_bytes())
            runs = []
            with rasterio.open(path) as src:
                assert src.block_shapes[0] == (1024, 1024) and src.width == 12000
                for col, row in sorted(blocks[key], key=lambda p: (p[1], p[0])):
                    idx = f"{col}_{row}"
                    start = int(src.get_tag_item("BLOCK_OFFSET_" + idx, "TIFF", 1))
                    length = int(src.get_tag_item("BLOCK_SIZE_" + idx, "TIFF", 1))
                    if not length:
                        continue
                    if runs and start - runs[-1][1] < 100 and start - runs[-1][0] < 12582912:
                        runs[-1] = (runs[-1][0], start + length - 1)
                    else:
                        runs.append((start, start + length - 1))
            print(key, len(blocks[key]), "blocks", len(runs), "ranges", flush=True)
            jobs.extend(pool.submit(fetch, key, start, end) for start, end in runs)
        received = 0
        for n, job in enumerate(as_completed(jobs), 1):
            key, start, part = job.result()
            with paths[key].open("r+b") as dest:
                dest.seek(start)
                dest.write(part.read_bytes())
            received += part.stat().st_size
            if n % 8 == 0 or n == len(jobs):
                print(n, "/", len(jobs), round(received / 1e6), "MB", flush=True)
    return paths


def sample(i, j, sources):
    v = np.arange(pixel / 2, size, pixel)
    x, z = np.meshgrid(origin[0] + size * i + v, origin[1] - size * j - v)
    lon, lat = project.transform(x, z, direction="INVERSE")
    grid = np.zeros((4, *lat.shape), dtype=np.float32)
    for key, (x0, y0, x1, y1) in region(i, j):
        a, b = key
        u, v = (lon - b) * 12000, (a + 1 - lat) * 12000
        mask = (u >= 0) & (u < 12000) & (v >= 0) & (v < 12000)
        if not np.any(mask):
            continue
        bounds = Window(x0, y0, x1 - x0 + 1, y1 - y0 + 1)
        data = sources[key].read(window=bounds)
        coords = [v[mask] - y0 - 0.5, u[mask] - x0 - 0.5]
        for band in range(4):
            grid[band, mask] = map_coordinates(data[band], coords, order=1, mode="nearest")
    return grid


def pack(i, j, bands):
    r, g, b, nir = bands
    # Keep relative reflectance between adjacent fields. Use the near-infrared
    # channel to separate dry open soil and foliage with similar RGB values.
    vegetation = np.clip(((nir - r) / (nir + r + 0.0001) - 0.18) * 1.81, 0, 1)
    linear = np.stack(
        (r * (1.32 - 0.22 * vegetation), g * (1.31 + 0.16 * vegetation), b * (1.39 - 0.68 * vegetation)),
        axis=2,
    )
    linear = np.clip(linear - 0.004, 0.008, 0.68)
    encoded = np.rint((1.055 * np.power(linear, 1 / 2.4) - 0.055) * 255).astype("uint8")
    dest = out / "land" / f"{i}_{j}.webp"
    Image.fromarray(encoded).save(dest, quality=82, method=4)
    return dest.stat().st_size, np.count_nonzero(nir == 0)


def process(tiles, observe=None):
    files = retrieve(tiles)
    with rasterio.Env(GDAL_CACHEMAX=512 * 1024 * 1024):
        sources = {k: rasterio.open(v) for k, v in files.items()}
        total = bad = 0
        for n, (i, j) in enumerate(tiles, 1):
            bands = sample(i, j, sources) * 0.0001
            if observe is not None:
                observe(i, j, bands)
            stored, empty = pack(i, j, bands)
            total += stored
            bad += empty
            if n % 50 == 0 or n == len(tiles):
                print(
                    n, "/", len(tiles), round(total / 1e6, 1), "MB;", bad, "unobserved pixels", flush=True
                )
        for source in sources.values():
            source.close()


if __name__ == "__main__":
    process(json.loads((out / "context.json").read_text(encoding="utf8"))["tiles"])
