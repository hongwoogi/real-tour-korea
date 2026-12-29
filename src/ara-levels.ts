import type { Relief } from './atlas'

// EPSG:5179, along the straight reach from chainage 9,600 m to 10,510 m.
// n increases towards the north bank. The OSM skywalk centreline is a
// 33-node ring (1531925415). Its bounds yield the centre below.
export const araOrigin = [8543.73179, -1472.90299] as const
export const east = 0.99882349,
  south = -0.0484937
export const skywalk = { m: 10123.173, n: 133.217, width: 3, diameter: 46, height: 45, way: 1531925415 }
export const falls = {
  m: 10432.3,
  lower: 150,
  upper: 40,
  bottom: 5.1,
  step: 22.1,
  height: 45,
  upperM: 10465,
  way: 838896110,
}
export const normalWater = 2.7
export const araX = (m: number, n: number) => araOrigin[0] + (m - 10000) * east + n * south
export const araZ = (m: number, n: number) => araOrigin[1] + (m - 10000) * south - n * east
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

export function clearAraSlope(x: number, z: number) {
  if (x < 8570 || x > 9112 || z < -1710 || z > -1545) return false
  const u = x - araOrigin[0],
    v = z - araOrigin[1]
  const m = u * east + v * south + 10000,
    n = u * south - v * east
  return (m > 10082 && m < 10164 && n > 89 && n < 159) || (m > 10340 && m < 10530 && n > 77 && n < 149)
}

// The artificial cascade is tagged as a basin. Drape its separate upper
// and lower pools over the rock ledges instead of extending the *canal*
// water mask up the north slope. Blend the hinterland into the source DEM.
export function araBank(x: number, z: number, s: Relief) {
  const u = x - araOrigin[0],
    v = z - araOrigin[1]
  const m = u * east + v * south + 10000,
    n = u * south - v * east
  if (n < 50 || n > 201) return
  const ring = smooth((65 - Math.abs(m - skywalk.m)) / 33) * smooth((n - 103) / 51) * smooth((194 - n) / 31)
  if (ring > 0) s.bed += Math.max(0, skywalk.height + normalWater - 0.14 - s.bed) * ring
  const blend = smooth((120 - Math.abs(m - falls.m)) / 34) * smooth((n - 54) / 24) * smooth((187 - n) / 39)
  if (blend <= 0) return
  const bank = n - 89
  s.level += blend * (normalWater - s.level)
  s.bank += blend * (bank - s.bank)
  if (blend > 0.5 && bank > 4 && s.cover === 1) s.cover = 0
  const main = falls.bottom - 0.48
  const terrace = smooth((n - 111) / 10)
  const upper = smooth((n - 136) / 10)
  const upperRise = 28 * smooth((48 - Math.abs(m - falls.upperM)) / 24)
  const cap = falls.step - 0.32 + upperRise
  const land = main + terrace * 17 + upper * (cap - (falls.step - 0.48))
  const grade = land + smooth((n - 142) / 12) * (Math.max(s.bed, cap) - land)
  s.bed += blend * (grade - s.bed)
}
