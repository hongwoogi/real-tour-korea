import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { v } from './geometry'
import { tiedHair } from './hair'

const trim = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.69, side: T.DoubleSide })
const lens = new T.MeshStandardMaterial({
  color: 0x195366,
  metalness: 0.89,
  roughness: 0.116,
  side: T.DoubleSide,
  envMapIntensity: 2.7,
})
const shield = new T.BufferGeometry()
const coordinates: number[] = [],
  faces: number[] = []
const brow: T.Vector3[] = [],
  lower: T.Vector3[] = []
for (let i = 0; i <= 36; i++) {
  const t = i / 18 - 1,
    f = Math.abs(t)
  const x = 0.077 * t,
    z = 0.119 - 0.069 * f ** 2.62
  const y = 0.068 + 0.004 * Math.sin(f * Math.PI) - 0.013 * f ** 6
  const edge = 0.021 + 0.021 * Math.max(0, 1 - (f / 0.225) ** 2) + 0.015 * f ** 4 + 0.011 * f ** 16
  brow.push(v(x, y, z))
  lower.push(v(x, edge, z + 0.002))
  for (let j = 0; j <= 4; j++) {
    const k = j * 0.25
    coordinates.push(x, y + k * (edge - y), z + 0.004 * Math.sin(k * Math.PI) + 0.002 * k)
    const a = i * 5 + j
    if (i && j) faces.push(a - 6, a - 5, a - 1, a - 1, a - 5, a)
  }
}
shield.setAttribute('position', new T.Float32BufferAttribute(coordinates, 3))
shield.setIndex(faces)
shield.computeVertexNormals()
const tube = (points: T.Vector3[], r: number, n: number) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(points), n, r, 5, false)
const frame = [tube(brow, 0.0026, 26), tube(lower, 0.00103, 34)]
for (const s of [-1, 1]) {
  const p = (x: number, y: number, z: number) => v(x * s * 0.001, y * 0.001, z * 0.001)
  frame.push(
    tube([p(73, 57, 59), p(78, 53, 44), p(79, 51, 18), p(76, 49, -3), p(76, 40, -27)], 0.0033, 14),
    tube(
      [
        p(56, 101, 21),
        p(71, 80, 35),
        p(72, 38, 37),
        p(64, 2, 30),
        p(51, -28, 34),
        p(43, -45, 43),
        p(36, -58, 49),
        p(23, -69, 53),
        p(0, -72, 53),
      ],
      0.0045,
      19,
    ),
    tube([p(69, 76, -54), p(74, 13, -34), p(67, -12, -5), p(51, -28, 34)], 0.0034, 10),
    tube([p(53, -24, 32), p(49, -32, 36)], 0.0061, 2),
  )
}
const rubber = new T.Color(0x191e22)
for (const part of frame) {
  part.deleteAttribute('uv')
  const color = new T.Float32BufferAttribute(new Float32Array(part.attributes.position.count * 3), 3)
  for (let i = 0; i < color.count; i++) color.setXYZ(i, rubber.r, rubber.g, rubber.b)
  part.setAttribute('color', color)
}
const fittings = [...frame, ...tiedHair()]
const bands = mergeGeometries(fittings)
for (const f of fittings) f.dispose()

export function ridingGlasses(head: T.Object3D) {
  const group = new T.Group()
  group.add(new T.Mesh(bands, trim), new T.Mesh(shield, lens))
  for (const mesh of group.children) mesh.receiveShadow = true
  head.add(group)
  return group
}

// Paint fingerless mitts in bind-pose wrist coordinates. One compact vertex
// attribute per shared skin, no duplicate mesh, skeleton or texture atlas.
export function cyclingKit(mesh: T.SkinnedMesh, jersey?: number) {
  const geo = mesh.geometry
  if (!geo.getAttribute('mitt')) {
    const { position, skinIndex, skinWeight } = geo.attributes
    const data = new Uint8Array(position.count * 4)
    const coord = new T.Vector3()
    const byte = (n: number) => Math.round(T.MathUtils.clamp(0.5 + n * 4, 0, 1) * 255)
    for (const side of ['L', 'R']) {
      const skeleton = mesh.skeleton
      const index = skeleton.bones.findIndex((b) => b.name === 'hand_' + side)
      if (index < 0) continue
      const wrist = skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix)
      const ids = new Set<number>()
      skeleton.bones.forEach((b, i) => {
        if (/^(forearm|hand|index|middle|pinky|ring|thumb)/.test(b.name) && b.name.endsWith('_' + side))
          ids.add(i)
      })
      for (let i = 0; i < position.count; i++) {
        let relevant = false
        for (let k = 0; k < 4; k++)
          if (skinWeight.getComponent(i, k) > 0.01 && ids.has(skinIndex.getComponent(i, k))) relevant = true
        if (!relevant) continue
        coord.fromBufferAttribute(position, i).applyMatrix4(wrist)
        data.set([byte(coord.x * (side === 'L' ? 1 : -1)), byte(coord.y), byte(coord.z), 255], 4 * i)
      }
    }
    geo.setAttribute('mitt', new T.Uint8BufferAttribute(data, 4, true))
  }
  const m = mesh.material as T.MeshStandardMaterial
  m.userData.variant = jersey ? 'guest-kit' : 'rider-kit'
  m.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec4 mitt; varying vec4 kit;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      kit=mitt;
    `,
      )
    shader.uniforms.shirt = { value: new T.Color(jersey ?? 0x2767ae) }
    shader.fragmentShader =
      'uniform vec3 shirt; varying vec4 kit;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      ${
        jersey
          ? `float fabric=smoothstep(.012,.046,diffuseColor.b-max(diffuseColor.r,diffuseColor.g)*1.13);
        diffuseColor.rgb=mix(diffuseColor.rgb,shirt*diffuseColor.b*1.58,fabric);`
          : ''
      }
      if(kit.w>.75){
        vec3 p=(kit.xyz-.5)*.25;
        float edge=p.z>.034?.074:.104+min(0.,p.z*.32);
        float glove=smoothstep(-.029,-.025,p.y)*(1.-smoothstep(edge,edge+.003,p.y));
        float cuff=(1.-smoothstep(-.004,.0,p.y));
        float flash=1.-smoothstep(.0013,.0028,abs(p.y+.014));
        float panel=smoothstep(.025,.036,abs(p.z+.002));
        vec3 textile=mix(vec3(.025,.029,.034),vec3(.009,.011,.014),max(panel,cuff));
        textile=mix(textile,vec3(.44),flash);
        diffuseColor.rgb=mix(diffuseColor.rgb,textile,glove);
      }
    `,
      )
  }
}
