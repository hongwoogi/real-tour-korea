"""Join the parallel road and cycleway in the Dodongseowon mountain tunnel.

The 2026 inventory contains the vehicle bore. Do not match the former
Jungang railway cycling tunnels by name to parallel national road tunnels.
"""

import gzip
import json
import pickle

import shapely as sh
import xlrd
from route import cache, out


def dodong():
    book = xlrd.open_workbook(str(cache / "bti2026.xls"), on_demand=True)
    sheet = book.sheet_by_name("2025_터널")
    (row,) = [sheet.row_values(i) for i in range(1, sheet.nrows) if sheet.cell_value(i, 17) == "801401"]
    assert row[2:7] == ["도동서원터널", "대구광역시", "달성군", "구지면", "도동리"]
    length, width, useful, height = map(float, row[7:11])
    road_id, cycle_id = 758567785, 942801991
    with gzip.open(cache / "network.pkl.gz", "rb") as stream:
        nodes, ways = pickle.load(stream)
    assert all(ways[i][1]["tunnel"] == "yes" for i in (road_id, cycle_id))
    axis = ways[road_id][0]
    road = sh.LineString([nodes[n] for n in axis])
    bike = sh.LineString([nodes[n] for n in ways[cycle_id][0]])
    assert abs(bike.length - length) < 12 and abs(road.length - length) < 12
    assert 4 < road.distance(bike) < 7 and sh.hausdorff_distance(bike, road) < 8
    with gzip.open(cache / "selected.pkl.gz", "rb") as stream:
        rows = pickle.load(stream)
    (idx,) = [i for i, r in enumerate(rows) if r[1] == cycle_id]
    start, end = rows[idx][0], rows[idx + 1][0]
    assert abs(end - start - bike.length) < 0.25
    trace = json.loads((out / "route.json").read_bytes())
    first = sh.LineString(trace["points"]).interpolate(start)
    if first.distance(sh.Point(road.coords[-1])) < first.distance(sh.Point(road.coords[0])):
        road = sh.reverse(road)
        axis = axis[::-1]
    approaches = []
    for node in (axis[0], axis[-1]):
        (approach,) = [
            k
            for k, (ids, t, _) in ways.items()
            if k != road_id and node in (ids[0], ids[-1]) and t.get("highway") == "residential"
        ]
        approaches.append(approach)
    assert first.distance(sh.Point(road.coords[0])) < 7
    return dict(
        name=row[2],
        id=row[17],
        year=int(row[16]),
        length=length,
        width=width,
        carriageway=useful,
        height=height,
        road=road_id,
        cycle=cycle_id,
        approaches=approaches,
        start=round(start, 3),
        end=round(end, 3),
        axis=[list(p) for p in road.coords],
    )


if __name__ == "__main__":
    data = dodong()
    path = out / "context.json"
    context = json.loads(path.read_bytes())
    context["dodong"] = data
    path.write_text(json.dumps(context, separators=(",", ":")), encoding="utf8")
    print(data["name"], data["id"], data["length"], "m", len(data["axis"]), "road points")
