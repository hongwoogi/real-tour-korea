import areas from './radio-areas.json' with { type: 'json' }

// Distances are metres on the rendered track, before the optional 633 km guide scale.
export const radioAreas = areas
export type Area = (typeof areas)[number]
export function areaIndex(m: number) {
  let lo = 0,
    hi = areas.length
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1
    if (areas[mid].at <= m) lo = mid
    else hi = mid
  }
  return lo
}

export const stations = {
  kbs: {
    label: 'KBS',
    channels: {
      '21': '1라디오',
      '22': '2라디오',
      '23': '3라디오',
      '24': '클래식FM',
      '25': '쿨FM',
      '26': '한민족방송',
    },
  },
  mbc: { label: 'MBC', channels: { sfm: '표준FM', mfm: 'FM4U', chm: '올댓뮤직' } },
  sbs: { label: 'SBS', channels: { power: '파워FM', love: '러브FM' } },
  ebs: { label: 'EBS', channels: { fm: 'FM', bandi: '반디 외국어' } },
  obs: { label: 'OBS', channels: { fm: '라디오' } },
  ifm: { label: '경인방송', channels: { fm: 'iFM' } },
  tbs: { label: 'TBS', channels: { fm: 'FM', efm: 'eFM' } },
  local: { label: '지역 추천', channels: { auto: '지역 추천' } },
} as const
export type Station = keyof typeof stations
export const stationIds = Object.keys(stations) as Station[]
export const channels = (id: Station) => Object.entries<string>(stations[id].channels)
export const recommended: Record<string, Station> = {
  incheon: 'ifm',
  gyeonggi: 'obs',
  seoul: 'tbs',
  wonju: 'kbs',
  chungju: 'mbc',
  andong: 'kbs',
  daegu: 'mbc',
  changwon: 'kbs',
  busan: 'kbs',
}

export type Source = { type: 'hls'; url: string } | { type: 'kbs' | 'sbs' | 'mbc'; code: string }
export interface Broadcast {
  name: string
  site: string
  source: Source
  detail: string
  backup?: Broadcast
  localLink?: { name: string; site: string; note: string }
}

export function sourceId({ source }: Broadcast) {
  return source.type === 'hls' ? source.url : source.type + source.code
}

const direct = (name: string, detail: string, site: string, url: string): Broadcast => ({
  name,
  detail,
  site,
  source: { type: 'hls', url },
})

// Only use the broadcaster's public, HTTPS web player endpoints. A login-only
// or insecure local player stays an explicit link, with the parent service named.
function external(main: Broadcast, name: string, site: string, note = '공식 사이트에서 청취') {
  return { ...main, localLink: { name, site, note } }
}

const kbsMarkets: Record<string, [string, string, string, string?, string?]> = {
  // Local service area, station code, 1Radio, 2Radio, music FM. Frequencies
  // describe the main transmitter of that station, not simulated reception.
  wonju: ['원주', '82', '97.1', '', '89.5'],
  chungju: ['충주', '71', '92.1', '', '100.3'],
  cheongju: ['청주', '70', '89.3', '90.9', '102.1'],
  andong: ['안동', '31', '90.5'],
  daegu: ['대구', '30', '101.3', '102.3', '89.7'],
  changwon: ['창원', '20', '91.7', '106.1', '93.9'],
  busan: ['부산', '10', '103.7', '97.1', '92.7'],
}
function kbs(code: string, market: string): Broadcast {
  const title = stations.kbs.channels[code as keyof typeof stations.kbs.channels]
  const link = (ch: string) =>
    'https://onair.kbs.co.kr/?ch_code=' + ch + '&ch_type=radioList&sname=onair&stype=live'
  const freq: Record<string, string> = { 21: '97.3', 22: '106.1', 23: '104.9', 24: '93.1', 25: '89.1' }
  const main: Broadcast = {
    name: 'KBS ' + title,
    site: link(code),
    source: { type: 'kbs', code },
    detail: freq[code] ? '서울 · FM ' + freq[code] : 'AM 972',
  }
  if (market === 'chungju' && code === '22') market = 'cheongju'
  if (market === 'andong' && (code === '22' || code === '24')) market = 'daegu'
  const local = kbsMarkets[market]
  if (!local) return main
  const dial = code === '21' ? local[2] : code === '22' ? local[3] : code === '24' ? local[4] : null
  if (!dial) return main
  const channel = local[1] + '_' + code
  return {
    name: 'KBS ' + local[0] + ' ' + (code === '24' ? '음악FM' : title),
    detail: 'FM ' + dial,
    site: link(channel),
    source: { type: 'kbs', code: channel },
    backup: main,
  }
}

