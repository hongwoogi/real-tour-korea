"""Derive surface materials, true way references and rendered widths from the
directed OSM edge sequence actually used by the journey. No nearest-way lookup.
"""

import gzip
import pickle
import json
import re
from collections import Counter
from route import cache, out

# Above a sluice the through cycleway may have no explicit bridge attribute.
decks = {562447404: "낙단보"}
major = {
    "tertiary",
    "primary",
    "secondary",
    "trunk",
    "tertiary_link",
    "trunk_link",
    "secondary_link",
    "primary_link",
}
road_width = {
    "path": 2.4,
    "track": 3.1,
    "footway": 2.2,
    "service": 3.55,
    "residential": 4.5,
    "unclassified": 4.6,
    "living_street": 4,
    "pedestrian": 3,
    "cycleway": 3.0,
}


def classify(wid, t):
    kind = t["highway"]
    span = t.get("bridge", "no") != "no" or wid in decks
    tube = t.get("tunnel") == "yes"
    material = t.get("surface", "")
    shared = kind in major
    width_str = t.get("width", t.get("width:carriageway", ""))
    measured = float(width_str) if re.fullmatch("[0-9]+([.][0-9]+)?", width_str) else None
    lanes = int(t["lanes"]) if t.get("lanes", "").isdigit() else 0
    typical = min(10, max(3.35, 3.16 * (lanes or 2))) if shared else road_width.get(kind, 3.2)
    w = max(1.8, min(11, measured or typical))
    if wid == 0:
        w = 4.84
    if wid < 0:
        w = 3.2
    code = (
        2
        if material == "concrete"
        else 3
        if material == "wood"
        else 4
        if material == "paving_stones"
        else 6
        if material in ("gravel", "fine_gravel", "dirt")
        else 1
        if shared
        else 5
        if kind not in ("cycleway", "footway", "path")
        else 0
    )
    name = t.get("name:ko", t.get("name", ""))
    label = decks.get(wid, name.split(" (")[0].split(" :")[0]) if span or tube else ""
    if label in ("자전거길", "남한강 자전거길", "한강 자전거길", "낙동강 자전거길", "한강남자전거길"):
        label = ""
    if wid == 488624515:
        assert span and shared
        label, w = "별암교", 15.8
    if wid in (488624514, 488624511):
        w = 13.8
    if wid == 766835096:
        w, code, shared = 6.2, 1, True
    if wid == 383333375:
        label = "목행교"
    if wid == 272810686:
        label = "북한강철교"
    if wid == 1053500620:
        label = "팔당대교"
    if wid == 553763625:
        label = "강정고령보"
    if wid == 418108107:
        label = "상주보"
    if wid in decks or wid == 855877946:
        code = 0
    # June 2025 replacement at the Anyangcheon mouth. The two 3 m OSM
    # tags describe the old width. Preserve those tags in roads.json.
    # Seoul project 2012023100599, new deck 9.5 m, cycleway 4 m.
    anyang = wid in (1590396179, 298993752)
    if anyang:
        assert span and kind == "cycleway"
        label = "안양천교"
        w = 4
    # On Susan Bridge the OSM tour shares the northbound road axis.
    # Keep that axis and all its tags for export. Render the protected path
    # at the outside of the KICT 23 m section (9 m of road in each direction).
    if wid == 784097963:
        assert kind == "trunk" and span
        code, label, w, shared = 4, "수산대교", 2.1, False
    if wid == 561932961:
        code, label, w = 2, "수산대교 진입로", 2.5
    if wid == 671381796:
        code, label, w = 2, "수산대교 진출로", 2.4
    # The mapped width describes only the bike lane. The flat riverside
    # footway on its left is visible in the dated survey reference links.
    seondong = wid == 579439111
    if seondong:
        assert kind == "cycleway" and w == 3 and not shared
        label = "선동~미사동"
    profile = [
        code,
        round(w * 10),
        2 if tube else 1 if span else 0,
        label,
        int(anyang or seondong or t.get("segregated") == "yes"),
        int(t.get("lit") == "yes"),
        int(shared),
    ]
    return profile, [wid, name or label, kind, measured, material, t.get("segregated"), lanes]


