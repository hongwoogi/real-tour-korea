"""Radio coverage along the rendered path. Run node tools/trace.mjs first.

SGIS 통계청 행정동 경계, 가공 vuski/admdongkor (2026-10-01).
The boundaries identify municipalities. Markets are editorial groupings,
not measurements of FM transmitter strength. No polygons ship to the browser.
"""
import hashlib
import json
from pathlib import Path

import numpy as np
from pyproj import Transformer
import requests
import shapely

SOURCE = 'https://raw.githubusercontent.com/vuski/admdongkor/master/ver20261001/HangJeongDong_ver20261001.geojson'
CHECKSUM = '843ece3a0b3429742cd4a1b699cc13987a88b5e5401f382e7fdaaa194ea5e605'
CACHE = Path('.cache/administrative-20261001.geojson')
# Keep one service area through short river crossings and all the districts of a city.
METRO = {'28': ('인천', 'incheon'), '11': ('서울', 'seoul'),
         '27': ('대구', 'daegu'), '26': ('부산', 'busan')}
MARKETS = {
    'gyeonggi': '김포 하남 남양주 양평 여주',
    'wonju': '원주',
    'chungju': '충주 괴산',
    'andong': '문경 상주 의성',
    'daegu': '구미 칠곡 고령',
    'changwon': '창녕 합천 의령 함안 창원 밀양 양산',
}


def area(props):
    if props['sido'] in METRO:
        return METRO[props['sido']]
    town = props['sggnm'].split()[0].split('시')[0].removesuffix('군')
    for market, towns in MARKETS.items():
        if town in towns.split():
            return town, market
    raise ValueError(props['adm_nm'])


def main():
    if not CACHE.exists():
        response = requests.get(SOURCE, timeout=100)
        response.raise_for_status()
        CACHE.write_bytes(response.content)
    geo = CACHE.read_text(encoding='utf-8')
    if hashlib.sha256(geo.encode()).hexdigest() != CHECKSUM:
        raise ValueError('Administrative boundaries changed. Review before rebuilding.')
    properties = [x['properties'] for x in json.loads(geo)['features']]
    tree = shapely.STRtree(shapely.from_geojson(geo).geoms)
    x0, y0 = json.loads(Path('public/audit.json').read_text('utf-8'))['projectionOrigin']
    track = np.fromfile('.cache/rendered.f64', dtype='<f8').reshape(-1, 7)
    lon, lat = Transformer.from_crs(5179, 4326, always_xy=True).transform(
        x0 + track[:, 1], y0 - track[:, 2])
    samples, districts = tree.query(shapely.points(lon, lat), predicate='intersects')
    lookup = np.full(len(track), -1, dtype=int)
    lookup[samples] = districts
    if (lookup == -1).any():
        raise ValueError('Some points have no district')
    areas = []
    last = None
    for m, district in zip(track[:, 0], lookup):
        current = area(properties[district])
        if current != last:
            areas.append({'at': round(m), 'city': current[0], 'market': current[1]})
            last = current
    output = '[\n  ' + ',\n  '.join(json.dumps(r, ensure_ascii=False) for r in areas) + '\n]\n'
    Path('src/radio-areas.json').write_text(output, encoding='utf-8', newline='\n')
    print(f'{len(track):,} samples, {len(areas)} sections, {len(output.encode())} bytes')


if __name__ == '__main__':
    main()
