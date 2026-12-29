import type { Context } from './route'
const menu = document.querySelector<HTMLSelectElement>('#square')!
const link = (id: string) => document.querySelector<HTMLAnchorElement>('#' + id)!
function selected() {
  link('bin').href = './land/' + menu.value + '.bin'
  link('chm').href = './land/' + menu.value + '.chm'
  link('webp').href = './land/' + menu.value + '.webp'
}
menu.onchange = selected
async function render() {
  const r = await fetch('./context.json')
  if (!r.ok) throw Error('No context')
  const { tiles, counts: c, terrainSurvey: d } = (await r.json()) as Context
  for (const [x, z] of tiles) menu.append(new Option('타일 ' + x + ' / ' + z, x + '_' + z))
  selected()
  const count = (k: string) => c[k].toLocaleString('ko-KR')
  if (c.rejectedDEM)
    document.querySelector('#spikes')!.textContent =
      '32 m 지형 격자에서 Mapzen과 Copernicus의 차이와 주변 아홉 점의 높이 범위를 비교했습니다. 중복 경계를 제외한 ' +
      (tiles.length * 128 ** 2).toLocaleString('ko-KR') +
      '개 중 ' +
      count('rejectedDEM') +
      '개에서는 Mapzen 비중을 거의 0으로 낮췄고 ' +
      count('softenedDEM') +
      '개에서는 일부 낮췄습니다. 가파른 산지는 주변 높이 차이에 따라 허용 범위를 늘렸습니다. 별도 수위와 서울시 표고, 강변 보정은 이 수에 포함하지 않습니다.'
  if (c.wireRuns)
    document.querySelector('#transmission')!.textContent =
      '경로 535 m 안의 OSM 송전탑 ' +
      count('routeTowers') +
      '개 중 ' +
      count('linkedTowers') +
      '개가 송전선과 연결됩니다. 경계 밖으로 이어지는 지점에서는 철탑 ' +
      count('extraTowers') +
      '개를 더 참조했습니다. 송전선 ' +
      count('wireRuns') +
      '개를 지지점 사이의 ' +
      count('wireSections') +
      '개 구간으로 나눴습니다.' +
      (c.wireTagged
        ? ' 전선 수가 기록된 선은 ' +
          count('wireTagged') +
          '개, 전압이 있는 선은 ' +
          count('wireVoltage') +
          '개입니다. 거리 검증 지도에서 갈색 마름모는 철탑, 청록색은 발전소 또는 문형 지지대, 속이 빈 마름모 ' +
          count('wireUnknown') +
          '개는 지지대 종류를 알 수 없는 절점입니다.'
        : '') +
      ' 지지대 외형과 높이, 전선의 처짐은 추정했습니다. 먼 곳에서는 가닥 수를 줄여 그립니다.'
  if (c.tagoNear)
    document.querySelector('#tago')!.textContent =
      '전국 ' +
      count('tagoRows') +
      '건 중 노선 220 m 안에 ' +
      count('tagoNear') +
      '건, 25 m 안에 ' +
      count('tagoClose') +
      '건이 있습니다. ' +
      count('tagoOSM') +
      '건은 12 m 이내에 OSM 정류장이 있습니다. 가까운 중복 후보를 묶은 ' +
      count('tagoDistinct') +
      '곳 중 도로나 건물과 겹치지 않는 곳에 표지를 그립니다. 표지 모양과 방향은 연출이며 원래 위치와 관리 기관별 번호는 검증 지도에서 확인할 수 있습니다.'
  if (d) {
    const n = (v: number) => v.toLocaleString('ko-KR')
    const q = d.validation
    document.querySelector('#surveyTerrain')!.textContent =
      '전체 등고선 ' +
      n(d.contours) +
      '개와 표고점 ' +
      n(d.points) +
      '개 중 길 양쪽 약 1.7 km 안의 등고선 ' +
      n(d.localContours) +
      '개와 표고점 ' +
      n(d.usable) +
      '개를 사용했습니다. 480 m 이내에는 8 m 간격으로 지면을 세밀하게 보정했습니다. 높이 격자만으로 구분하기 어려운 제방 부근에서는 경로 10 m 안의 표고점 ' +
      n(d.nearby) +
      '개도 주행 높이 계산에 썼습니다. 검증 지도에는 사용 여부를 포함해 표고점 ' +
      n(d.inMap) +
      '개가 표시됩니다.'
    document.querySelector('#surveyChecks')!.textContent =
      '높이를 맞추기 전, 길에서 900 m 안쪽의 표고점 ' +
      n(q.count) +
      '개를 따로 빼 두고 검증했습니다. 같은 위치의 높이와 비교한 평균 절대오차가 기존 ' +
      q.old[0].toFixed(2) +
      ' m에서 ' +
      q.updated[0].toFixed(2) +
      ' m로 줄었습니다. 이 중 길 10 m 안쪽 ' +
      q.road.count +
      '곳과 주행선의 평균 차이는 ' +
      q.road.old[0].toFixed(2) +
      ' m에서 ' +
      q.road.updated[0].toFixed(2) +
      ' m로 줄었습니다. 검증 후 최종 모델은 가용점을 모두 포함해 다시 만들었습니다.'
  }
  document.querySelector('#counts')!.textContent =
    '내장 지도 건물 ' +
    count('buildings') +
    '개 중 건축물대장과 연결된 ' +
    (c.registryHeight + c.registryLevels).toLocaleString('ko-KR') +
    '개는 대장 높이 ' +
    count('registryHeight') +
    '개와 지상층수 환산 ' +
    count('registryLevels') +
    '개로 나뉩니다. 지도 높이 기록을 쓴 건물은 ' +
    count('tagHeight') +
    '개, 지도 층수를 환산한 건물은 ' +
    count('storeys') +
    '개입니다. 서울 GIS 자료에서는 높이 ' +
    count('seoulHeight') +
    '개와 층수 환산 ' +
    count('seoulLevels') +
    '개를 반영했습니다. 시설 운영사 안내를 따른 건물은 ' +
    count('facilityHeight') +
    '개입니다. 나머지는 3D-GloBFP를 반영한 추정 ' +
    count('globalModel') +
    '개, 주변 격자 등으로 추정한 ' +
    count('localPrior') +
    '개, 높이 정보가 없어 연출한 ' +
    count('noHeight') +
    '개입니다.'
  if (c.busanQualifiedChecks)
    document.querySelector('#busanMatches')!.textContent =
      '기존 대장과 비교 가능한 후보 ' +
      count('busanQualifiedChecks') +
      '건 중 ' +
      count('busanQualifiedEqual') +
      '건이 같은 표제부와 연결됐습니다. 이 비교는 주소 자료 간 일치도를 보여 줍니다. 새로 연결한 ' +
      count('matchBusan') +
      '개 건물 가운데 ' +
      count('busanHeight') +
      '개는 기록된 높이를, ' +
      count('busanLevels') +
      '개는 지상층수 환산값을 씁니다.'
  document.querySelector('#gisHeights')!.textContent =
    '서울 GIS 후보 ' +
    count('seoulCandidates') +
    '건에서 일대일로 연결된 ' +
    count('seoulPairs') +
    '건을 찾았습니다. 이 중 주소로 연결한 건축물대장 높이가 있는 ' +
    count('seoulHeightChecks') +
    '동을 따로 비교했습니다. 높이 차이의 평균 절댓값은 ' +
    c.seoulHeightMAE.toFixed(2) +
    ' m, 차이가 1 m 이내인 건물은 ' +
    count('seoulHeightWithin') +
    '동입니다. 원자료를 공유할 수 있어 이 비교는 자료 간 일치도만 보여 줍니다.'
  document.querySelector('#seoul')!.textContent =
    '2026년 10월 자료에서 주행로와 170 m 이내인 나들목 ' +
    count('seoul') +
    '곳을 검증 지도에 표시했습니다. 이 중 ' +
    count('entranceTunnels') +
    '곳은 서울시 좌표에서 21 m 이내인 OSM 지하통로의 입구와 연결로의 끝점이 일치해 입구를 모델링했습니다. 표지, 입구의 단면과 마감은 추정했습니다. 통로 안쪽은 본선에서 보이는 범위만 그립니다.'
  document.querySelector('#junctions')!.textContent =
    '주행로와 OSM 노드를 공유하는 분기점 ' +
    count('junctions') +
    '곳에서 진입로 ' +
    count('roadArms') +
    '개를 최대 44 m씩 추출했습니다. 이 중 ' +
    count('taggedArms') +
    '개는 원본에 도로 폭이 기재돼 있습니다. 나머지는 차로 수와 도로 종류를 바탕으로 추정했습니다. 횡단 표시가 기록된 노드 ' +
    count('markedCrossings') +
    '곳을 별도로 확인했습니다. 표지와 노면의 색상, 차선 수와 형태, 시설물의 모양은 연출이 포함됩니다.'
  document.querySelector('#crosswalks')!.textContent =
    '서울시 전체 ' +
    count('cityCrossings') +
    '건에서 주행로 220 m 이내 ' +
    count('nearCrossings') +
    '건을 골라 원래 좌표계(EPSG:5186)를 변환했습니다. 주행로 10 m 이내 ' +
    count('adjacentCrossings') +
    '건 중 잠수교 남단 ' +
    count('confirmedCrossings') +
    '건은 도로망과 신호 정보 또는 양쪽 보행로가 일치합니다. 나머지 진입로는 높이를 확인할 수 없어 검증 지도에만 표시합니다. 전국에서 OSM에 횡단으로 표시된 도로 ' +
    count('crossingWays') +
    '개를 ' +
    count('crossingGroups') +
    '구간으로 묶었습니다. 이 중 ' +
    count('signalGroups') +
    '구간에 신호가 기록돼 있습니다. 횡단 노드 ' +
    count('crossingOverlap') +
    '개는 중복 표시를 피했습니다. 줄무늬의 크기와 범위, 신호등의 위치와 점등은 추정 연출이며 실시간 정보는 제공하지 않습니다.'
  document.querySelector('#traffic')!.textContent =
    '주변 차도와 교량 중 OSM 선형 전체가 일치하는 도로 ' +
    count('streetWays') +
    '개에 원본 도로 속성을 연결했습니다. 이름이 있는 도로 ' +
    count('streetNames') +
    '개, 차로 수가 있는 도로 ' +
    count('streetLanes') +
    '개, 폭이 있는 도로 ' +
    count('streetWidths') +
    '개, 일방통행 ' +
    count('streetOneWay') +
    '개입니다. 노면 표시, 분리대, 옹벽과 경사로는 추정해 그립니다. 주행 경로와 진입로를 제외한 도로 ' +
    count('driveWays') +
    '개를 ' +
    count('driveRoutes') +
    '개 경로로 묶어 차량을 연출합니다. 실제 교통량과 차량 위치는 수집하지 않습니다.'
  document.querySelector('#paths')!.textContent =
    'OSM에서 주변 보행로와 자전거길, 농로 등 ' +
    count('trailWays') +
    '개 선을 가져와 본선과 공유하는 변을 제외하고 ' +
    count('trailPieces') +
    '개 구간으로 나눴습니다. 이 중 폭이 기록된 구간은 ' +
    count('trailWidth') +
    '개, 바닥 재질이 기록된 구간은 ' +
    count('trailFinish') +
    '개입니다. 별도 실내 통로와 지하 통로는 제외했습니다. 지도상의 계단은 경사를 따라가는 경로로 단순화했습니다. 일부 교량 접속부에서는 본선과 겹치지 않도록 차도 가장자리와 경사를 조정했습니다.'
  document.querySelector('#outdoor')!.textContent =
    '주행로에서 340 m 안쪽에 있는 OSM 구역 ' +
    count('plots') +
    '개의 윤곽을 사용했습니다. 주차장 ' +
    c.plotTypes.parking +
    '곳, 체육시설 ' +
    c.plotTypes.pitch +
    '곳, 농경지 ' +
    c.plotTypes.farmland +
    '곳, 광장 ' +
    c.plotTypes.plaza +
    '곳을 포함합니다. 큰 강과 떨어져 있는 작은 수면 ' +
    count('ponds') +
    '곳은 지도상의 다각형과 주변 표고를 써서 현지 수위를 추정합니다. 바닥 재질이 기재된 구역은 ' +
    count('taggedSurfaces') +
    '개입니다. 건물 외벽 바로 아래의 포장과 배수로는 용도에 따라 추정했습니다. 체육시설은 개별 코트 윤곽을 우선했습니다. 외곽선만 있으면 종목과 면적에 맞춰 내부 코트 수와 방향을 추정합니다. 코트 선과 네트, 그 밖의 재질과 색상, 주차 차량도 추정해 표현합니다. 검증 지도에서 구역을 누르면 원본 번호와 면적을 확인할 수 있습니다.'
  document.querySelector('#citySites')!.textContent =
    '서울 한강 구간 220 m 안에서 거치대 ' +
    count('citySlots') +
    '대분을 갖춘 대여소 ' +
    count('cityRentals') +
    '곳과 개방 화장실 ' +
    count('cityRestrooms') +
    '곳을 확인했습니다. 화장실은 같은 좌표 ' +
    count('cityRepeated') +
    '건을 중복에서 제외하고, 기존 지도와 24 m 안에서 짝지을 수 있는 ' +
    count('cityMatched') +
    '곳에는 두 자료를 함께 표시했습니다. 총 ' +
    count('cityAdded') +
    '곳을 새로 추가했습니다. 3D에서는 주변에 공간이 있는 대여소와 한강공원 화장실을 선별해 배치합니다. 시설의 형태와 방향은 추정치입니다. 거치대 수는 실시간 자전거 수가 아닙니다.'
  document.querySelector('#facilities')!.textContent =
    '지도에 위치가 기록된 점 시설은 ' +
    count('features') +
    '개로, 행정안전부 주변시설 자료에서 OSM과 중복을 걸러 추가한 ' +
    count('moisFeatures') +
    '개를 포함합니다. 이정표 ' +
    count('guidepost') +
    '개와 야외 탁자 ' +
    count('picnic_table') +
    '개, 수도꼭지 ' +
    count('water_tap') +
    '개도 담았습니다. 주행 시에는 거리와 시야를 고려해 일부만 표시합니다.'
  document.querySelector('#bridges')!.textContent =
    '여러 타일에 걸친 교량을 OSM 선 번호로 중복 제거한 결과 ' +
    count('bridgeWays') +
    '개 선분을 사용했습니다. 이 중 철도·도시철도는 ' +
    count('railBridges') +
    '개, 주행로와 겹치는 선분은 ' +
    count('sharedBridges') +
    '개입니다. 한 다리가 여러 선분으로 구성될 수 있습니다. 간격이 24 m를 넘지 않도록 상판 고도 ' +
    count('deckSamples') +
    '개를 추정하고 주변 도로와의 접속점 ' +
    count('bridgeJoins') +
    '개를 연결했습니다.'
  document.querySelector('#parts')!.textContent =
    'OSM에서 건물 하나를 나눠 그린 부분 도형 ' +
    count('partSources') +
    '개를 일반 건물 ' +
    count('partBuildings') +
    '개에 연결해 ' +
    count('partSections') +
    '개 단면으로 쌓았습니다. 부분별 높이가 기록된 도형은 ' +
    count('partHeights') +
    '개이고 나머지는 층수로 환산했습니다. 부분 도형이 본래 건물 면적의 78% 이상을 덮고 높이별 단면이 이어질 때만 사용했습니다. 건축물대장이나 건물 자체의 지도 높이가 있으면 전체 높이에 맞춰 단면 사이 간격을 조절했습니다.'
  document.querySelector('#materials')!.textContent =
    '건축물대장 표제부와 연결한 ' +
    count('titleUse') +
    '동에서 주용도와 구조를 확인했습니다. 이 중 ' +
    count('titleIssued') +
    '동에는 사용승인 연도가 있습니다. 구분 가능한 지붕 재료 ' +
    count('titleRoof') +
    '건 중 ' +
    count('titleRoofNote') +
    '건은 기타 지붕 설명을 재료별로 분류한 값입니다. 구조는 하중을 지지하는 방식으로, 외장재나 창문 배치를 특정하지 않습니다. 재료에 따른 반사와 색상, 지붕 경사와 세부 외관은 추정입니다.'
  document.querySelector('#inventory')!.textContent =
    '조서 ' +
    count('inventoryRecords') +
    '건을 지도상의 교량 선분 ' +
    count('inventoryWays') +
    '개와 연결했습니다. 이 중 폭을 반영한 선분은 ' +
    count('inventoryWidths') +
    '개, 최대 교고를 고도 계산에 쓴 선분은 ' +
    count('inventoryProfiles') +
    '개입니다.'
  document.querySelector('#survey')!.textContent =
    '서울시 가로수 위치 자료에서 노선 양옆 220 m 내 빈자리와 중복을 제외한 ' +
    count('streetTrees') +
    '그루를 담았습니다. 그중 ' +
    count('streetTreeClose') +
    '그루가 25 m 이내입니다. 원본에는 높이가 없어 ' +
    count('streetTreeCanopy') +
    '그루는 주변 수관 지도로 추정했고 나머지는 수종별 또는 전체 중앙값을 사용했습니다. 실제 나무 위치와 수종은 검증 지도에서 확인할 수 있습니다. 3D 주행에서는 수형이 유사한 모델을 사용하고 도로·건물과 겹치는 나무를 생략합니다.'
  if (c.waterCells) {
    const square = (cells: number) => ((cells * 64) / 1e6).toFixed(3)
    document.querySelector('#waterData')!.textContent =
      '기존 수면·해안선 사이의 빈 곳을 보완했습니다. ESA WorldCover에서 물로 분류된 지점의 녹색광과 근적외선 반사값을 대조해 ' +
      square(c.waterCells) +
      ' ㎢를 추가했습니다. 두 자료는 모두 Sentinel-2를 사용하므로 독립적인 관측값이 아닙니다. OSM 하천을 따라 양쪽에 수면이 확인되는 짧은 구간 ' +
      count('waterJoins') +
      '곳은 양쪽의 폭에서 보수적으로 추정해 ' +
      square(c.waterJoinCells) +
      ' ㎢를 이었습니다. 보완 면적은 경로 주변 ' +
      tiles.length +
      '개 타일 전체에서 겹치는 경계를 뺀 8 m 격자 수로 산출했습니다. 검증 지도에서 물을 누르면 출처와 추정 수위가 표시됩니다. 실제 유량과 계절에 따른 강폭은 반영하지 않았습니다.'
  }
  document.querySelector('#lamps')!.textContent =
    '도로사업소와 서울시설공단이 관리하는 가로등 중 중심선에서 220 m 이내인 ' +
    count('streetLights') +
    '개를 담았습니다. 그중 ' +
    count('streetLightNear') +
    '개가 25 m 이내입니다. 검증 지도에는 원래 좌표와 관리번호를 표시합니다. 3D에서는 기둥을 세울 수 있는 도로·교량 가장자리에 최대 4.25 m까지 옮겼고 다른 차로와 겹치는 위치는 제외했습니다. 등주 높이와 디자인, 해 질 녘의 점등은 연출입니다.'
  if (c.crowns)
    document.querySelector('#trees')!.textContent =
      '길에서 80 m 이내의 나무 꼭대기 후보 ' +
      count('crowns') +
      '개를 수관 높이 모델에서 추출했습니다. 멀리 보이는 숲은 16 m 격자별 높이와 피복률을 사용합니다. 위성 영상에서 추정한 값이므로 나무 수나 기둥의 정확한 위치를 뜻하지 않습니다. 나무 종류와 조경, 일부 가로수는 연출했습니다.'
}
render().catch((err) => {
  console.error('자료 목록을 표시하지 못했습니다.', err)
  if (!menu.length) menu.replaceWith(document.createTextNode('타일 목록을 읽을 수 없습니다.'))
})
