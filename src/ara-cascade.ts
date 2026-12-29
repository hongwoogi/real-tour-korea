import * as T from 'three'
import { variationTexture } from './assets'
import { surface } from './geometry'
import { random } from './route'
import { araX, araZ, falls } from './ara-levels'

// Model one operating state of the intermittent, pumped falls. Each strip
// leaves a rock lip, accelerates under gravity and aerates as it descends.
// The pattern is advected in flight time, so it stretches naturally. The
// time uniform is shared with the canal, including the reduced-motion mode.
export type Spill = { left: number; right: number; crest: number; top: number; bottom: number }
export const cascades: Spill[] = [
  {
    left: falls.m - falls.lower * 0.5,
    right: falls.m + falls.lower * 0.5,
    crest: 107.7,
    top: falls.step,
    bottom: falls.bottom,
  },
  {
    left: falls.upperM - falls.upper * 0.5,
    right: falls.upperM + falls.upper * 0.5,
    crest: 134.3,
    top: falls.bottom + falls.height,
    bottom: falls.step,
  },
]

// Separate the outlets with dry buttresses. Spacing, weir notches, flow
// and split between the two stages are visual approximations.
const stoneBreaks = [
  [
    [1, 1.9],
    [10, 1.65],
    [18, 2.4],
    [22.7, 1.68],
    [34, 3.61],
    [53, 1.76],
    [64.5, 3.28],
    [76, 2.1],
    [80, 2.8],
    [89.7, 1.47],
    [105, 3.83],
    [117, 2.33],
    [129, 2.96],
    [137, 1.83],
    [148, 2.8],
  ],
  [
    [1, 1.9],
    [11, 2.4],
    [18, 1.71],
    [28.5, 3.26],
    [38, 3.09],
  ],
]
export function flowAt(layer: Spill, m: number) {
  if (m < layer.left || m > layer.right) return 0
  const spots = stoneBreaks[layer.top > 40 ? 1 : 0]
  let value = 1
  for (const [middle, r] of spots)
    value = Math.min(value, (Math.abs(m - layer.left - middle) - r) * 1.16 + 0.5)
  return Math.max(0, value)
}
export function crestAt(s: Spill, m: number) {
  const offset = m - s.left
  const impact =
    0.52 * Math.cos(offset * 0.27) + 0.39 * Math.sin(offset * 0.69) + 0.11 * Math.cos(offset * 2.28)
  return s.top + impact * (s.top > 40 ? 0.78 : 1.64)
}

const uniforms = (water: T.ShaderMaterial) => {
  const { seconds, brightness, sunDir, sunlight, mist, airDensity } = water.uniforms
  return { seconds, brightness, sunDir, sunlight, mist, airDensity, grains: { value: variationTexture } }
}

const common = `
  uniform vec3 mist, sunDir, sunlight;
  uniform float airDensity;
  uniform float seconds, brightness;
  uniform sampler2D grains;
  varying vec2 coords;
  varying float depth;
  float noiseAt(vec2 q) {return texture2D(grains,q*(1./256.)).r;}
  vec3 lightWater(float foam) {
    float back=clamp(sunDir.z*.68+sunDir.y*.72,0.,1.);
    vec3 light=vec3(.72,.91,1.08)*brightness+sunlight*(.022+.115*back);
    vec3 color=light*mix(vec3(.53,.69,.72),vec3(.95,.97,.99),foam);
    return mix(color,mist,1.-exp(-depth*airDensity));
  }
`

