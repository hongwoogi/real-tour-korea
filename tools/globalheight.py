"""Per-building height estimates from Che et al., 3D-GloBFP, 2020.
https://doi.org/10.5281/zenodo.11397015  (CC BY 4.0)
"""

import hashlib
import json
import shutil
import subprocess

import numpy as np
import pyogrio as pg
import requests
import shapely as sh
from route import project, origin, cache, out
from structures import Structures

base = cache / "glo-kr"
archive = cache / "3D-GloBFP-KR.rar"
shape = base / "South_Korea.shp"


def fetch():
    if not archive.exists():
        url = "https://zenodo.org/api/records/11397015/files/South_Korea.rar/content"
        with requests.get(url, stream=True, timeout=180) as r, archive.with_suffix(".part").open("wb") as f:
            r.raise_for_status()
            for block in r.iter_content(1024 * 512):
                f.write(block)
        archive.with_suffix(".part").replace(archive)
    with archive.open("rb") as f:
        if hashlib.file_digest(f, "md5").hexdigest() != "059b98dc7ac206632aa7a8b6e7d08739":
            raise ValueError("Check South_Korea.rar download")
    if not shape.exists():
        if not shutil.which("7z"):
            raise RuntimeError("Install 7-Zip to unpack this dataset")
        subprocess.run(["7z", "x", str(archive), "-o" + str(base), "South_Korea.*", "-y"], check=True)


def geographic(a):
    lon, lat = project.transform(a[:, 0] + origin[0], origin[1] - a[:, 1], direction="INVERSE")
    return np.column_stack([lon, lat])


def local(a):
    x, y = project.transform(*a.T)
    return np.column_stack([x - origin[0], origin[1] - y])


def sample():
    route = json.loads((out / "route.json").read_text(encoding="utf8"))["points"]
    key = hashlib.sha256(np.asarray(route).tobytes()).hexdigest()[:12]
    sample = base / (key + ".npz")
    if not sample.exists():
        fetch()
        region = sh.transform(sh.LineString(route).simplify(60).buffer(1860), geographic)
        sh.prepare(region)
        heights = []
        shapes = []
        with pg.raw.open_arrow(
            shape, columns=["Height"], bbox=region.bounds, use_pyarrow=True, batch_size=34000
        ) as (meta, batches):
            assert meta["crs"] == "EPSG:4326"
            for batch in batches:
                polygons = sh.from_wkb(batch["wkb_geometry"].to_numpy(zero_copy_only=False))
                mask = sh.intersects(region, polygons)
                if mask.any():
                    heights.append(batch["Height"].to_numpy()[mask])
                    shapes.append(sh.transform(polygons[mask], local))
        geom = sh.buffer(np.concatenate(shapes), 0)
        # WKB must not be stored as a string array (trailing zero bytes matter).
        wkb = sh.to_wkb(geom, hex=True)
        np.savez_compressed(sample, wkb=np.asarray(wkb, dtype="S"), ht=np.concatenate(heights))
    with np.load(sample) as arr:
        return sh.from_wkb(arr["wkb"].astype(object)), arr["ht"]


def intersect(db):
    shapes, height = sample()
    print("3D-GloBFP nearby estimates", len(height), flush=True)
    a, b = db.index.query(shapes, predicate="intersects")
    overlap = sh.area(sh.intersection(shapes[a], db.geometry[b]))
    iou = overlap / np.maximum(0.1, db.area[b] + sh.area(shapes[a]) - overlap)
    selected = (iou >= 0.55) & (height[a] >= 2.5) & (height[a] < 400)
    print("Overlapping", len(b), "IoU >=55%", int(selected.sum()), flush=True)
    # Don't let one footprint silently describe multiple wings or vice versa.
    unique = (np.bincount(b[selected], minlength=len(db.rows))[b] == 1) & (
        np.bincount(a[selected], minlength=len(shapes))[a] == 1
    )
    return b[selected & unique], height[a[selected & unique]], iou[selected & unique]


def fuse(db):
    indices, model, score = intersect(db)
    changed = 0
    for i, h in zip(indices, model):
        row = db.rows[i]
        # Never replace recorded height, floors, or a previous fusion. Only
        # the original unknown and neighbourhood-estimate records are eligible.
        if row[3] not in (0, 3):
            continue
        prior = row[1] * 0.1
        size = db.area[i]
        use = row[2]
        if not prior:
            estimate = h
        else:
            # The global model tends to underestimate apartment towers and
            # overestimate large sheds here. Keep existing tower/industrial
            # priors. Give the per-building estimate more influence on smaller
            # residential plots than on large complexes.
            if use in (1, 2) or size >= 450:
                continue
            weight = 0.65 if size < 120 else 0.5
            if h > max(18, prior * 2.6) or h < prior * 0.25:
                continue
            estimate = (1 - weight) * prior + weight * h
        row[1] = round(10 * estimate)
        row[3] = 6
        changed += 1
    print("Updated modelled heights", changed, flush=True)
    db.save({"globeCorrespondence": len(indices)})


if __name__ == "__main__":
    fuse(Structures())
