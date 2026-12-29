import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { piece, v } from './geometry'
import { saejaeSites } from './center-saejae'
import { nakdongSites } from './center-nakdong'
import { hanSites } from './center-han'
import { solid, surfaces } from './assets'
import { type CenterKit, ink } from './center-kit'

function estuary(k: CenterKit) {
  const x = 2.293
  const z = -0.147
  const stone = solid(0xeee9dd, 0.92)
  piece(k.group, new RoundedBoxGeometry(1.203, 0.483, 0.607, 4, 0.148), stone, v(x, 0.231, z))
  piece(k.group, new RoundedBoxGeometry(1.969, 0.939, 0.686, 5, 0.289), stone, v(x, 0.911, z))
  k.d.shadow(v(x, 0.008, z), 1.328, 0.683, 0, 0.69, 0.245)
  k.signs.print(476, 135, (c) => {
    const petals = ['#235594', '#247baa', '#639641', '#c6ad4b']
    petals.forEach((color, i) => {
      c.save()
      c.translate(65, 71)
      c.rotate(i * 1.51 - 0.36)
      c.fillStyle = color
      c.beginPath()
      c.moveTo(0, 0)
      c.bezierCurveTo(-39, -29, -4, -63, 3, -48)
      c.quadraticCurveTo(29, -8, 0, 0)
      c.fill()
      c.restore()
    })
    ink(c, '4대강 국토종주 낙동강', 301, 39, 34, '#234571', 318, 780)
    ink(c, '자전거길 기점(하굿둑)', 301, 96, 34, '#234571', 318, 780)
  })(v(x, 0.936, z + 0.347), 1.518, 0.438)
  k.b.model('sugar-maple2', v(0.988, -0.036, -0.534), 5.236, 1.14, 0xd6d687, true, 0.772)
  k.d.shadow(v(0.988, 0.014, -0.534), 0.451, 0.442, 0, 0.48, 0.219)
}

// The terminal plazas have their own ground meshes.
export function forecourt(k: CenterKit, n: number) {
  if (n > 0 && n <= 10) return hanSites[n - 1](k)
  if (n >= 11 && n <= 16) return saejaeSites[n - 11](k)
  if (n >= 17 && n <= 25) return nakdongSites[n - 17](k)
  if (n === 26) return estuary(k)
  k.floor(surfaces.pavers, 0, 0, 1.68, 1.66)
}
