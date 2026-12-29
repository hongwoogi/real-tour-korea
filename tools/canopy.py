"""Tree cover around the national cycle route, derived from the WRI/Meta
high-resolution canopy height map. The distributed product contains estimates
of crown locations and heights, not Maxar imagery or surveyed tree trunks.
"""

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from math import floor, ceil
import gzip, hashlib, json, struct, sys, time

import numpy as np
from pyproj import Transformer
import requests
import rasterio as rio
import shapely as sh
from scipy import ndimage as nd

from route import out, origin, cache

endpoint = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/"
folder = cache / "canopy"
folder.mkdir(exist_ok=True)
mercator = Transformer.from_crs(5179, 3857, always_xy=True)
metres = 2 * np.pi * 6378137 / 512
size = 4096
pixels = 65536
manifest = json.loads((out / "context.json").read_text(encoding="utf8"))
route = sh.LineString(json.loads((out / "route.json").read_text(encoding="utf8"))["points"])

# The tree peaks are culled against the route itself. An old cached tile
# cannot be used after re-routing even if the raw height raster is identical.
tile_folder = folder / "tiles" / hashlib.sha256(sh.to_wkb(route)).hexdigest()[:12]


def xy_to_native(x, z):
    e, n = mercator.transform(origin[0] + x, origin[1] - z)
    return 256 + e / metres, 256 - n / metres


def quadkey(x, y):
    return "".join(str(((x >> k) & 1) + ((y >> k) & 1) * 2) for k in range(8, -1, -1))


def overlap(i, j, pad=24):
    x0 = i * size
    z0 = j * size
    a, b = xy_to_native(
        np.array([x0 - pad, x0 + size + pad] * 2), np.array([z0 - pad] * 2 + [z0 + size + pad] * 2)
    )
    for x in range(floor(a.min()), floor(a.max()) + 1):
        for y in range(floor(b.min()), floor(b.max()) + 1):
            col = max(0, floor((a.min() - x) * pixels) - 1)
            row = max(0, floor((b.min() - y) * pixels) - 1)
            right = min(pixels, ceil((a.max() - x) * pixels) + 1)
            end = min(pixels, ceil((b.max() - y) * pixels) + 1)
            yield quadkey(x, y), (col, row, right, end), (x, y)


def get(key, lo, hi):
    for n in range(6):
        try:
            with requests.get(
                endpoint + key + ".tif",
                headers={"Range": f"bytes={lo}-{hi - 1}"},
                stream=True,
                timeout=(15, 90),
            ) as r:
                r.raise_for_status()
                if not r.headers.get("content-range", "").startswith(f"bytes {lo}-{hi - 1}/"):
                    raise ValueError("Unexpected response range")
                blob = r.content
                if len(blob) != hi - lo:
                    raise ValueError("truncated response")
                return blob
        except (requests.RequestException, ValueError):
            if n == 5:
                raise
            time.sleep(n * 0.9)


def header(key):
    data = folder / (key + ".tif")
    start = 1049185
    if data.exists() and data.stat().st_size >= start:
        with data.open("rb") as f:
            blob = f.read(start)
    else:
        blob = get(key, 0, start)
        data.write_bytes(blob)
    assert blob[:4] == b"II+\0"
    tags = {}
    pos = struct.unpack_from("<Q", blob, 8)[0]
    for i in range(struct.unpack_from("<Q", blob, pos)[0]):
        tag, fmt, n, offset = struct.unpack_from("<HHQQ", blob, pos + 8 + 20 * i)
        tags[tag] = offset
    assert tags[256] == tags[257] == pixels and tags[278] == 1
    lengths = np.frombuffer(blob, dtype="<u8", count=pixels, offset=tags[279])
    offsets = np.frombuffer(blob, dtype="<u8", count=pixels, offset=tags[273])
    assert np.all(offsets[:-1] + lengths[:-1] == offsets[1:]) and offsets[0] == start
    return key, np.r_[offsets, offsets[-1] + lengths[-1]]


def download(dry=False):
    # The source is organised in independent, compressed rows. Only request
    # ranges touching the local terrain tiles. Index successful writes to resume.
    rows = defaultdict(lambda: np.zeros(pixels, dtype=bool))
    for i, j in manifest["tiles"]:
        for key, (_, first, _, last), _ in overlap(i, j):
            rows[key][first:last] = True
    with ThreadPoolExecutor(5) as pool:
        offsets = dict(pool.map(header, sorted(rows)))
    jobs = []
    total = 0
    for key, coords in rows.items():
        ix = offsets[key]
        for start in range(0, pixels, 1024):
            ys = np.flatnonzero(coords[start : start + 1024])
            if not len(ys):
                continue
            a, b = int(ix[start + ys[0]]), int(ix[start + ys[-1] + 1])
            stamp = folder / f"{key}-{a}-{b}.ok"
            if stamp.exists():
                continue
            jobs.append((key, a, b, stamp))
            total += b - a
    print(len(rows), "source quads", len(jobs), "ranges", round(total / 1e6, 2), "MB left", flush=True)
    if dry:
        return

    def part(task):
        key, a, b, stamp = task
        chunk = get(key, a, b)
        with (folder / (key + ".tif")).open("r+b") as f:
            f.seek(a)
            f.write(chunk)
        stamp.touch()
        return b - a

    done = 0
    start = time.perf_counter()
    with ThreadPoolExecutor(5) as pool:
        for i, job in enumerate(as_completed(pool.submit(part, q) for q in jobs), 1):
            done += job.result()
            if i % 12 == 0 or i == len(jobs):
                print(
                    i,
                    "/",
                    len(jobs),
                    round(done / 1e6, 1),
                    "MB",
                    round(time.perf_counter() - start, 1),
                    "s",
                    flush=True,
                )


