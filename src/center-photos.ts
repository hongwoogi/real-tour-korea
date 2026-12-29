import photos from './center-photos.json' with { type: 'json' }

// MOIS 자전거 행복나눔, map/getStampList.do, roadSn 1…5, stampType 1.
// stampImg identifies a *field photograph*. It is not the passport die ID.
// Adjacent routes share some pins. Only one record per catalogue stamp here.
// Keep the pictures on the publisher's server. The scene only uses geometry.

const localReports: Record<number, readonly [string, string]> = {
  9: ['여주시', 'https://blog.naver.com/yeojuhangul/223802444948'],
  24: ['함안군', 'https://blog.naver.com/arahaman/223330254061'],
  25: ['양산시', 'https://blog.naver.com/eyangsancity/223152812886'],
}
export function centerPhoto(stamp: number) {
  const [name, file, cabinet, feature] = photos[stamp - 1]
  const url = 'https://www.bike.go.kr/resource/bike/img/content/sub07/auth_center/' + file + '.jpg'
  // When the municipality shows a replacement, retain the earlier
  // photo link in the printed directory's online counterpart.
  const [publisher, field] = localReports[stamp] ?? ['자전거행복나눔', url]
  return { name, cabinet, feature, url, field, publisher }
}
