import * as T from 'three'
import { Batch, piece, surface, v } from './geometry'
import { canvasTexture, surfaces } from './assets'
import { clamp, lerp } from './route'
import type { Ground } from './terrain'

type Mouth = {
  x: number
  z: number
  dx: number
  dz: number
  name: string
  way: number
  trail: number
  base: number
  r: number
}
const luminaires = new T.MeshStandardMaterial({
  emissive: 0xffedd2,
  emissiveIntensity: 1.23,
  color: 0xedece6,
})

// After the first few metres, continue the apparent tunnel analytically.
// Intersect the eye ray with a hollow corridor in metres. The visible end
// changes with the viewing angle, with no second render or portal texture.
const interior = new T.ShaderMaterial({
  side: T.DoubleSide,
  vertexShader: `
    varying vec2 boxHalf,point;
    varying vec3 direction;
    void main(){
      boxHalf=abs(position.xy);
      point=position.xy;
      vec4 pos=modelMatrix*vec4(position,1.);
      direction=(pos.xyz-cameraPosition)*mat3(modelMatrix);
      gl_Position=projectionMatrix*viewMatrix*pos;
    }`,
  fragmentShader: `
    varying vec2 boxHalf,point;
    varying vec3 direction;
    void main(){
      vec3 ray=normalize(direction);
      vec2 stop=(boxHalf-sign(ray.xy)*point)/max(vec2(.0001),abs(ray.xy));
      float t=min(stop.x,stop.y);
      float depth=t*max(.001,ray.z);
      vec2 hit=point+t*ray.xy;
      bool wall=stop.x<stop.y;
      float w=wall?hit.y+boxHalf.y:hit.x;
      vec3 diffuse=wall?vec3(.45,.42,.35):vec3(.27,.292,.297);
      float ceiling=wall?0.:step(0.,hit.y);
      float paving=wall?0.:1.-ceiling;
      float glow=pow(.5+.5*cos(depth*1.51),2.);
      float panel=abs(fract(w*2.25)-.5);
      float seam=abs(fract(depth*1.31)-.5);
      float rail=1.-smoothstep(.034,.068,abs(w-.91));
      if(wall){
        diffuse*=.75+.23*smoothstep(.34,.57,w);
        diffuse*=.84+.16*smoothstep(.008,.045,min(panel,seam));
        diffuse=mix(diffuse,vec3(.74,.73,.666),rail);
      }else{
        float line=1.-smoothstep(.102,.164,abs(abs(w)-boxHalf.x+.26));
        diffuse=mix(diffuse,vec3(.8,.49,.105),line*paving);
      }
      vec3 emission=vec3(1.16,1.04,.876)*ceiling*(1.-smoothstep(.45,.61,abs(w)))*smoothstep(.952,.999,.5+.5*cos(depth*1.51));
      vec3 lit=diffuse*vec3(.104,.106,.098)*(.68+.65*glow)+emission;
      float exitLight=smoothstep(21.,33.,depth);
      lit+=vec3(.031,.037,.047)*smoothstep(2.,32.,depth);
      vec2 uv=.5+.5*(point+31.*ray.xy/max(.01,ray.z))/boxHalf;
      lit=mix(lit,mix(vec3(.31,.358,.24),vec3(.8,.91,1.),smoothstep(.25,.6,uv.y)),exitLight);
      gl_FragColor=vec4(lit,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})

// The entrance, axis and connected walk come from OSM. Keep the municipal
// pin separate. Viewers never need the rest of an off-route underpass.
export class Passages {
  private sites: Mouth[] = []
  constructor(g: Ground) {
    if (g.centre < 20000 || g.centre > 64000) return
    for (const t of g.route.atlas.local)
      for (const [kind, , , , label, , , mouth] of t.features) {
        if (kind !== 'access' || !mouth || !label) continue
        const [way, x, z, dx, dz, width, , trail] = mouth
        if (Math.hypot(x - g.origin.x, z - g.origin.z) > 370) continue
        const name = label
          .replace(/^\S+\s+/, '')
          .replace(/\s*\(.*/, '')
          .trim()
        const base = g.point(x, z).y + 0.021
        this.sites.push({
          x,
          z,
          dx,
          dz,
          name,
          way,
          trail,
          base,
          r: Math.max(1.73, (width || 3.9) * 0.5 + 0.16),
        })
      }
  }
  grade(x: number, z: number, height: number) {
    for (const site of this.sites) {
      const a = x - site.x,
        b = z - site.z
      if (Math.abs(a) > 17 || Math.abs(b) > 17) continue
      const d = site.dx * a + site.dz * b
      const side = Math.abs(b * site.dx - a * site.dz)
      if (d < -6 || d > 14 || side > site.r + 9) continue
      const fall = clamp(Math.min(1, (d + 6) / 4, (14 - d) / 5, (site.r + 9 - side) / 5))
      const berm =
        Math.max(clamp((side - site.r - 1.9) / 3.9), clamp((d - 4.7) / 4.8)) * clamp((d + 3.4) / 4.8)
      height = lerp(height, site.base - 0.23 + berm * 4.22, fall)
    }
    return height
  }
  cut(lower: (x: number, z: number, h: number) => void) {
    // Dense sampling around the edges avoids the diagonal of a coarse
    // grid cell clipping the inside of a 3 m underpass.
    for (const { x, z, r, dx, dz, base } of this.sites) {
      const n = Math.ceil((2 * r + 1.2) / 0.31)
      for (let j = 0; j <= 26; j++) {
        const d = 5.12 - j * 0.31
        for (let i = 0; i <= n; i++) {
          const u = (0.5 - i / n) * (r * 2 + 1.2)
          lower(x + dx * d + dz * u, z + dz * d - dx * u, base - 0.174)
        }
      }
    }
  }
  approach(trail: number, x: number, z: number, y: number) {
    for (const portal of this.sites) {
      if (portal.trail !== trail) continue
      const t = clamp((Math.hypot(x - portal.x, z - portal.z) - 1.6) / 5.4)
      return lerp(portal.base + 0.022, y, t * t * (3 - 2 * t))
    }
    return y
  }
  reserved(x: number, z: number, r: number) {
    for (const q of this.sites)
      if ((q.x - x + q.dx * 1.82) ** 2 + (q.z - z + q.dz * 1.82) ** 2 < (q.r + r + 2.94) ** 2) return true
    return false
  }
  draw(b: Batch) {
    for (const site of this.sites) draw(b, site)
  }
}

function draw(b: Batch, { x, z, dx, dz, r, base, name, way }: Mouth) {
  const yaw = Math.atan2(dx, dz)
  const p = (u: number, h: number, d: number) =>
    v(x + dz * u + dx * d, base + h, z - dx * u + dz * d).sub(b.root.position)
  const box = (
    mat: T.Material | number,
    u: number,
    h: number,
    d: number,
    w: number,
    y: number,
    length: number,
  ) => b.box(mat, p(u, h, d), w, y, length, yaw)
  const top = 3.08
  // Deep recess, threshold, wing walls and a low-contrast background in
  // shadow. Limit the visible tube to the part seen from the main path.
  // The outer retaining wall of a separate mapped road sometimes
  // crosses the tube 3 m inside the portal. Join the virtual interior
  // ahead of that wall. The road above keeps its original alignment.
  const depth = piece(b.root, new T.PlaneGeometry(r * 2 + 0.09, top + 0.06), interior, p(0, top * 0.5, 2.26))
  depth.name = '나들목 내부:' + way
  depth.rotation.y = yaw
  depth.castShadow = depth.receiveShadow = false
  box(surfaces.slab, 0, -0.154, 2.43, r * 2 + 0.63, 0.308, 5.64)
  box(surfaces.formwork, 0, top + 0.31, 2.48, r * 2 + 1.12, 0.62, 5.78)
  box(surfaces.concrete, 0, top + 0.658, 2.51, r * 2 + 1.41, 0.13, 6.14)
  box(0x464748, 0, top + 0.53, -0.514, r * 2 + 1.31, 0.069, 0.086)
  box(0x707a79, 0, top + 0.085, -0.403, r * 2 + 0.51, 0.159, 0.15)
  for (const sign of [-1, 1]) {
    const s = sign * r
    box(surfaces.pier, s + sign * 0.256, 1.23, 2.43, 0.51, 3.94, 5.65)
    box(0x717977, s - sign * 0.035, 0.316, 2.5, 0.08, 0.5, 5.47)
    box(0xd0b576, s - sign * 0.06, 0.583, 2.43, 0.045, 0.068, 5.51)
    box(0xd6b968, s - sign * 0.246, 0.024, 2.45, 0.245, 0.048, 5.62)
    b.bar(0xbabeb6, p(s - sign * 0.178, 0.91, -0.29), p(s - sign * 0.178, 0.91, 5.12), 0.037, false, true)
    for (const d of [0.1, 1.52, 2.94, 4.36])
      b.bar(0x929791, p(s, 0.91, d), p(s - sign * 0.178, 0.91, d), 0.026)
    b.beam(surfaces.formwork, p(s + sign * 0.27, 0.593, -0.23), p(s + sign * 3.32, 0.593, -1.3), 0.47, 2.76)
    b.beam(surfaces.concrete, p(s + sign * 0.27, 1.99, -0.23), p(s + sign * 3.32, 1.99, -1.3), 0.57, 0.144)
    b.beam(0x617060, p(s + sign * 0.27, 2.58, -0.23), p(s + sign * 3.32, 2.58, -1.3), 0.065, 0.076)
    for (let j = 0; j <= 5; j++) {
      const u = s + sign * (0.27 + (3.05 * j) / 5),
        d = -0.23 - (1.07 * j) / 5
      b.bar(0x596562, p(u, 2, d), p(u, 2.58, d), 0.043, true)
    }
    box(0x353f40, s + sign * 0.18, 2.56, -0.448, 0.235, 0.64, 0.053)
    box(luminaires, s + sign * 0.18, 2.56, -0.49, 0.15, 0.49, 0.06)
  }
  for (const d of [0.21, 1.89, 3.57, 4.81]) {
    box(0x383e41, 0, 3.029, d, 1.327, 0.064, 0.26)
    box(luminaires, 0, 2.977, d, 1.14, 0.04, 0.17)
  }
  // Let light reach the opening. A compact textured apron meets both
  // the raised side path and its draped continuation at the shared node.
  const points: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  for (const [i, d] of [-2.78, -0.45, 0.02].entries()) {
    const w = r + (i === 0 ? 1.68 : i === 1 ? 0.26 : 0)
    for (const s of [-1, 1]) {
      const q = p(w * s, i === 0 ? -0.096 : 0.012, d)
      points.push(...q.toArray())
      uv.push((s * w) / 2.3, d / 2.3)
    }
    if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1)
  }
  const mesh = surface(b.root, points, uv, idx, surfaces.pavers)
  mesh.name = '나들목:' + way
  const plate = new T.MeshStandardMaterial({
    map: canvasTexture(480, 78, (c) => {
      c.fillStyle = '#26565b'
      c.fillRect(0, 0, 480, 78)
      c.fillStyle = '#b5d58b'
      c.fillRect(0, 0, 12, 78)
      c.fillStyle = '#f2f3e9'
      c.font = '700 54px Pretendard,sans-serif'
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      c.fillText(name, 241, 42, 437)
    }),
    roughness: 0.83,
  })
  const panel = piece(b.root, new T.PlaneGeometry(2.59, 0.421), plate, p(0, 3.385, -0.583))
  panel.rotation.y = yaw + Math.PI
  panel.userData.ownedSign = plate
  panel.castShadow = false
}
