"""Join the physical route anchors to the Incheon–Busan stamp list.

Run after audit.py. The optional --online cross-checks the published MOIS
map against K-water's independent CSV, including shared route endpoints.
"""
import argparse
import csv
import json
import os
from pathlib import Path

from pyproj import Transformer


def key(name):
    return "".join(name.split()).replace("인증센터", "").replace("낙동강하구둑", "낙동강하굿둑")


def verify_map(stamps):
    import requests

    # One Seoul checkpoint can be met on either bank; keep both designs.
    # Only the two dam spurs are outside the Incheon–Busan certificate.
    omit = {"충주댐", "안동댐"}
    main = []
    pictures = {}
    for road in (1, 2, 3, 4, 5, 10):
        r = requests.post(
            "https://www.bike.go.kr/map/getStampList.do?key=2006176973579",
            data={"roadSn": road},
            headers={"Referer": "https://www.bike.go.kr/map/index.do?key=2006176973579",
                     "X-Requested-With": "XMLHttpRequest"},
            timeout=25,
        )
        r.raise_for_status()
        entries = r.json()
        mapped = [key(rec["stampNm"]) for rec in entries if str(rec["stampType"]) == "1"]
        if road == 10:
            assert "행촌교차로" in mapped
        else:
            main.extend(mapped)
            for rec in entries:
                name = key(rec["stampNm"])
                if str(rec["stampType"]) == "1" and name not in omit:
                    code = str(rec["stampImg"])
                    assert pictures.setdefault(name, code) == code, name
        print("MOIS", road, "centers", len(mapped), "other pins", len(entries) - len(mapped))
    assert omit <= set(main)
    assert len(main) == 31 and len(set(main)) == 28
    assert "팔당대교" not in main and "행촌교차로" not in main
    assert list(dict.fromkeys(n for n in main if n not in omit)) == [s["name"] for s in stamps]

    survey = Path(__file__).resolve().parents[1] / "src" / "center-photos.json"
    photos = json.loads(survey.read_text("utf-8"))
    assert len(photos) == len(pictures) == len(set(pictures.values())) == 26
    for item, (name, code, _, _) in zip(stamps, photos, strict=True):
        assert item["name"] == name and pictures[name] == code, (name, code, pictures.get(name))
    print("MOIS", len(photos), "field photo IDs verified")


def verify_impressions():
    """Compare the shipped image bytes to the MOIS gallery, including margins."""
    import requests
    from urllib.parse import urljoin

    url = "https://www.bike.go.kr/content.do?key=2006176999884"
    paths = sorted((Path(__file__).resolve().parents[1] / "public" / "stamps").glob("stamp_img*.png"))
    assert len(paths) == 26
    with requests.Session() as session:
        page = session.get(url, timeout=30)
        page.raise_for_status()
        for path in paths:
            src = "/resource/bike/img/content/sub01/" + path.name
            assert src.encode() in page.content, f"MOIS gallery entry changed: {path.name}"
            source = session.get(urljoin(url, src), headers={"Referer": url}, timeout=30)
            source.raise_for_status()
            assert source.content == path.read_bytes(), f"Check updated MOIS impression: {path.name}"
    print(f"{len(paths)} original PNGs match the MOIS passport gallery byte for byte")


def guide(at, sections):
    base = 0
    for leg in sections:
        if at <= leg["end"]:
            return base + leg["guide"] * (at - leg["start"]) / (leg["end"] - leg["start"])
        base += leg["guide"]
    raise ValueError(at)


def town(address):
    province, district, *_ = address.split()
    if province.endswith(("광역시", "특별시")):
        return province[:2]
    if not district.endswith(("시", "군")):
        raise ValueError(address)
    return district[:-1]


