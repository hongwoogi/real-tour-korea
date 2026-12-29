"""JRC net building height, for *neighbourhood* scale only.
The 2018 GHSL cells are ~75 x 93 m in Korea. They cannot resolve floors per
parcel. Preserve explicit heights and storeys everywhere they exist.
"""

import struct, zlib
from concurrent.futures import ThreadPoolExecutor
import requests
import numpy as np
from route import project, origin, cache

URL = "https://jrc-ghsl.s3.amazonaws.com/ghs-built-h-anbh/r2023a/4326/3asec/2018/GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_4326_3ss_V1_0.tif"
folder = cache / "ghsl"
folder.mkdir(exist_ok=True)


def grab(start, length):
    path = folder / f"{start}-{length}.dat"
    if path.exists() and path.stat().st_size == length:
        return path.read_bytes()
    for i in range(4):
        try:
            with requests.get(
                URL, headers={"Range": f"bytes={start}-{start + length - 1}"}, stream=True, timeout=40
            ) as r:
                r.raise_for_status()
                if r.status_code != 206 or len(r.content) != length:
                    raise ValueError("unexpected range")
                path.write_bytes(r.content)
                return r.content
        except (ValueError, requests.RequestException):
            if i == 3:
                raise


def collect():
    # Read only the needed tile index rows and compressed tiles from this COG.
    data = grab(0, 4096)
    assert data[:4] == b"II+\x00"
    pos = struct.unpack_from("<Q", data, 8)[0]
    count = struct.unpack_from("<Q", data, pos)[0]
    tags = {}
    for i in range(count):
        tag, fmt, n, value = struct.unpack_from("<HHQQ", data, pos + 8 + 20 * i)
        tags[tag] = value
    assert tags[322] == tags[323] == 512 and tags[259] == 8 and tags[317] == 1
    assert tags[258] == 32 and tags[339] == 3
    columns = (tags[256] + 511) // 512
    x0, y0, _ = struct.unpack_from("<3d", data, tags[33922] + 24)
    sx, sy, _ = struct.unpack_from("<3d", data, tags[33550])
    x1, x2 = [int((a - x0) / sx / 512) for a in (126.5, 129.22)]
    y1, y2 = [int((y0 - a) / sy / 512) for a in (37.72, 34.95)]
    n1, n2 = y1 * columns + x1, y2 * columns + x2 + 1
    start = np.frombuffer(grab(tags[324] + n1 * 8, (n2 - n1) * 8), dtype="<u8")
    length = np.frombuffer(grab(tags[325] + n1 * 4, (n2 - n1) * 4), dtype="<u4")

    def retrieve(y):
        i = columns * (y - y1)
        end = i + x2 - x1
        body = grab(int(start[i]), int(start[end] + length[end] - start[i]))
        parts = []
        for j in range(i, end + 1):
            offset = int(start[j] - start[i])
            tile = zlib.decompress(body[offset : offset + int(length[j])])
            parts.append(np.frombuffer(tile, "<f4").reshape(512, 512))
        return np.hstack(parts)

    with ThreadPoolExecutor(4) as workers:
        pixels = np.vstack(list(workers.map(retrieve, range(y1, y2 + 1))))
    params = [x0 + sx * x1 * 512, y0 - sy * y1 * 512, sx, sy]
    np.savez_compressed(folder / "korea.npz", params=params, h=pixels)
    print("Height map", pixels.shape, params, np.percentile(pixels[pixels > 0], [0, 10, 50, 90, 100]))


def local_height(x, z):
    if not (folder / "korea.npz").exists():
        collect()
    db = np.load(folder / "korea.npz")
    x0, y0, sx, sy = db["params"]
    lon, lat = project.transform(x + origin[0], origin[1] - z, direction="INVERSE")
    return db["h"][((y0 - lat) / sy).astype(int), ((lon - x0) / sx).astype(int)]


if __name__ == "__main__":
    collect()
