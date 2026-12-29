"""Read the five polylines displayed in the public Bike.go.kr course map.
Keep the files local: they are a comparison source, not part of the game data.
"""

import requests
import json
from route import cache

url = "https://www.bike.go.kr/map/roadMap.do?key=2006176973579&roadSn=2&roadType=1&xp=37.549826&yp=126.983513&zm=11"


def fetch():
    with requests.Session() as client:
        client.headers["User-Agent"] = "RealTour/1.0 cycling course comparison"
        for i in range(1, 6):
            target = cache / f"course-{i}.json"
            if target.exists():
                continue
            response = client.post(
                "https://www.bike.go.kr/map/getLineList.do?key=2006176973579",
                data={"roadSn": str(i)},
                headers={"Referer": url, "X-Requested-With": "XMLHttpRequest"},
                timeout=30,
            )
            response.raise_for_status()
            result = response.json()[0]
            lines = [
                [
                    [float(p["lineYp"]), float(p["lineXp"])]
                    for p in result["roadList"]
                    if p["lineOrdr"] == item
                ]
                for item in result["roadHeadList"]
            ]
            print(i, len(result["roadList"]), [len(p) for p in lines], flush=True)
            assert len(lines) > 0
            target.write_text(json.dumps(lines))


def download_sample():
    """MOIS public preview of the cycle route layer. Only the published sample."""
    target = cache / "safety60.csv"
    if not target.exists():
        reply = requests.post(
            "https://www.safetydata.go.kr/disaster-data/downloadData",
            json={"dataSn": 60},
            headers={"Referer": "https://www.safetydata.go.kr/disaster-data/view?dataSn=60"},
            timeout=45,
        )
        reply.raise_for_status()
        if b"GEOM" not in reply.content[:300]:
            raise ValueError("Missing line geometry in MOIS preview")
        target.write_bytes(reply.content)
    return target


if __name__ == "__main__":
    fetch()
    download_sample()