def build(folder, online):
    from ttukseom import build as build_north

    route = json.loads((folder / "route.json").read_text(encoding="utf8"))
    report = json.loads((folder / "audit.json").read_text(encoding="utf8"))
    anchors = route["stations"]
    entries = report["registry"]["entries"]
    stamps, rows = [], []
    x0, y0 = report["projectionOrigin"]
    wgs = Transformer.from_crs(5179, 4326, always_xy=True)
    sources = {"mois": "행정안전부 공공데이터", "osm": "OpenStreetMap", "bike": "자전거행복나눔 지도"}
    for s, reg, offset, check in zip(
        anchors, entries, report["stationOffsets"], report["stationChecks"], strict=True
    ):
        s["name"] = key(s["name"])
        # Keep the old geometry indices for all other layers and old saves.
        s["stamp"] = None
        s["center"] = None
        if not reg:
            assert s["name"] == "팔당대교"
            continue
        assert key(reg["name"]) == s["name"], s["name"]
        ref = check["reference"]
        assert offset == check["offsets"][ref]
        s["center"] = {**reg, "town": town(reg["address"]), "offset": offset, "reference": ref}
        if reg["course"] == "오천자전거길":
            assert s["name"] == "행촌교차로"
            continue
        stamps.append(s)
        s["stamp"] = len(stamps) + (len(stamps) >= 4)
        lon, lat = wgs.transform(x0 + s["pos"][0], y0 - s["pos"][1])
        px, pz = check["pickup"]
        pickup_lon, pickup_lat = wgs.transform(x0 + px, y0 - pz)
        spur = s.get("access", {})
        rows.append([
            s["stamp"], s["name"], reg["course"], reg["kind"], reg["address"],
            f'{guide(s["at"], report["sections"]):.3f}', f'{s["at"]:.2f}',
            f"{lat:.7f}", f"{lon:.7f}", f"{pickup_lat:.7f}", f"{pickup_lon:.7f}",
            offset, spur.get("metres", ""), "본선 진입로 분기점" if spur else "본선 통과",
            reg["id"], sources[ref],
        ])
    assert [s["name"] for s in anchors if not s["stamp"]] == ["팔당대교", "행촌교차로"]
    assert len(stamps) == len({s["center"]["id"] for s in stamps}) == 25
    assert sum(s["center"]["kind"] == "유인" for s in stamps) == 6
    assert all(a["at"] < b["at"] for a, b in zip(stamps, stamps[1:]))
    assert stamps[-1]["at"] == report["length"]
    north, check = build_north(folder)
    route["north"] = {"station": north, **check}
    catalog = [*stamps[:3], north, *stamps[3:]]
    assert [s["stamp"] for s in catalog] == list(range(1, 27))
    assert len({s["center"]["id"] for s in catalog}) == 26
    assert sum(s["center"]["kind"] == "무인" for s in catalog) == 20
    reg = north["center"]
    lon, lat = wgs.transform(x0 + north["pos"][0], y0 - north["pos"][1])
    px, pz = check["pickup"]
    plon, plat = wgs.transform(x0 + px, y0 - pz)
    # No invented main-line distance for the north bank. It has its own odometer.
    rows.insert(3, [
        4, north["name"], reg["course"], reg["kind"], reg["address"], "", "",
        f"{lat:.7f}", f"{lon:.7f}", f"{plat:.7f}", f"{plon:.7f}", reg["offset"], "",
        "한강 북단 별도 구간 320 m", reg["id"], sources[reg["reference"]],
    ])
    for row in rows:
        row.append("서울 북단 · 광나루와 택1" if row[0] == 4 else
                   "서울 남단 · 뚝섬과 택1" if row[0] == 5 else "공통")
    if online:
        verify_map(catalog)
        verify_impressions()
    (folder / "route.json").write_text(
        json.dumps(route, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    with (folder / "stamps.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow([
            "스탬프 번호", "인증센터", "수자원공사 등록 구간", "유무인 구분", "등록 주소 (2026-09-14)",
            "633km 기준 환산 거리(km)", "게임 획득 위치 중심선(m)", "표지 위도(WGS84)", "표지 경도(WGS84)",
            "게임 획득 지점 중심선 위도(WGS84)", "게임 획득 지점 중심선 경도(WGS84)",
            "획득 위치와 표지 간 직선거리(m)", "지도 진입로 길이(m)", "게임 획득 기준",
            "수자원공사 자료 번호", "표지 좌표 출처", "인증 구분",
        ])
        writer.writerows(rows)
    print(f"{len(catalog)} passport designs, {len(stamps)} main checkpoints, {len(anchors)-len(stamps)} waypoints")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--online", action="store_true")
    build(Path(os.environ.get("TOUR_DATA", "public")), parser.parse_args().online)
