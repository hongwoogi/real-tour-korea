// Unmodified MOIS passport impressions, in Incheon–Busan order.
// https://www.bike.go.kr/content.do?key=2006176999884
// Filename, original pixel size, visible rectangle. Frame only the white
// margins in the viewer. Never substitute a common border or a serial number
// for lettering in the die. 24 reads SANGJUSANGPUNG BRIDGE, 25 SANGJUBO;
// the two captions in the MOIS gallery are reversed.
const artwork = [
  [1, 108, 108, 2, 16, 104, 77],
  [2, 108, 108, 5, 20, 98, 69],
  [3, 108, 108, 5, 16, 98, 76],
  [4, 108, 108, 7, 25, 95, 63],
  [5, 108, 108, 22, 21, 65, 66],
  [7, 106, 106, 11, 20, 83, 65],
  [8, 106, 106, 3, 3, 100, 100],
  [9, 106, 106, 10, 18, 86, 70],
  [10, 106, 106, 17, 8, 71, 88],
  [11, 106, 106, 21, 22, 64, 63],
  [12, 106, 106, 10, 12, 86, 81],
  [13, 106, 106, 7, 8, 92, 93],
  [19, 106, 106, 10, 0, 84, 106],
  [20, 105, 105, 3, 6, 99, 94],
  [21, 117, 105, 0, 13, 117, 81],
  [24, 143, 106, 0, 5, 143, 97],
  [25, 106, 106, 5, 4, 96, 98],
  [26, 106, 106, 2, 12, 101, 82],
  [27, 106, 106, 2, 10, 102, 86],
  [28, 106, 106, 0, 10, 106, 89],
  [29, 106, 106, 4, 9, 97, 91],
  [30, 117, 106, 0, 0, 117, 105],
  [31, 106, 106, 10, 8, 86, 88],
  [32, 106, 106, 1, 2, 104, 102],
  [33, 126, 106, 0, 0, 126, 105],
  [34, 106, 106, 4, 0, 98, 106],
] as const

export function stampArt(number: number, ink = true) {
  const [id, width, height, x, y, w, h] = artwork[number - 1]
  const path = './stamps/stamp_img' + String(id).padStart(2, '0') + '.png'
  const tilt = [-4, 3, -2, 5, -5, 2][(number - 1) % 6]
  return `<svg aria-hidden="true" class="seal" data-design="${number}" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="xMidYMid meet" style="--turn:${tilt}deg">
    <image ${ink ? 'filter="url(#passportInk)" ' : ''}href="${path}" width="${width}" height="${height}" />
  </svg>`
}
