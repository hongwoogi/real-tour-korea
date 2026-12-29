"""Reproduce the Korean tour corridor from public sources in an isolated output directory.

Run from the repository root. Cached source downloads are shared. Run a single
build at a time. Only drive the game from public/, never from the source cache.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

import requests

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
OSM = "leaffish-kr.osm.pbf"
PBF_URL = "https://download.geofabrik.de/asia/south-korea/south-korea-261223.osm.pbf"
PINS = json.loads(Path(__file__).with_name("snapshot.json").read_text(encoding="utf8"))
TRACKS = {
    **{
        f"ridy-{code}.gpx": f"https://ridy.kr/api/courses/{code}/gpx/ridy-course.gpx"
        for code in (17, 599, 19, 20, 22)
    },
    "kukto-jongju.gpx": "https://gpsroute.site/gpx/kukto-jongju.gpx",
    "bikem.gpx": "https://drive.usercontent.google.com/download?id=1W9PDWhCqgS4AtLvy5I7aVuuk6uC0O547&export=download",
    "platoon.gpx": "https://www.platooncycles.com/content/files/2026/10/PlatoonCycles_XC_Incheon-Busan_v1.1.gpx",
    "sprocketry.gpx": "https://drive.usercontent.google.com/download?id=1JzMlfR_UVp7IOuspJlWuO4bNQIrwPNlA&export=download",
}
STEPS = ("archives", "track", "land", "vegetation", "buildings", "bridges", "streets", "audit")


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def pinned_download(name, url, referer=None):
    """Keep the private comparison inputs out of the distribution."""
    dest = CACHE / name
    if dest.exists():
        if digest(dest) != PINS[name]:
            raise ValueError(
                f"Unexpected content in {dest}. Check the dated release in tools/snapshot.json."
            )
        return dest
    tmp = dest.with_suffix(dest.suffix + ".part")
    print(f"Downloading {dest.name}", flush=True)
    headers = {"Referer": referer} if referer else {}
    try:
        with requests.get(url, headers=headers, stream=True, timeout=(30, 120)) as reply:
            reply.raise_for_status()
            with tmp.open("wb") as f:
                for chunk in reply.iter_content(524288):
                    f.write(chunk)
    except requests.exceptions.SSLError:
        # Some government sites need the system root store. Retain TLS verification.
        curl = shutil.which("curl.exe" if os.name == "nt" else "curl")
        if not curl:
            raise
        flags = ["--referer", referer] if referer else []
        subprocess.run(
            [curl, "--fail", "--location", "--silent", "--show-error", *flags, "--output", str(tmp), url],
            check=True,
        )
    if digest(tmp) != PINS[name]:
        raise ValueError(
            f"{name} changed on the source server. Verify the release before revising snapshot.json."
        )
    tmp.replace(dest)
    return dest


def pbf_path(given):
    if given:
        if not given.is_file():
            raise FileNotFoundError(given)
        return given.resolve()
    for f in [CACHE / OSM, Path(tempfile.gettempdir()) / OSM]:
        if f.is_file() and digest(f) == PINS[OSM]:
            return f
    return pinned_download(OSM, PBF_URL)


def inputs(pbf):
    mismatches = []
    for name, expected in PINS.items():
        path = pbf if name == OSM else CACHE / name
        if not path.is_file() or digest(path) != expected:
            mismatches.append(name)
    if mismatches:
        print("Snapshot inputs missing or different:", ", ".join(mismatches), flush=True)
    else:
        print(f"All {len(PINS)} primary snapshot checksums match.", flush=True)
    return not mismatches


def compare(folder):
    """Asset-free comparison. Ignore irrelevant object key ordering in JSON."""
    public = ROOT / "public"
    if folder.resolve() == public.resolve():
        raise ValueError("Choose a staged --out to compare with public.")
    files = [
        "context.json",
        "route.json",
        "stamps.csv",
        "ttukseom.json",
        "ways.json",
        "roads.json",
        "audit.json",
        "deviations.bin",
        "rider.bin",
    ]
    ctx = json.loads((public / "context.json").read_text(encoding="utf8"))
    files.extend(f"land/{x}_{z}.{ext}" for x, z in ctx["tiles"] for ext in ("bin", "webp", "chm"))
    diff = []
    for name in files:
        a, b = folder / name, public / name
        if a.exists() and digest(a) == digest(b):
            continue
        if (
            a.exists()
            and name.endswith(".json")
            and json.loads(a.read_bytes()) == json.loads(b.read_bytes())
        ):
            continue
        diff.append(name)
    print(f"Compared {len(files)} generated files to public/. Differences: {len(diff)}.", flush=True)
    if diff:
        print("First differences:", ", ".join(diff[:12]))
    return not diff


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, default=CACHE / "rebuild", help="Output, default .cache/rebuild"
    )
    parser.add_argument("--pbf", type=Path, help="Geofabrik South Korea .osm.pbf")
    parser.add_argument("--start", choices=STEPS, default=STEPS[0], help="Resume an interrupted build")
    parser.add_argument("--compare", action="store_true", help="Compare the final result with public/")
    parser.add_argument("--compare-only", action="store_true", help="Only compare the existing output")
    parser.add_argument("--check-inputs", action="store_true", help="Only verify the local input snapshots")
    args = parser.parse_args()
    folder = args.out.resolve()
    if args.compare_only:
        return int(not compare(folder))
    if args.check_inputs:
        pbf = args.pbf or CACHE / OSM
        if not args.pbf and not pbf.exists():
            pbf = Path(tempfile.gettempdir()) / OSM
        return int(not inputs(pbf))
    if args.compare and folder == (ROOT / "public").resolve():
        parser.error("Choose a staged --out for --compare")
    os.chdir(ROOT)
    os.environ.update(TOUR_DATA=str(folder), PYTHONIOENCODING="utf8", PYTHONUTF8="1")
    CACHE.mkdir(exist_ok=True)
    folder.mkdir(exist_ok=True, parents=True)
    if not shutil.which("node"):
        raise RuntimeError("Install Node.js and run npm ci first.")
    from bridge_inventory import URL

    start = time.monotonic()

    def enabled(stage):
        return STEPS.index(args.start) <= STEPS.index(stage)

    def run(tool, *ex):
        cmd = ["node"] if tool.endswith(".mjs") else [sys.executable, "-u"]
        print(f"[{time.monotonic() - start:.0f}s] {tool}", flush=True)
        subprocess.run([*cmd, "tools/" + tool, *ex], check=True)

    # Rebuild the selected OSM network for every full build, even on a cache hit.
    pbf = pbf_path(args.pbf) if enabled("streets") else None
    if enabled("archives"):
        run("register.mjs")
        run("places.mjs")
    if enabled("track"):
        run("network.py", pbf)
        run("route.py")
        run("checkpoints.py", pbf)
        run("ways.py")
    if enabled("land"):
        # Reset the centreline as well as the terrain if reusing an output
        # directory. Never apply survey corrections twice to the same profile.
        run("relief.py")
        run("extract.py", pbf)
        run("streetdata.py", pbf)
        run("footprints.py")
        run("heightmap.py")
        run("land.py")  # also packs the terrain colour and supported water masks
        run("city_terrain.py")
        run("amenities.py")
    if enabled("vegetation"):
        run("canopy.py")
    if enabled("buildings"):
        run("register.py", pbf)
        run("globalheight.py")
    if enabled("bridges"):
        pinned_download("bti2026.xls", URL, "https://bti.kict.re.kr/bti/publicMain/main.do")
        run("susan.py")
    run("cycle_roads.mjs")
    run("bike_widths.py")
    # Geometry on both sides of the engine is audited using the same runtime sampling.
    run("trace.mjs")
    if enabled("bridges"):
        run("bridges.py", "--index", pbf)
        run("bridge_inventory.py")
        run("bridges.py")
        run("tunnels.py")
    if enabled("streets"):
        run("connections.py", pbf)
        run("streets.py", pbf)
        run("railways.py", pbf)
        run("outdoors.py", pbf)
        run("trails.py")
        run("seoul.py")
        run("street_trees.py")
        run("city_services.py")
        run("street_lights.py")
        run("building_parts.py", pbf)
        run("course_crossings.py")
        run("stops.mjs")
        run("bus_stops.py")
        run("seoul_heights.py")
        run("farmmap.py")
    from link_review import FILE as road_file, SOURCE, PAGE

    pinned_download(road_file, SOURCE, PAGE)
    for name, url in TRACKS.items():
        pinned_download(name, url)
    run("official.py")
    run("audit.py")
    run("stamps.py")
    if args.start == "archives":
        inputs(pbf)
    print(f"Generated {folder} in {time.monotonic() - start:.1f} s", flush=True)
    return int(args.compare and not compare(folder))


if __name__ == "__main__":
    sys.exit(main())