function mbc(code: string, market: string): Broadcast {
  const fm = code === 'mfm'
  const title = stations.mbc.channels[code as keyof typeof stations.mbc.channels]
  const main: Broadcast = {
    name: 'MBC ' + title,
    site: 'https://miniwebapp.imbc.com/',
    source: { type: 'mbc', code },
    detail: code === 'chm' ? '인터넷 전용' : '서울 · FM ' + (fm ? '91.9' : '95.9'),
  }
  if (code === 'chm') return main
  const regional = (name: string, dial: string, site: string, url: string): Broadcast => ({
    ...direct(name + ' ' + title, dial, site, url + '/playlist.m3u8'),
    backup: main,
  })
  const onAir = '/06_oar/oar0' + (fm ? 3 : 2) + '.asp'
  switch (market) {
    case 'wonju':
      return external(main, '원주MBC', 'https://www.wjmbc.co.kr/')
    case 'chungju':
      return regional(
        'MBC충북',
        fm ? '충주 · FM 88.7' : '충주 · FM 96.1',
        'https://mbccb.co.kr/rb/custom/onair2.php?md=' + (fm ? 'fm2#fm2' : 'fm1#fm1'),
        'https://mbccbp.coreit.co.kr/radio_' + (fm ? 'fm' : 'stfm') + '/myStream.sdp',
      )
    case 'andong':
      return regional(
        '안동MBC',
        '경북 북부',
        'https://andongmbc.co.kr/',
        'https://live.andongmbc.co.kr/live/' + (fm ? 'fmlive' : 'amlive'),
      )
    case 'daegu':
      return regional(
        '대구MBC',
        '대구·경북',
        'https://dgmbc.com/OnAir/' + (fm ? 'FM4U' : 'FM'),
        'https://5ee1ec6f32118.streamlock.net/' + (fm ? 'fmradio/fm' : 'amradio/am'),
      )
    case 'changwon':
      return external(main, 'MBC경남', 'https://mbcgn.kr' + onAir, '공식 사이트 로그인 필요')
    case 'busan':
      return external(main, '부산MBC', 'https://busanmbc.co.kr' + onAir, '공식 사이트 로그인 필요')
    default:
      return main
  }
}

function sbs(code: string, market: string): Broadcast {
  const power = code === 'power'
  const title = power ? '파워FM' : '러브FM'
  const main: Broadcast = {
    name: 'SBS ' + title,
    detail: '서울 · FM ' + (power ? '107.7' : '103.5'),
    site: 'https://www.sbs.co.kr/live?div=pc_live&channel=' + code + 'fm',
    source: { type: 'sbs', code },
  }
  if (market === 'busan' || market === 'changwon') {
    const stream = power ? 'lb9ezl87d37uu0vy65bb_pfm' : 'b3y26uu6471k8tes9w7h_lfm'
    return {
      ...direct(
        'KNN ' + title,
        '부산·경남',
        'https://www.knn.co.kr/',
        'https://stream1.knn.co.kr/hls/' + stream + '/index.m3u8',
      ),
      backup: main,
    }
  }
  if (!power) return main
  if (market === 'chungju')
    return external(main, 'CJB 조이FM', 'https://www.cjb.co.kr/home/', '공식 사이트 로그인 필요')
  if (market === 'wonju')
    return external(main, 'G1 프레쉬FM', 'https://www.g1tv.co.kr/', '공식 사이트 로그인 필요')
  if (market === 'daegu' || market === 'andong')
    return external(main, 'TBC 드림FM', 'https://www.tbc.co.kr/onair/?mid=6_190')
  return main
}

export function tune(id: Station, channel: string, market: string): Broadcast {
  if (id === 'local') {
    const choice = recommended[market] ?? 'kbs'
    return tune(choice, channels(choice)[0][0], market)
  }
  switch (id) {
    case 'kbs':
      return kbs(channel, market)
    case 'mbc':
      return mbc(channel, market)
    case 'sbs':
      return sbs(channel, market)
    case 'ebs':
      return channel === 'bandi'
        ? direct(
            'EBS 반디 외국어',
            '인터넷 전용',
            'https://www.ebs.co.kr/onair?channelCodeString=iradio',
            'https://ebsonair.ebs.co.kr/cloud1/iradio/playlist.m3u8',
          )
        : direct(
            'EBS FM',
            '전국 공통',
            'https://www.ebs.co.kr/onair?channelCodeString=radio',
            'https://ebsonair.ebs.co.kr/fmradiofamilypc/familypc1m/playlist.m3u8',
          )
    case 'obs':
      return direct(
        'OBS 라디오',
        '경기 · FM 99.9',
        'https://www.obs.co.kr/radio/',
        'https://vod3.obs.co.kr:444/live/obsstream1/radio.stream/playlist.m3u8',
      )
    case 'ifm':
      return direct(
        '경인방송 iFM',
        '인천 · FM 90.7',
        'https://www.ifm.kr/onair/radio',
        'https://stream.ifm.kr/live/aod1/playlist.m3u8',
      )
    case 'tbs':
      return channel === 'efm'
        ? direct(
            'TBS eFM',
            '서울 · FM 101.3',
            'https://tbs.seoul.kr/eFm/index.do',
            'https://cdnefm.tbs.seoul.kr/tbs/_definst_/tbs_efm_web_360.smil/playlist.m3u8',
          )
        : direct(
            'TBS FM',
            '서울 · FM 95.1',
            'https://tbs.seoul.kr/fm/index.do',
            'https://cdnfm.tbs.seoul.kr/tbs/_definst_/tbs_fm_web_360.smil/playlist.m3u8',
          )
  }
}