from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
from rasterio.windows import Window
from scipy.spatial import cKDTree


# A 2 m working grid, with an eight-pixel halo to avoid peaks at cut lines.
def project_tile(i, j):
    x0, z0 = i * size, j * size
    target = from_origin(origin[0] + x0 - 16, origin[1] - z0 + 16, 2, 2)
    height = np.zeros((2064, 2064), np.uint8)
    for key, (x, y, x1, y1), _ in overlap(i, j):
        with rio.open(folder / (key + ".tif")) as src:
            win = Window(x, y, x1 - x, y1 - y)
            src_data = src.read(1, window=win)
            reproject(
                src_data,
                height,
                src_transform=src.window_transform(win),
                src_crs=src.crs,
                dst_transform=target,
                dst_crs="EPSG:5179",
                resampling=Resampling.bilinear,
                init_dest_nodata=False,
            )
            del src_data
    return height


def encode(key):
    i, j = key
    name = tile_folder / f"{i}_{j}.chm"
    if name.exists():
        data = gzip.decompress(name.read_bytes())
        return (
            (len(data) - 65536) // 4,
            name.stat().st_size,
            int(np.count_nonzero(np.frombuffer(data, "u1", 65536))),
        )
    canopy = project_tile(i, j)
    assert 0 <= canopy.max() <= 90
    # Per 16m cell store the average height where trees are present and a
    # 3-bit fraction of the area with tree cover. No zeros in the mean.
    cells = canopy[8:-8, 8:-8].reshape(256, 8, 256, 8)
    forest = cells >= 3
    count = forest.sum(axis=(1, 3), dtype=np.uint16)
    totals = (cells * forest).sum(axis=(1, 3), dtype=np.uint16)
    height = np.rint(totals / np.maximum(count, 1)).clip(0, 31).astype(np.uint8)
    fraction = np.rint(count * 7 / 64).clip(0, 7).astype(np.uint8)
    heights = np.where(fraction, height | (fraction << 5), 0).astype("u1")
    buf = heights.tobytes()
    # For the 80 m corridor, also retain local maxima. These are estimated
    # crown centres. They are NOT counts or exact positions of individual trees.
    lo = i * size
    top = j * size
    if index.query_ball_point([lo + 2048, top + 2048], 2980, return_length=True):
        code = np.empty_like(canopy, dtype=np.float32)
        nd.gaussian_filter(canopy, sigma=0.71, output=code)
        # Break equal-valued plateaus deterministically inside this grid.
        # Local noise must agree in the halos of adjacent terrain squares.
        u = np.arange(-8, 2056).astype(np.uint32) + np.uint32((lo // 2) & 0xFFFFFFFF)
        v = np.arange(-8, 2056).astype(np.uint32) + np.uint32((top // 2) & 0xFFFFFFFF)
        noise = (u[None, :] * 192407 ^ v[:, None] * 750001) % 997
        code += noise * 0.00001
        del noise
        high = nd.maximum_filter(code, 5)
        rows, cols = np.nonzero(((code == high) & (canopy >= 4) & (code > 2.81))[8:-8, 8:-8])
        if len(rows):
            x = cols * 2 + 1
            z = rows * 2 + 1
            d = index.query(np.column_stack([lo + x, top + z]), distance_upper_bound=81)[0]
            keep = (d >= 2.2) & (d < 80)
            a, b = cols[keep] + 8, rows[keep] + 8
            h = canopy[b, a].clip(0, 31).astype(np.uint32)
            # Sum the nearby crown support to estimate its apparent width.
            support = np.zeros(len(a), np.uint16)
            for dx in range(-2, 3):
                for dz in range(-2, 3):
                    support += canopy[b + dz, a + dx] > 0.42 * h
            w = np.clip(np.rint(support * 0.28), 0, 7).astype(np.uint32)
            buf += (
                (x[keep] + (z[keep] << 12) + (h.astype(np.int64) << 24) + (w.astype(np.int64) << 29))
                .astype("<u4")
                .tobytes()
            )
        del high, code
    blob = gzip.compress(buf, compresslevel=6, mtime=0)
    name.write_bytes(blob)
    return (len(buf) - 65536) // 4, len(blob), int(np.count_nonzero(heights))


def process(single=False):
    global index
    index = cKDTree(sh.get_coordinates(route.segmentize(4)))
    tile_folder.mkdir(exist_ok=True, parents=True)
    started = time.perf_counter()
    count = 0
    total = 0
    cells = 0
    with rio.Env(GDAL_CACHEMAX=28000000), ThreadPoolExecutor(2) as pool:
        jobs = pool.map(encode, [(0, 0)] if single else manifest["tiles"])
        for i, (number, size_bytes, covered) in enumerate(jobs, 1):
            total += size_bytes
            count += number
            cells += covered
            if i % 10 == 0 or i == len(manifest["tiles"]) or single:
                print(
                    i,
                    "tiles",
                    count,
                    "crowns,",
                    round(total / 1e6, 2),
                    "MB",
                    round(time.perf_counter() - started, 1),
                    "s",
                    flush=True,
                )
    if not single:
        # Publish the complete set together once every tile has been read.
        for i, j in manifest["tiles"]:
            name = f"{i}_{j}.chm"
            (out / "land" / name).write_bytes((tile_folder / name).read_bytes())
        manifest["counts"].update(crowns=count, woodedCells=cells, canopyBytes=total)
        (out / "context.json").write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf8")


if __name__ == "__main__":
    if "--test" in sys.argv:
        process(True)
    else:
        download("--plan" in sys.argv)
        if not any(flag in sys.argv for flag in ("--plan", "--download")):
            process()
