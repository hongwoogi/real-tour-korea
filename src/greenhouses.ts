import * as T from 'three'
import { compact } from './budget'
import { type Batch } from './geometry'
import { type Ground } from './terrain'
import { type Greenhouse } from './fields'
import { clamp } from './route'

// Local X spans the frame, Z follows the tunnel, Y is measured from the
// prepared bed. A below-ground skirt closes over the triangulated terrain.
function arch() {
  const pos: number[] = [],
    normals: number[] = [],
    index: number[] = []
  const n = compact ? 8 : 12
  const ring = [[-0.5, -1.04, -1, 0]]
  for (let j = 0; j <= n; j++) {
    const t = (j * Math.PI) / n
    ring.push([-0.5 * Math.cos(t), 0.41 + 0.59 * Math.sin(t), -Math.cos(t), 0.847 * Math.sin(t)])
  }
  ring.push([0.5, -1.04, 1, 0])
  for (let i = 0; i < ring.length; i++) {
    const [x, y, nx, ny] = ring[i]
    for (const z of [-0.5, 0.5]) {
      pos.push(x, y, z)
      normals.push(nx, ny, 0)
    }
    if (i > 0) {
      const a = i * 2 - 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  for (const side of [-1, 1]) {
    const begin = pos.length / 3
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = ring[i]
      pos.push(x, y, side * 0.5)
      normals.push(0, 0, side)
      if (i > 1) {
        if (side > 0) index.push(begin, begin + i, begin + i - 1)
        else index.push(begin, begin + i - 1, begin + i)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geometry.setIndex(index)
  return geometry
}
const cover = arch()
const sheet = new T.MeshStandardMaterial({ roughness: 0.335, metalness: 0.045 })
sheet.userData.variant = 'polytunnel'
sheet.onBeforeCompile = (shader) => {
  const vary = 'varying vec3 filmScale, filmP, filmT; varying float endWall;\n'
  shader.vertexShader =
    vary +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    filmScale=vec3(length(instanceMatrix[0].xyz),instanceMatrix[1].y,length(instanceMatrix[2].xyz));
    filmP=position*filmScale;
    filmT=normalize(mat3(modelViewMatrix)*instanceMatrix[2].xyz);
    endWall=abs(normal.z);
  `,
    )
  shader.fragmentShader =
    vary +
    `
    float strut(float u,float radius){
      float w=max(.002,fwidth(u));
      return 1.-smoothstep(radius-w*.49,radius+w*.49,abs(u));
    }
    float strip(float t,float width){
      float aa=fwidth(t);
      return strut(fract(t+.5)-.5,width)*(1.-smoothstep(.21,.63,aa));
    }
  ` +
    shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    float a=filmP.z+.5*filmScale.z, h=filmP.y;
    float y=h/filmScale.y;
    float bays=max(7.,floor(filmScale.z/.738+.5));
    float along=a*bays/filmScale.z;
    float band=strip(along,.033);
    float arm=strip(along/6.,.012);
    float lath=strut(h-1.25,.039)+strut(h-.25,.036);
    float vent=smoothstep(.18,.25,h)*(1.-smoothstep(1.13,1.23,h));
    float side=(1.-smoothstep(.47,.65,y))*(1.-endWall);
    float fringe=clamp(1.-h*1.74,0.,1.);
    float x=abs(filmP.x);
    float door=(1.-smoothstep(.94,.99,x))*(1.-smoothstep(2.10,2.16,h));
    float jamb=max(strut(x-.97,.042),strut(x,.028))*step(h,2.15);
    jamb=max(jamb,strut(h-2.14,.044)*step(x,1.));
    float bars=strip(x/1.04,.026);
    float wrinkle=sin(along*6.283)*.47+sin(along*18.+filmP.x*7.)*.11;
    float film=.938+.019*wrinkle+.054*smoothstep(.58,1.,y);
    vec3 poly=diffuseColor.rgb;
    float grime=.38+.31*sin(a*.54+sin(a*.97))+ .21*cos(filmP.x*2.31+h*.76);
    float folds=.039*sin(6.28*along+.85*sin(h*2.8))+.015*cos(h*19.+a*.25);
    float trim=strut(h-.31,.052)+strut(h-1.08,.027);
    float drips=.07*smoothstep(.82,.98,sin(14.61*a+4.4*cos(a*3.53)));
    poly*=film+folds-.32*vent*side-.23*endWall-.18*grime*side-drips*(1.-endWall);
    poly*=1.-.49*trim*side;
    poly=mix(poly,vec3(.106,.097,.063),.28*grime*(1.-smoothstep(.22,.78,h)));
    poly*=1.-(.18*band+.26*arm)*(1.-endWall);
    poly*=1.-.081*bars*endWall;
    poly*=1.-.62*door*endWall;
    float panel=step(h,.58)*endWall;
    poly*=1.-.38*panel;
    poly*=1.-.22*strut(x-.48,.42)*strut(h-1.37,.39)*door*endWall;
    float frame=clamp(jamb*endWall+.61*lath+.51*strut(abs(filmP.z)-filmScale.z*.5,.052)*(1.-endWall),0.,1.);
    poly=mix(poly,vec3(.174,.203,.225),frame);
    poly=mix(poly,vec3(.038,.05,.029),.8*fringe);
    diffuseColor.rgb=poly;
  `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
    #include <roughnessmap_fragment>
    roughnessFactor=clamp(.323+(.077*arm+.17*side+.172*endWall+.25*fringe)+.034*wrinkle,.24,.83);
  `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
    #include <normal_fragment_maps>
    float weight=(1.-smoothstep(19.,104.,length(vViewPosition)))*(1.-endWall);
    normal=normalize(normal+filmT*weight*.078*wrinkle);
  `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
    outgoingLight+=reflectedLight.indirectDiffuse*(.15+.09*endWall)*(1.-fringe)*(1.-.6*frame);
    #include <opaque_fragment>
  `,
      )
}
const tint = [0x899899, 0xbfc2b7, 0x697f85, 0x84969b, 0xacb6aa, 0x909a9a, 0x43655c, 0x728c95].map(
  (c) => new T.Color(c),
)

// The packed axis is in eighths of a metre. Every inferred cover has been
// checked against the complete local building, road, farm and trail layers.
// Additional live address footprints and the finished 3D bed can still veto it.
export function growHouse(row: Greenhouse, batch: Batch, g: Ground, mappedHeight = 0) {
  const [px, pz, theta, dm, run] = row
  const base = batch.root.position
  const angle = (theta * Math.PI) / 32767,
    s = Math.sin(angle),
    c = Math.cos(angle),
    length = run * 0.1
  const strips = Math.max(1, Math.round(dm / 75))
  const width = (dm * 0.1) / strips
  const count = Math.ceil(length / 38)
  const segment = length / count,
    half = width * 0.48
  const seed = (Math.imul(px, 17783) ^ Math.imul(pz, 703577)) >>> 0
  const colour = tint[seed % tint.length]
  const height = mappedHeight || clamp(1.63 + width * 0.305 + (seed % 17) * 0.022, 2.65, 4.41)
  const local = new T.Matrix4()
  let placed = 0
  for (let i = 0; i < strips; i++) {
    const lateral = (i - 0.5 * strips + 0.5) * width
    const x = px * 0.125 + s * lateral - c * length * 0.5
    const z = pz * 0.125 - c * lateral - s * length * 0.5
    const band = (a: number) => {
      const u = x + c * a,
        v = z + s * a
      return (
        (g.onMesh(u + s * half, v - c * half) + g.onMesh(u - s * half, v + c * half) + g.onMesh(u, v)) *
        0.333333333
      )
    }
    let first = band(0)
    for (let j = 0; j < count; j++) {
      const d = segment * j,
        low = first,
        high = (first = band(d + segment))
      if (!mappedHeight && Math.abs(high - low) > 0.145 * segment) continue
      let lift = -Infinity,
        gap = Infinity,
        veto = false
      const checks = Math.ceil(segment / 3.6)
      for (let k = 0; k <= checks; k++) {
        const t = k / checks,
          offset = d + t * segment
        const u = x + c * offset,
          w = z + s * offset,
          y = low + (high - low) * t
        if (
          !mappedHeight &&
          (g.buildings.near(u, w, half + 0.54) ||
            g.reserved(u, w, half) ||
            g.route.atlas.sample(u, w).bank < 1.2)
        ) {
          veto = true
          break
        }
        for (const a of [-half, 0, half]) {
          const dy = g.onMesh(u + a * s, w - a * c) - y
          lift = Math.max(lift, dy)
          gap = Math.min(gap, dy)
        }
      }
      if (veto || (!mappedHeight && lift - gap > height * 1.04)) continue
      const anchor = clamp(lift * 0.48, 0, height * 0.28)
      const mid = d + segment * 0.5
      const localX = x + c * mid - base.x,
        localZ = z + s * mid - base.z
      local.set(
        s * width * 0.977,
        0,
        c * segment,
        localX,
        0,
        height,
        high - low,
        (low + high) * 0.5 + anchor - base.y,
        -c * width * 0.977,
        0,
        s * segment,
        localZ,
        0,
        0,
        0,
        1,
      )
      batch.modelMatrix(cover, sheet, local.clone(), colour, 0)
      for (let u = 2; u < segment; u += 4.1) {
        g.shade.mark(
          localX + c * (u - segment * 0.5),
          localZ + s * (u - segment * 0.5),
          height * 1.5,
          width * 0.23,
          true,
        )
      }
      placed++
    }
  }
  g.farms.stats.arcs += placed
  if (placed && mappedHeight) g.farms.stats.matched++
  return !!placed
}

export function* greenhouses(batch: Batch, g: Ground) {
  const p = batch.root.position
  const reach = compact ? 268 : 377
  let counter = 0
  for (const tile of g.route.atlas.local) {
    if (!tile.covers) continue
    for (const row of tile.covers.inBox(p.x - reach, p.z - reach, p.x + reach, p.z + reach)) {
      if (++counter % 9 === 0) yield
      if (growHouse(row, batch, g)) g.farms.stats.extra++
    }
  }
}
