"""Local Overture Maps buildings extract. Read only the Parquet row groups
intersecting the travel corridor; cache both the STAC inventory and the data.
"""

import json, threading
import time
from concurrent.futures import ThreadPoolExecutor

import requests
import numpy as np
import shapely as sh
from route import out, cache, project, origin

release = "2026-12-16.0"
folder = cache / "overture" / release
folder.mkdir(parents=True, exist_ok=True)
client = threading.local()


def get(url):
    if not hasattr(client, "session"):
        client.session = requests.Session()
    for attempt in range(4):
        try:
            r = client.session.get(url, timeout=20)
            r.raise_for_status()
            return r.json()
        except requests.RequestException:
            if attempt == 3:
                raise
            time.sleep(2 * attempt + 1)


def item(url):
    path = folder / url.split("/")[-1]
    if not path.exists():
        info = get(url)
        path.write_text(json.dumps(info))
        return info
    return json.loads(path.read_text())


def region():
    route = sh.LineString(json.loads((out / "route.json").read_text(encoding="utf8"))["points"])

    def geographic(p):
        lon, lat = project.transform(p[:, 0] + origin[0], origin[1] - p[:, 1], direction="INVERSE")
        return np.column_stack([lon, lat])

    return sh.transform(route.simplify(16).buffer(1900), geographic)


def inventory(area):
    listing = item(f"https://stac.overturemaps.org/{release}/buildings/building/collection.json")
    hrefs = [q["href"] for q in listing["links"] if q["rel"] == "item"]
    matches = []
    with ThreadPoolExecutor(5) as pool:
        for info in pool.map(item, hrefs):
            if area.intersects(sh.box(*info["bbox"])):
                matches.append(info["assets"]["aws"]["href"])
                print(info["id"], np.round(info["bbox"], 4), flush=True)
    return matches


def chunk(url, start, end):
    path = folder / (url.rsplit("/", 1)[1][:10] + f"-{start}-{end}.row")
    if not path.exists() or path.stat().st_size != end - start + 1:
        for attempt in range(4):
            try:
                r = requests.get(url, headers={"Range": f"bytes={start}-{end}"}, timeout=60)
                r.raise_for_status()
                if r.status_code != 206 or len(r.content) != end - start + 1:
                    raise ValueError("Invalid range")
                path.write_bytes(r.content)
                break
            except (ValueError, requests.RequestException):
                if attempt == 3:
                    raise
                time.sleep(attempt + 1)
    return start, path


def parts(url, area):
    import pyarrow.parquet as pq

    num = url.rsplit("/", 1)[-1].split("-")[1]
    info = json.loads((folder / (num + ".json")).read_text())
    size = info["assets"]["aws"]["file:size"]
    start, footer = chunk(url, size - 1572864, size - 1)
    dest = folder / (num + ".part.parquet")
    # Only requested columns/rows are populated. Do not treat the sparse
    # transport file as a complete Parquet dataset.
    with dest.open("wb") as f:
        f.write(b"PAR1")
        f.seek(start)
        f.write(footer.read_bytes())
    groups = []
    req = []
    source = pq.ParquetFile(dest)
    for k in range(source.num_row_groups):
        row = source.metadata.row_group(k)
        byname = {row.column(i).path_in_schema: row.column(i) for i in range(row.num_columns)}
        bounds = sh.box(
            byname["bbox.xmin"].statistics.min,
            byname["bbox.ymin"].statistics.min,
            byname["bbox.xmax"].statistics.max,
            byname["bbox.ymax"].statistics.max,
        )
        if area.intersects(bounds):
            col = byname["sources.list.element.property"]
            first = col.dictionary_page_offset or col.data_page_offset
            last = byname["bbox.ymax"].file_offset
            groups.append(k)
            req.append((first, last))
    source.close()
    print(num, len(groups), "row groups", round(sum(b - a for a, b in req) / 1e6), "MB", flush=True)
    with dest.open("r+b") as f, ThreadPoolExecutor(5) as pool:
        for pos, path in pool.map(lambda q: chunk(url, *q), req):
            f.seek(pos)
            f.write(path.read_bytes())
    return pq.ParquetFile(dest), groups


def extract(url, area):
    import pyarrow as pa

    src, groups = parts(url, area)
    sh.prepare(area)
    cols = [
        "geometry",
        "sources",
        "height",
        "num_floors",
        "is_underground",
        "class",
        "subtype",
        "roof_shape",
        "roof_height",
        "roof_color",
        "facade_color",
    ]

    def convert(coords):
        x, y = project.transform(*coords.T)
        return np.column_stack((x - origin[0], origin[1] - y))

    for index in groups:
        table = src.read_row_group(index, columns=cols, use_threads=False)
        geom = sh.from_wkb(table.column("geometry").to_numpy(), on_invalid="ignore")
        good = np.flatnonzero(sh.intersects(geom, area))
        if not len(good):
            continue
        attrs = table.drop(["geometry"]).take(pa.array(good)).to_pylist()
        for shape, t in zip(sh.transform(geom[good], convert), attrs):
            if t["is_underground"]:
                continue
            source = t["sources"][0].get("dataset") if t["sources"] else "?"
            if shape.geom_type == "MultiPolygon":
                shape = max(shape.geoms, key=lambda g: g.area)
            if shape.geom_type != "Polygon" or shape.area < 18 or not shape.is_valid:
                continue
            yield (
                shape,
                t["height"] or 0,
                t["num_floors"] or 0,
                t["class"] or t["subtype"] or "",
                source,
                t["roof_shape"] or "",
                t["roof_color"] or "",
                t["facade_color"] or "",
            )
    src.close()


if __name__ == "__main__":
    from collections import Counter
    import pickle, gzip

    area = region()
    urls = inventory(area)
    records = []
    for u in urls:
        records.extend(extract(u, area))
        print(len(records), "buildings so far", flush=True)
    with gzip.open(cache / "overture.pkl.gz", "wb", compresslevel=3) as f:
        pickle.dump(records, f, protocol=5)
    print(
        "sources",
        Counter(x[4] for x in records),
        "heights",
        sum(bool(a[1]) for a in records),
        "storeys",
        sum(bool(a[2]) for a in records),
        flush=True,
    )
