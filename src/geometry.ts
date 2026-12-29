import { clearBranches } from './crown-clearance'
import { compact } from './budget'
import * as T from 'three'
import { library, solid, surfaces, type Model } from './assets'
import { registerInstances } from './visibility'
import { type Frame } from './route'

export const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const up = v(0, 1, 0)
const box = new T.BoxGeometry(),
  pole = new T.CylinderGeometry(1, 1, 1, 12),
  stone = new T.DodecahedronGeometry(1, 0)
const matte = solid(0xffffff)
const metal = solid(0xffffff, 0.34, 0.64)
const white = new T.Color(0xffffff)
// Small-scale occlusion under things which are thinner than a distant shadow texel.
// Multiplicative in linear light, so these leave already shaded surfaces dark.
const footprint = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
const contact = new T.ShaderMaterial({
  depthWrite: false,
  transparent: true,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
  vertexShader: `
    varying vec2 local;
    varying vec3 falloff;
    void main(){
      local=uv*2.-1.;
      falloff=instanceColor;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
  fragmentShader: `
    varying vec2 local;
    varying vec3 falloff;
    void main(){
      vec2 d=max(vec2(0.),abs(local)-falloff.yz)/(1.-falloff.yz);
      float strength=(1.-smoothstep(.02,1.,length(d)));
      gl_FragColor=vec4(0.,0.,0.,strength*strength*falloff.x);
    }`,
})
export type Finish = T.ColorRepresentation | T.Material
type Item = {
  geo: T.BufferGeometry
  material: T.Material | T.Material[]
  matrices: T.Matrix4[]
  colors: T.Color[]
  cast: boolean
  min: number
  max: number
  pivots: T.Vector3[]
  detail: boolean
}
const proxies: Partial<Record<Model, [Model, number]>> = {
  'river-reeds': ['river-reeds-distant', compact ? 12 : 19],
  'sugar-maple1': ['sugar-maple2', 20],
  'plane-tree1': ['plane-tree2', 19],
  'ginkgo-tree1': ['ginkgo-tree2', 19],
  'hazel-shrub1': ['hazel-shrub2', 10],
  'scots-pine1': ['scots-pine2', 40],
  aspen1: ['aspen2', 36],
  'bilberry-bush1': ['bilberry-bush2', 15],
  'juniper-shrub1': ['juniper-shrub2', 17],
}
export class Batch {
  private entries = new Map<string, Item>()
  constructor(public root: T.Group) {}
  private append(
    geo: T.BufferGeometry,
    material: T.Material | T.Material[],
    matrix: T.Matrix4,
    color: T.Color,
    cast: boolean,
    min = 0,
    max = 0,
    pivot?: T.Vector3,
    detail = false,
  ) {
    const id =
      geo.id +
      ':' +
      (Array.isArray(material) ? material.map((x) => x.uuid).join(',') : material.uuid) +
      ':' +
      cast +
      ':' +
      min +
      ':' +
      max +
      ':' +
      detail
    if (!this.entries.has(id))
      this.entries.set(id, { geo, material, matrices: [], colors: [], cast, min, max, pivots: [], detail })
    const item = this.entries.get(id)!
    item.matrices.push(matrix)
    item.colors.push(color)
    if (pivot) item.pivots.push(pivot)
  }
  private put(
    geo: T.BufferGeometry,
    finish: Finish,
    p: T.Vector3,
    scale: T.Vector3,
    q: T.Quaternion,
    base: T.Material,
    cast = true,
  ) {
    const material = finish instanceof T.Material ? finish : base
    this.append(
      geo,
      material,
      new T.Matrix4().compose(p, q, scale),
      finish instanceof T.Material ? white : new T.Color(finish),
      cast,
    )
  }
  box(finish: Finish, p: T.Vector3, x: number, y: number, z: number, yaw = 0, shiny = false) {
    this.put(box, finish, p, v(x, y, z), new T.Quaternion().setFromAxisAngle(up, yaw), shiny ? metal : matte)
  }
  // Thin architectural components share one cube, one draw and a limited view radius.
  detailBox(
    finish: T.ColorRepresentation,
    p: T.Vector3,
    x: number,
    y: number,
    z: number,
    yaw: number,
    radius: number,
  ) {
    const m = new T.Matrix4()
      .makeRotationY(yaw)
      .scale(v(x, y, z))
      .setPosition(p)
    this.append(box, matte, m, new T.Color(finish), true, 0, radius, p)
  }
  bar(finish: Finish, a: T.Vector3, b: T.Vector3, r: number, square = false, shiny = false, cast = true) {
    this.put(
      square ? box : pole,
      finish,
      a.clone().lerp(b, 0.5),
      v(r, a.distanceTo(b), r),
      new T.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()),
      shiny ? metal : matte,
      cast,
    )
  }
  beam(finish: Finish, a: T.Vector3, b: T.Vector3, width: number, height: number) {
    const axis = b.clone().sub(a),
      length = axis.length()
    if (length < 0.001) return
    const yaw = Math.atan2(axis.x, axis.z)
    const q = new T.Quaternion().setFromEuler(new T.Euler(-Math.asin(axis.y / length), yaw, 0, 'YXZ'))
    this.put(box, finish, a.clone().lerp(b, 0.5), v(width, height, length + 0.014), q, matte)
  }
  rock(p: T.Vector3, r: number, rng: () => number) {
    this.put(
      stone,
      surfaces.rock,
      p,
      v(r, 0.6 * r, r * (0.7 + rng())),
      new T.Quaternion().setFromEuler(new T.Euler(rng() * 0.5, rng() * 6, rng() * 0.2)),
      matte,
    )
  }
  shadow(p: T.Vector3, w: number, l: number, yaw = 0, opacity = 0.63, blur = 0.17) {
    const m = new T.Matrix4().compose(
      p.clone().add(v(0, 0.009)),
      new T.Quaternion().setFromAxisAngle(up, yaw),
      v(w + blur * 2, 1, l + blur * 2),
    )
    this.append(
      footprint,
      contact,
      m,
      new T.Color(
        opacity,
        Math.max(0, (w - blur) / (w + 2 * blur)),
        Math.max(0, (l - blur) / (l + 2 * blur)),
      ),
      false,
    )
  }
  model(
    id: Model,
    p: T.Vector3,
    height: number,
    yaw: number,
    color: T.ColorRepresentation = 0xffffff,
    cast = true,
    widthScale = 1,
    lean = 0,
    maxDistance = 0,
    branch = 0,
  ) {
    if (!maxDistance && !cast && height < 0.68 && !id.includes('reeds')) maxDistance = compact ? 39 : 58
    const rotation = new T.Quaternion().setFromEuler(new T.Euler(0, yaw, lean, 'YXZ'))
    const tint = new T.Color(color)
    const proxy = this.root.userData.routeChunk || this.root.userData.landscape ? proxies[id] : undefined
    const paired = proxy && (!maxDistance || maxDistance > proxy[1]) && library[proxy[0]] !== library[id]
    // Match the canopy shader's root position when fading into a billboard.
    const centre = maxDistance ? p.clone() : paired ? p.clone().add(v(0, height * 0.48)) : undefined
    const place = (name: Model, near: number, far: number) => {
      const asset = library[name],
        scale = height / asset.size.y
      const m = new T.Matrix4().compose(
        p.clone().add(v(0, -asset.min.y * scale, 0)),
        rotation,
        v(scale * widthScale, scale, scale * widthScale),
      )
      asset.scene.traverse((obj) => {
        if (obj instanceof T.Mesh)
          this.append(
            clearBranches(obj, asset.min.y, asset.size.y, branch),
            obj.material,
            m.clone().multiply(obj.matrixWorld),
            tint,
            cast,
            near,
            far,
            centre,
            (!!paired && name === id) || (height < 0.59 && !cast),
          )
      })
    }
    if (paired && proxy) {
      place(id, 0, proxy[1])
      place(proxy[0], proxy[1], maxDistance)
    } else place(id, 0, maxDistance)
  }
  lodMatrix(
    near: T.BufferGeometry,
    far: T.BufferGeometry,
    material: T.Material,
    matrix: T.Matrix4,
    color: T.Color,
    threshold: number,
    limit: number,
  ) {
    const pivot = new T.Vector3().setFromMatrixPosition(matrix)
    this.append(near, material, matrix, color, true, 0, threshold, pivot, true)
    this.append(far, material, matrix, color, true, threshold, limit, pivot)
  }
  modelMatrix(
    geometry: T.BufferGeometry,
    material: T.Material,
    matrix: T.Matrix4,
    color: T.Color,
    maxDistance: number,
    cast = true,
  ) {
    this.append(
      geometry,
      material,
      matrix,
      color,
      cast,
      0,
      maxDistance,
      new T.Vector3().setFromMatrixPosition(matrix),
      !cast,
    )
  }
  fit(
    id: Model,
    p: T.Vector3,
    width: number,
    height: number,
    depth: number,
    yaw: number,
    color: T.Color,
    cast = true,
  ) {
    const asset = library[id],
      s = v(width, height, depth).divide(asset.size)
    const center = asset.min.clone().addScaledVector(asset.size, 0.5)
    center.y = asset.min.y
    const rot = new T.Quaternion().setFromAxisAngle(up, yaw)
    const m = new T.Matrix4().compose(p.clone().sub(center.multiply(s).applyQuaternion(rot)), rot, s)
    asset.scene.traverse((obj) => {
      if (obj instanceof T.Mesh)
        this.append(obj.geometry, obj.material, m.clone().multiply(obj.matrixWorld), color, cast)
    })
  }
  finish() {
    for (const { geo, matrices, material, colors, cast, min, max, pivots, detail } of this.entries.values()) {
      const mesh = new T.InstancedMesh(geo, material, matrices.length)
      matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, colors[i])
      })
      mesh.castShadow = cast
      mesh.receiveShadow = material !== contact
      mesh.userData.detail = detail
      if (this.root.userData.routeChunk || this.root.userData.landscape)
        registerInstances(this.root, mesh, min, max, pivots)
      this.root.add(mesh)
    }
    this.entries.clear()
  }
}
export function surface(
  root: T.Group,
  points: number[],
  uv: number[],
  indices: number[],
  mat: T.Material,
  colors?: number[],
) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  if (uv.length) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (colors) g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mesh = new T.Mesh(g, mat)
  mesh.receiveShadow = true
  root.add(mesh)
  return mesh
}
export function piece(parent: T.Object3D, g: T.BufferGeometry, mat: Finish, p = v()) {
  const m = new T.Mesh(g, mat instanceof T.Material ? mat : solid(mat))
  m.receiveShadow = m.castShadow = true
  m.position.copy(p)
  parent.add(m)
  return m
}
export function place(root: T.Group, frame: Frame, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.copy(frame.offset(x, y, z)).sub(root.position)
  g.rotation.y = frame.yaw
  root.add(g)
  return g
}
export function release(group: T.Group) {
  group.traverse((o) => {
    if (o instanceof T.Mesh && o.userData.ownedEffect) o.material.dispose()
    const sign = o.userData.ownedSign as T.MeshStandardMaterial | undefined
    if (sign) {
      sign.map?.dispose()
      sign.dispose()
    }
    if (o instanceof T.InstancedMesh || o instanceof T.BatchedMesh) o.dispose()
    else if (o instanceof T.Mesh && !o.userData.sharedGeometry) o.geometry.dispose()
  })
  group.removeFromParent()
}
