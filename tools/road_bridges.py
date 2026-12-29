"""Shared road cross-sections referenced by the actual travel ways.

The workbook has no geographic coordinates. Use only audited OSM way and
inventory number pairs. Their names, areas and lengths are independently
checked by bridge_inventory.py and the map tests. Preserve the raw tags.
"""

from route import out
from bridge_inventory import byeoram
import json

# OSM way -> facility number. A classification here describes intended
# materials and marking style, never an assertion of access rights.
# Shoulder widths, post and lamp spacing, and individual span lengths are
# estimates within the overall widths and span counts of the inventory.
SECTIONS = {
    708915141: ("117758", "double", "pipes", 1.03),
    693998557: ("120052", "edge", "pipes", 1.08),
    418219055: ("120493", "edge", "pipes", 0.45),
    383333375: ("120480", "oneway", "pipes", 2.63),
    360640854: ("120575", "posts", "fins", 2.06),
    523532424: ("120588", "plain", "pipes", 0),
    126591152: ("129459", "edge", "fins", 1.05),
    488624515: ("716742", "divided", "pipes", 1.28),
    126333937: ("128844", "edge", "pipes", 0.97),
    384842726: ("129358", "edge", "pipes", 0.56),
    418104395: ("031600", "edge", "box", 0.27),
    37398218: ("131216", "red", "fins", 1.26),
    417988700: ("131387", "edge", "fins", 1.12),
    67478135: ("131004", "edge", "fins", 1.55),
}


def road_sections(catalog, links):
    records = {str(row[21]): row for values in catalog.values() for row in values}
    roads = json.loads((out / "roads.json").read_bytes())
    by_start = {w[0]: i for i, w in enumerate(links)}
    sections = []
    for r, following in zip(roads, roads[1:]):
        start, way = r[:2]
        if way not in SECTIONS:
            continue
        fid, paint, rail, shoulder = SECTIONS[way]
        row = records[fid]
        i = by_start[start]
        end = following[0]
        assert links[i][3] == 1 and links[i][7] and abs(links[i + 1][0] - end) < 0.01
        length, width, effective, height, count, longest, structure = row[7:14]
        assert abs(end - start - length) < max(6, length * 0.09)
        title = row[2]
        if way == 488624515:
            old, new = byeoram(catalog)
            assert new == row
            width = round(width + old[8], 2)
            effective = round(effective + old[9], 2)
            title = "별암교"
            assert width == effective == 15.8
        else:
            assert width > effective
        assert effective >= 6 and shoulder + 0.42 < effective * 0.5
        sections.append(
            dict(
                way=way,
                id=fid,
                name=title,
                start=start,
                end=end,
                width=width,
                effective=effective,
                length=length,
                height=height,
                spans=int(count),
                longest=longest,
                structure=structure,
                paint=paint,
                rail=rail,
                shoulder=shoulder,
            )
        )
    assert len(sections) == len(SECTIONS)
    print(
        "Route road bridge sections",
        len(sections),
        round(sum(p["end"] - p["start"] for p in sections), 1),
        "m",
    )
    return sections
