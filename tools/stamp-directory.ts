import { readFileSync } from 'node:fs'
import { centerPhoto } from '../src/center-photos'
import { vistas } from '../src/center-vistas'
import { stampArt } from '../src/passport'
import type { IndexHtmlTransformHook } from 'vite'

// Pre-render the directory from the same file we offer to riders. It must
// work without WebGL, a JS bundle, or access to a third-party map service.
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const fields = (line: string) =>
  line
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((value) => escape(value.replace(/^"(.*)"$/, '$1').replaceAll('""', '"')))

export const stampDirectory: IndexHtmlTransformHook = (html, ctx) => {
  if (!ctx.filename.endsWith('stamps.html')) return html
  const rows = readFileSync('public/stamps.csv', 'utf8').trim().split(/\r?\n/).slice(1).map(fields)
  if (rows.length !== 26 || rows.some((r, i) => r.length !== 17 || Number(r[0]) !== i + 1))
    throw new Error('Check the Incheon–Busan passport CSV before building the directory.')
  const vistasList = Object.entries(vistas)
  const stops = vistasList.map(([number, view]) => {
    const id = number.padStart(2, '0')
    const title = number === '14' ? '이화령휴게소' : view![0]
    return `<a href="./?center=${number}&amp;angle=landmark" class="sceneImage" aria-label="${title} 3D로 보기">
      <img src="./centers/landmark-${id}.jpg" width="680" height="422" alt="" loading="lazy" decoding="async">
      <span><small>${id}</small> ${title}</span>
    </a>`
  })
  const landmarkGallery = `<div class="vistas">
    <h2>주요 거점 ${stops.length}곳</h2>
    <p>게임에서 촬영한 장면입니다. 그림을 누르면 그 자리에서 3D로 둘러볼 수 있습니다.</p>
    <div class="neighbourhoods">${stops.join('\n')}</div>
  </div>`
  const cards = rows.map((row) => {
    const [number, name, course, kind, address, km, at] = row
    const id = number.padStart(2, '0')
    const north = number === '4'
    const photo = centerPhoto(Number(number))
    if (photo.name !== name) throw new Error('사진과 인증센터 명칭 불일치 ' + name)
    const region = course.split(' ')[0]
    const stage = north ? '북단 320 m' : Number(km).toFixed(1) + ' km'
    const visit = north ? 'directory&amp;ttukseom' : 'm=' + Number(at).toFixed(2)
    const note =
      number === '4'
        ? '북단 · 택 1'
        : number === '5'
          ? '남단 · 택 1'
          : name === '양평자전거쉼터'
            ? '구 양평군립미술관'
            : row[12]
              ? '진입로 분기점'
              : ''
    return `<article id="stop-${id}" data-center="${number}">
      <a class="sitePreview sceneImage" href="./?center=${number}" aria-label="${name} 인증센터 3D로 보기">
        <img src="./centers/site-${id}.jpg" width="680" height="422" alt="" loading="lazy" decoding="async">
        <span>${photo.feature}</span>
      </a>
      <a href="./?passport=${number}" class="impression" aria-label="${name} 게임 수첩 열기">${stampArt(Number(number), false)}</a>
      <div><div class="meta"><span>${region} · ${kind}</span><span>${stage}</span></div>
      <h3><a href="./?passport=${number}"><i>${id}</i> ${name}</a></h3>
      <p>${address}</p>
      <div class="options"><a href="./accuracy.html?${visit}" aria-label="${name} 표지 위치 비교">위치 비교</a>${note ? '<strong>' + note + '</strong>' : ''}</div>
      <div class="siteModels">
        <a href="./?center=${number}" aria-label="${name} 3D로 보기" title="${photo.feature}">3D로 보기</a>
        ${photo.field !== photo.url ? `<a href="${photo.field}" aria-label="${name} 현장 사진 · ${photo.publisher} (새 창)" target="_blank" rel="noopener noreferrer">${photo.publisher} 사진</a>` : ''}
        <a href="${photo.url}" aria-label="${name} 현장 사진 · 자전거행복나눔 (새 창)" target="_blank" rel="noopener noreferrer">${photo.field !== photo.url ? '지도 사진' : '현장 사진'}</a>
      </div></div>
    </article>`
  })
  return html
    .replace('<!--landmarks-->', landmarkGallery)
    .replace('<!--first-page-->', cards.slice(0, 12).join('\n'))
    .replace('<!--second-page-->', cards.slice(12).join('\n'))
}
