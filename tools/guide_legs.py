"""Check individual labelled distances against comparable pairs of track positions.

Values in LABELS are read from the diagrams themselves. The Nakdonggang
diagram's Chilgok to Gangjeong distance is 36, not the 26 in the alt text.
Do not scale a measured distance by a published total in this module.
"""

import numpy as np
import shapely as sh
from rebuild import pinned_download

# Original diagram filename, then (arrival stamp, one or more labelled km).
# Use the Gwangnaru bank. Skip Haengchon, a game-only stop. The first leg
# starts at zero in the plaza rather than 10.91 m in at the first kiosk.
LABELS = (
    ("ara_cycle_map", [(1, [21])]),
    ("info_map02", [(2, [15]), (3, [15, 8]), (4, [15])]),
    ("info_map03", [(5, [6]), (6, [4, 20]), (7, [16]), (8, [14]), (9, [10]), (10, [28]), (11, [30, 6])]),
    ("info_map05", [(12, [28]), (14, [19]), (15, [22]), (16, [31])]),
    (
        "info_map06",
        [
            (17, [11]),
            (18, [17]),
            (19, [19]),
            (20, [35]),
            (21, [36]),
            (22, [23]),
            (23, [38]),
            (24, [55]),
            (25, [55]),
            (26, [35]),
        ],
    ),
)
ANCHOR_LIMIT = 35.0


def pieces(data, sources, tracks):
    route = sh.LineString(data["points"])
    stations = data["stations"]
    result = []
    prev = 0
    pos = 0.0
    for group, (name, steps) in enumerate(LABELS):
        url = "https://bike.go.kr/resource/bike/img/content/sub01/" + name + ".jpg"
        pinned_download("MOIS-" + name + ".jpg", url)
        legs = []
        for idx, labels in steps:
            end = stations[idx]["at"]
            points = sh.line_interpolate_point(route, [pos, end])

            def measure(line, directed=False):
                distance = sh.distance(line, points)
                gap = float(np.max(distance))
                a, b = sh.line_locate_point(line, points)
                if directed and b <= a:
                    raise ValueError("Unexpected GPX order")
                return dict(
                    gap=round(gap, 2),
                    offsets=[round(float(x), 2) for x in distance],
                    metres=round(abs(float(b - a)), 2) if gap <= ANCHOR_LIMIT else None,
                )

            official = [p for p in map(measure, sources[group]) if p["metres"] is not None]
            legs.append(
                dict(
                    a=prev,
                    b=idx,
                    labels=labels,
                    metres=round(end - pos, 2),
                    portal=official[0] if len(official) == 1 else None,
                    files=[measure(t, True) for t in tracks],
                )
            )
            prev, pos = idx, end
        result.append(dict(source=url, diagramKm=sum(sum(labels) for _, labels in steps), legs=legs))
    assert prev == len(stations) - 1
    assert abs(sum(k["metres"] for g in result for k in g["legs"]) - route.length) < 0.02
    return dict(limit=ANCHOR_LIMIT, groups=result)