export function waterfall(root: T.Group, water: T.ShaderMaterial, high: boolean, near: boolean) {
  const rng = random(210893)
  const base = root.position
  const curtain = new T.ShaderMaterial({
    uniforms: uniforms(water),
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      varying vec2 coords;
      varying float depth;
      attribute float force;
      varying float flow;
      void main(){
        flow=force;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        coords=uv;
        depth=-mv.z;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:
      common +
      `
      varying float flow;
      void main(){
        float age=coords.y;
        // World time is in seconds. Only the noise function converts
        // lattice coordinates to UVs. Do not rescale the simulation clock.
        float t=seconds-age;
        float run=coords.x+.27*age*(noiseAt(vec2(coords.x*.66,42.+t*.4))-.53);
        float band=noiseAt(vec2(run*.36,.75));
        float finger=noiseAt(vec2(run*1.17,t*.093+38.));
        float stream=noiseAt(vec2(run*4.7,t*3.1));
        float drops=noiseAt(vec2(run*7.8,t*12.5+stream));
        float veil=mix(finger,band,.5)*.64+stream*.22+drops*.14;
        float volume=smoothstep(.34,.68,veil)*smoothstep(.05,.92,flow+.24*(stream-.54));
        if(volume<.036)discard;
        float foam=clamp(.29+stream*.41+drops*.28+age*.102,0.,1.);
        gl_FragColor=vec4(lightWater(foam)*(.65+.32*stream+.25*drops),volume*.96);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    force: number[] = []
  const spray: number[] = [],
    quad: number[] = [],
    faces: number[] = [],
    seeds: number[] = []
  for (const layer of cascades) {
    const { left, right, crest, top, bottom } = layer
    const life = Math.sqrt((2 * (top - bottom + 0.25)) / 9.81)
    const step = near && high ? 0.78 : 1.5
    const rows = near ? 9 : 5
    const columns = Math.round((right - left) / step)
    for (let i = 0; i <= columns; i++) {
      const m = left + ((right - left) * i) / columns
      const channel = flowAt(layer, m)
      const surfaceY = crestAt(layer, m)
      const duration = Math.sqrt((2 * (surfaceY - bottom + 0.25)) / 9.81)
      const drift = 0.14 * Math.sin(m * 2.66) + 0.32 * Math.cos(m * 0.72)
      const speed = 1.68 + drift * 0.53
      const lip = crest + drift
      for (let k = 0; k <= rows; k++) {
        const age = (duration * k) / rows
        const n = lip - speed * age
        const h = surfaceY - 4.905 * age * age
        force.push(channel)
        const j = positions.length / 3
        positions.push(araX(m, n) - base.x, h - base.y, araZ(m, n) - base.z)
        uv.push(m - 10300, age)
        if (k && i) {
          const w = j - rows - 1
          indices.push(w, j, w - 1, w - 1, j, j - 1)
        }
      }
    }
    if (!near) continue
    const count = Math.ceil((right - left) * (high ? 2.32 : 1.06))
    for (let i = 0; i < count; i++) {
      const m = left + rng() * (right - left)
      if (flowAt(layer, m) < 0.35) continue
      const start = crest - 1.64 * life - rng() * 0.82
      const k = spray.length / 3
      const phase = rng(),
        width = 0.59 + 1.68 * rng(),
        rise = 2.62 + 4.71 * rng()
      const speed = 0.61 + rng() * 1.67
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        spray.push(araX(m, start) - base.x, bottom - base.y, araZ(m, start) - base.z)
        quad.push(u, v)
        seeds.push(phase, width, rise, speed)
      }
      faces.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
  }
  const flow = surface(root, positions, uv, indices, curtain)
  flow.geometry.setAttribute('force', new T.Float32BufferAttribute(force, 1))
  flow.name = '아라폭포 물줄기'
  flow.userData.ownedEffect = true
  flow.renderOrder = 2
  if (!near) return

  // One fixed buffer of camera-facing puffs. The GPU recycles the particles,
  // with no per-frame allocations or uploads. Frustum tests cull the group.
  const sprayMat = new T.ShaderMaterial({
    uniforms: uniforms(water),
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 seed;
      uniform float seconds;
      varying vec2 coords;
      varying float depth;
      varying float alpha;
      varying float phase;
      void main(){
        float life=2.*seed.z/9.81;
        float f=fract(seed.x+seconds/life);
        float age=f*life;
        vec3 p=position+vec3(.64*age,seed.z*age-4.905*age*age,age*seed.w);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        mv.xy+=uv*seed.y*(.52+f*.81);
        alpha=smoothstep(0.,.19,f)*(1.-smoothstep(.26,.98,f));
        depth=-mv.z;
        phase=seed.x*311.;
        coords=uv;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:
      common +
      `
      varying float alpha;
      varying float phase;
      void main(){
        float grain=noiseAt(coords*4.+phase);
        float opacity=alpha*(1.-smoothstep(.05,1.,dot(coords,coords)))*(.17+.49*grain);
        if(opacity<.012)discard;
        gl_FragColor=vec4(lightWater(.97),opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const cloud = surface(root, spray, quad, faces, sprayMat)
  cloud.geometry.setAttribute('seed', new T.Float32BufferAttribute(seeds, 4))
  cloud.geometry.computeBoundingSphere()
  cloud.geometry.boundingSphere!.radius += 8
  cloud.name = '아라폭포 물보라'
  cloud.userData.ownedEffect = true
  cloud.renderOrder = 3
}
