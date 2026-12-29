"""Package the built static website. Use only the standard library."""

from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile


def archive():
    root = Path(__file__).resolve().parent.parent
    dist = root / "dist"
    target = root / "real-tour-web.zip"
    for name in ("index.html", "accuracy.html", "stamps.html", "compare.html", "pace.html", "sources.html", "journey.wasm", "route.json", "stamps.csv", "ttukseom.json"):
        if not (dist / name).is_file():
            raise SystemExit("Run npm run build before packaging.")
    if len(list((dist / "stamps").glob("stamp_img*.png"))) != 26:
        raise SystemExit("Missing passport impressions. Run npm run build.")
    for view in ("site", "landmark"):
        for number in range(1, 27):
            preview = dist / "centers" / f"{view}-{number:02}.jpg"
            if not preview.is_file():
                raise SystemExit(f"Missing {preview.name}. Run npm run views:centers, then rebuild.")
    cache = root / ".cache"
    cache.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=cache) as temp:
        package = Path(temp) / target.name
        with ZipFile(package, "w", ZIP_DEFLATED, compresslevel=6) as data:
            for file in sorted(dist.rglob("*")):
                if file.is_file():
                    data.write(file, file.relative_to(dist).as_posix())
            start = (root / "docs" / "START.txt").read_text(encoding="utf-8")
            data.writestr("START.txt", start.replace("\n", "\r\n").encode("utf-8-sig"))
            for name in ("route-comparison.csv", "road-gaps.csv", "performance.json"):
                data.write(root / "docs" / name, "checks/" + name)
        with ZipFile(package) as data:
            failed = data.testzip()
            if failed:
                raise SystemExit("Invalid archive member: " + failed)
            count = len(data.namelist())
        package.replace(target)
        print(f"{target.name}  {count} files  {target.stat().st_size:,} bytes")


if __name__ == "__main__":
    archive()