def write(name, data):
    (out / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


def road_side(tags, forward):
    """Turn OSM left/right into rider-relative sides along the chosen way.
    Return 1 painted lane, 2 separate track, 3 shared, negated on the left.
    Generic tags give a type; their side and the corridor width are inferred.
    """
    one = tags.get("oneway", "yes" if tags.get("junction") == "roundabout" else "no") in (
        "yes",
        "1",
        "true",
        "-1",
    )
    default = tags.get("cycleway:both", tags.get("cycleway", ""))
    right = tags.get("cycleway:right", default)
    left = tags.get("cycleway:left", default if not one or "cycleway:both" in tags else "")
    if not forward:
        left, right = right, left
    score = {"lane": 1, "track": 2, "shared_lane": 3}
    a, b = score.get(right, 0), score.get(left, 0)
    side = a if a in (1, 2) or not b else -b
    both = bool(a and b and a == b) or left == "opposite_track" and a == 2
    explicit = any(
        tags.get(k) in ("lane", "track", "shared_lane")
        for k in ("cycleway:left", "cycleway:right", "cycleway:both")
    )
    return side, int(both), int(one), int(explicit)


def orientation(selected):
    # Verify the first directed edge of each selected way, not bearings at a
    # hairpin or proximity to the other carriageway.
    import numpy as np

    with gzip.open(cache / "network.pkl.gz", "rb") as f:
        nodes, ways = pickle.load(f)
    road = json.loads((out / "route.json").read_text(encoding="utf8"))["points"]
    at = np.r_[0, np.linalg.norm(np.diff(road, axis=0), axis=1).cumsum()]
    turns = []
    for station, wid, *_ in selected:
        if not wid:
            turns.append(True)
            continue
        i = int(np.argmin(np.abs(at - station)))
        assert abs(at[i] - station) < 0.01
        a, b = road[i : i + 2]
        ids = ways[wid][0]
        seq = [list(nodes[n]) for n in ids]
        f = next((p == a for p, q in zip(seq, seq[1:]) if (p == a and q == b) or (p == b and q == a)), None)
        if f is None:
            raise ValueError(f"First edge of {wid} is missing")
        turns.append(f)
    return turns


def build():
    with gzip.open(cache / "selected.pkl.gz", "rb") as f:
        selected = pickle.load(f)
    ways = []
    catalogue = []
    for (position, wid, tags, relations), forward in zip(selected, orientation(selected)):
        profile, reference = classify(wid, tags)
        at = round(position, 3)
        side, both, oneway, explicit = road_side(tags, forward)
        lanes = reference[-1]
        width = reference[3]
        no_foot = int(tags.get("foot") == "no")
        cycle = tags.get("bicycle", "")
        catalogue.append(
            [at, *reference, relations, [side, both, oneway, explicit, no_foot, cycle, int(forward)]]
        )
        # Separate only on plausible motor corridors. Do not turn a signed
        # 3 m rural cycle path or a tagged crossing into a multi-lane road.
        motor = (
            reference[2] in major
            or reference[2] in {"residential", "unclassified", "service"}
            and (lanes >= 2 or width and width >= 5)
        )
        lane = (
            side
            if motor
            and abs(side) in (1, 2)
            and (width is None or width >= 4.8)
            and profile[0] not in (3, 4, 6)
            and profile[2] != 2
            else 0
        )
        if lane:
            floor = 2.1 if abs(side) == 2 else 1.56
            if not width:
                carriage = 3.15 * min(4, lanes or (1 if oneway else 2))
                profile[1] = max(profile[1], round(10 * min(14.5, carriage + floor * (1 + both))))
            profile[6] = 1
        detail = [lane, both if lane else 0, oneway if motor else 0, min(lanes, 6) if motor else 0, no_foot]
        if any(detail):
            profile.extend(detail)
        if not ways or ways[-1][1:] != profile:
            ways.append([at, *profile])
    write("ways.json", ways)
    write("roads.json", catalogue)
    print(len(ways), "rendering spans", Counter(a[3] for a in ways), len(catalogue) - 1, "mapped ways")
    for a, b in zip(ways, ways[1:]):
        if a[3] == 2 or (a[3] == 1 and b[0] - a[0] > 460):
            print(a, round(b[0] - a[0]))


if __name__ == "__main__":
    build()
