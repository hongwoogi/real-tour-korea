"""Resample ESA WorldCover 2021 v200 labels for each terrain cell."""

from concurrent.futures import ThreadPoolExecutor
import requests
import rasterio
from rasterio.warp import reproject, transform_bounds
from affine import Affine
import numpy as np
from route import origin, cache


def get_tile(name):
    key = "ESA_WorldCover_10m_2021_v200_" + name + "_Map.tif"
    dest = cache / key
    if not dest.exists():
        with requests.get(
            "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/" + key,
            stream=True,
            timeout=80,
        ) as r:
            r.raise_for_status()
            with open(str(dest) + ".tmp", "wb") as f:
                for part in r.iter_content(1024 * 256):
                    f.write(part)
        (cache / (key + ".tmp")).replace(dest)
    return dest


def fetch():
    with ThreadPoolExecutor(3) as pool:
        return list(pool.map(get_tile, ["N36E126", "N33E126", "N33E129"]))


class Cover:
    def __init__(self):
        self.labels = [rasterio.open(t) for t in fetch()]

    def read(self, x, z, size=4096, spacing=16):
        edge = size // spacing + 1
        result = np.zeros((edge, edge), dtype=np.uint8)
        affine = Affine(spacing, 0, origin[0] + x - spacing / 2, 0, -spacing, origin[1] - z + spacing / 2)
        west, south, east, north = transform_bounds(
            5179,
            4326,
            origin[0] + x - 12,
            origin[1] - z - size - 12,
            origin[0] + x + size + 12,
            origin[1] - z + 12,
        )
        for src in self.labels:
            if (
                src.bounds.left >= east
                or src.bounds.right <= west
                or src.bounds.bottom >= north
                or src.bounds.top <= south
            ):
                continue
            reproject(
                rasterio.band(src, 1),
                result,
                dst_transform=affine,
                dst_crs="EPSG:5179",
                init_dest_nodata=False,
                resampling=rasterio.enums.Resampling.nearest,
            )
        return result


if __name__ == "__main__":
    print(fetch())
