"""Locate the game stops and compare independent published pin locations.

The Bike map has high-precision replacement positions at two renamed sites.
Its other markers often round longitude to .001 deg. For them keep MOIS,
except the starting kiosk already located using the OSM cycle checkpoint.
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
import osmium
import requests
import shapely as sh

from official import url
from route import cache, out, xy, facilities

rename = {"여의도서울마리나": "여의도", "양평군립미술관": "양평자전거쉼터"}


def pins():
    result = {}
    for i in (1, 2, 3, 4, 5, 10):
        target = cache / f"booths-{i}.json"
        if not target.exists():
            response = requests.post(
                "https://www.bike.go.kr/map/getStampList.do?key=2006176973579",
                data={"roadSn": i},
                headers={"Referer": url, "X-Requested-With": "XMLHttpRequest"},
                timeout=30,
            )
            response.raise_for_status()
            stamps = [[r["stampNm"], float(r["stampYp"]), float(r["stampXp"])] for r in response.json()]
            target.write_text(json.dumps(stamps, ensure_ascii=False), encoding="utf8")
        for name, lon, lat in json.loads(target.read_text(encoding="utf8")):
            result[name.replace("인증센터", "").strip()] = xy(lon, lat)
    return result


def apply_pins(stations, line):
    site = pins()
    for s in stations:
        if s["name"] in rename:
            s["name"] = rename[s["name"]]
        if s["name"] in rename.values():
            pos = site[s["name"]]
            pt = sh.Point(pos)
            if pt.distance(line) > 15:
                raise ValueError("Check new station location " + s["name"])
            s.update(pos=pos, at=round(line.project(pt), 2))
    assert all(a["at"] < b["at"] for a, b in zip(stations, stations[1:]))


def compare(pbf):
    from access import approaches

    route = json.loads((out / "route.json").read_text(encoding="utf8"))
    stations = route["stations"]
    apply_pins(stations, sh.LineString(route["points"]))
    approaches(stations, sh.LineString(route["points"]))
    site = pins()
    db = {}
    for ty, name, lon, lat in facilities():
        if ty != "인증센터":
            continue
        name = name.replace("인증센터", "")
        db[rename.get(name, name)] = xy(float(lon), float(lat))
    pos = np.array([s["pos"] for s in stations])
    matches = {}
    nodes = osmium.FileProcessor(str(pbf), osmium.osm.NODE)
    for n in nodes.with_filter(osmium.filter.KeyFilter("checkpoint", "tourism", "amenity", "information")):
        tags = n.tags
        name = tags.get("name:ko", tags.get("name", ""))
        if tags.get("checkpoint") != "cycling" and not any(
            part in name for part in ("인증센터", "인증부스", "인증소")
        ):
            continue
        point = xy(n.lon, n.lat)
        d = np.linalg.norm(pos - point, axis=1)
        k = int(d.argmin())
        if d[k] < min(125, matches.get(k, (math.inf,))[0]):
            matches[k] = (d[k], n.id, point, name)
    evidence = []
    for k, s in enumerate(stations):
        # The original MOIS files still use the older spelling.
        name = s["name"].replace("낙동강하굿둑", "낙동강하구둑")
        r = dict(
            reference="bike" if name in rename.values() else "osm" if k == 0 else "mois",
            mois=db[name],
            bike=site[name],
        )
        if k in matches:
            _, node, r["osm"], r["osmName"] = matches[k]
            r["node"] = node
        evidence.append(r)
        print(name, s["at"], r.get("osmName", "–"))
    print("OSM checkpoints within 125 m", len(matches), "of", len(stations))
    (cache / "station-checks.json").write_text(json.dumps(evidence, ensure_ascii=False), encoding="utf8")
    (out / "route.json").write_text(
        json.dumps(route, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )


if __name__ == "__main__":
    compare(Path(sys.argv[1]))
