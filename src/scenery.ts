import { aramaru } from './aramaru'
import { greenhouses } from './greenhouses'
import { cityServices } from './city-services'
import { trails } from './trails'
import { outdoors } from './outdoors'
import { stations } from './plaza'
import * as T from 'three'
import { centerBuildings } from './center-buildings'
import { Route } from './route'
import { Ground } from './terrain'
import { furniture } from './furniture'
import { builtArea } from './town'
import { type Groves } from './groves'
import { barrages } from './weirs'
import { landmarks } from './landmarks'
import { Batch, v, release } from './geometry'

const white = new T.MeshStandardMaterial({ color: 0xfffef4 })
const red = new T.MeshStandardMaterial({ color: 0xe73b29 })

function turbine(root: T.Group, p: T.Vector3, h: number) {
  const obj = new T.Group()
  obj.position.copy(p)
  root.add(obj)
  const post = new T.Mesh(new T.CylinderGeometry(h * 0.014, h * 0.029, h, 18), white)
  post.position.y = h / 2
  obj.add(post)
  const drive = new T.Mesh(new T.BoxGeometry(h * 0.043, h * 0.045, h * 0.103), white)
  drive.position.set(0, h, -0.01 * h)
  obj.add(drive)
  const rotor = new T.Group()
  rotor.position.set(0, h, h * 0.057)
  obj.add(rotor)
  const hub = new T.Mesh(new T.SphereGeometry(h * 0.028, 16, 12), white)
  rotor.add(hub)
  for (let k = 0; k < 3; k++) {
    const blade = new T.Group()
    blade.rotation.z = k * 2.0944
    rotor.add(blade)
    const wing = new T.Mesh(new T.CylinderGeometry(0.005 * h, 0.023 * h, 0.48 * h, 8), white)
    wing.position.y = h * 0.252
    wing.scale.z = 0.37
    blade.add(wing)
    const tip = new T.Mesh(new T.CylinderGeometry(0.002 * h, 0.005 * h, h * 0.055, 8), red)
    tip.position.y = h * 0.518
    blade.add(tip)
  }
  obj.rotation.y = -2.13
  return rotor
}

function incheon(root: T.Group, b: Batch, base: T.Vector3) {
  const rotors = [
    turbine(root, v(310, 2.6, 229).sub(base), 84),
    turbine(root, v(546, 2.6, 226).sub(base), 104),
  ]
  // Yeongjong Bridge approach, aligned to the motorway pair in the local OSM data.
  const axis = v(-0.932, 0, 0.362),
    normal = v(0.362, 0, 0.932)
  const p = (x: number, y: number, z = 0) =>
    v(267, y, 517)
      .addScaledVector(axis, x + 1020)
      .addScaledVector(normal, z)
      .sub(base)
  for (let i = -1020; i < 1740; i += 60) {
    for (const y of [16, 21]) b.bar(0xc3cbd1, p(i, y), p(i + 60, y), 4.6, true)
    for (const z of [-9, 9]) {
      b.bar(0x858e8a, p(i, 23, z), p(i + 60, 23, z), 2.1, true)
      b.bar(0x566774, p(i, 17, z), p(i + 60, 17, z), 2.2, true)
      for (let j = i; j < i + 60; j += 12) b.bar(0x9caaa9, p(j, 17, z), p(j + 12, 23, z), 0.89)
    }
    if (i < 180 || i >= 660) {
      b.bar(0xa0a199, p(i, -8), p(i, 18), 4, true)
      b.bar(0x909695, p(i, 14, -10), p(i, 14, 10), 3.5, true)
    }
  }
  for (const x of [180, 660]) {
    for (const z of [-14, 14]) {
      b.bar(0xe8ece6, p(x, -9, z), p(x, 121, z), 7.4, true)
      b.bar(0xc3d1d6, p(x, -8, z), p(x, 17, z), 14, true)
    }
    for (const y of [55, 108]) b.bar(0xe8ece6, p(x, y, -14), p(x, y, 14), 5.1, true)
  }
  const cable = (x: number) =>
    x < 180
      ? 26 + 95 * ((x + 60) / 240) ** 2
      : x > 660
        ? 26 + 95 * ((900 - x) / 240) ** 2
        : 34 + 87 * ((x - 420) / 240) ** 2
  for (const z of [-14, 14])
    for (let x = -60; x < 900; x += 12) {
      b.bar(0xf1ede7, p(x, cable(x), z), p(x + 12, cable(x + 12), z), 1.22)
      b.bar(0xdadfdb, p(x, 23, z), p(x, cable(x), z), 0.35)
    }
  return rotors
}

function* build(
  route: Route,
  m: number,
  water: T.ShaderMaterial,
  groves: Groves,
  quality: boolean,
  multiDraw: boolean,
) {
  const revision = route.atlas.online.revision
  const root = new T.Group(),
    base = route.pos(m),
    batch = new Batch(root)
  root.position.copy(base)
  root.userData.landscape = true
  const ground = new Ground(route, m)
  yield* ground.mesh(root, water, multiDraw)
  const rotors = m < 1900 ? incheon(root, batch, base) : []
  yield
  if (m > 9000 && m < 11500) yield* aramaru(batch, ground, water, quality)
  yield* builtArea(root, batch, ground)
  yield* trails(root, ground)
  stations(root, ground)
  centerBuildings(root, ground)
  yield
  if (m > route.total - 500) {
    const [x, z] = route.stations.at(-1)!.pos
    ground.stampAnchors.set(route.total, v(x, route.elevation(route.total) + 2.89, z))
  }
  yield* outdoors(root, batch, ground, quality)
  yield* ground.basins.draw(root, batch, water, ground)
  cityServices(batch, ground, quality)
  yield* greenhouses(batch, ground)
  yield* groves.plant(root, batch, ground, quality)
  yield* furniture(batch, ground, quality)
  yield
  landmarks(root, batch, ground)
  barrages(root, batch, ground)
  yield
  batch.finish()
  return { root, rotors, ground, revision, quality }
}

export type Landscape = {
  quality: boolean
  revision: number
  root: T.Group
  ground: Ground
  rotors: T.Group[]
}

// Prepare the next neighbourhood between frames. The old one is still visible
// until terrain, buildings and every instanced group are all ready.
export class LandscapeBuild {
  private generator: ReturnType<typeof build>
  ready?: Landscape
  readonly revision: number
  constructor(
    route: Route,
    readonly at: number,
    water: T.ShaderMaterial,
    groves: Groves,
    high: boolean,
    multiDraw: boolean,
  ) {
    this.revision = route.atlas.online.revision
    this.generator = build(route, at, water, groves, high, multiDraw)
  }
  step(budget = 2.9) {
    if (this.ready) return
    const limit = performance.now() + budget
    do {
      const part = this.generator.next()
      if (part.done) {
        this.ready = part.value
        return
      }
    } while (performance.now() < limit)
  }
  discard() {
    if (this.ready) release(this.ready.root)
    // Partial builds never reach the WebGL renderer and hold no GPU objects.
    this.ready = undefined
  }
  finish() {
    this.step(Infinity)
    return this.ready!
  }
}
