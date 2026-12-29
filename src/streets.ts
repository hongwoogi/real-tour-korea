import { Trackside } from './trackside'
import { roadLip } from './join-arms'
import { junction } from './wontong'
import { StreetLights } from './street-lights'
import { lampPower } from './lamp-survey'
import * as T from 'three'
import { Batch, surface, v } from './geometry'
import { lerp } from './route'
import { surfaces, solid } from './assets'
import { type Ground } from './terrain'
import type { RoadBed } from './roadbed'
import type { StreetInfo } from './atlas'

// Keep long carriageways in one mesh. Positions in the cross-section travel
// with the road, so stripes and sleepers continue through bends and tile joins.
function streetMaterial(rail: boolean, lit = false) {
  const source = rail ? surfaces.rock : surfaces.asphalt
  const mat = new T.MeshStandardMaterial({
    map: source.map,
    normalMap: source.normalMap,
    roughnessMap: source.roughnessMap,
    normalScale: new T.Vector2(0.71, 0.71),
    color: rail ? 0xc2bcb3 : 0xf5f4f3,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    side: T.DoubleSide,
  })
  mat.userData.variant = rail ? 'ballast' : lit ? 'street-lit' : 'street'
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      'attribute vec2 halfSpan; varying vec4 lane;\n' +
      s.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      lane=vec4(uv*4.,halfSpan);
    `,
      )
    s.uniforms.marginMap = { value: surfaces.verge.map }
    s.fragmentShader =
      'uniform sampler2D marginMap; varying vec4 lane;\n' +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      #include <map_fragment>
      float dist=abs(lane.x);
      float halfWidth=abs(lane.z);
      float apron=halfWidth-dist;
      float aa=clamp(fwidth(lane.x)*.55,.012,1.);
      float grit=clamp(.3+4.*diffuseColor.g,.42,.95);
      ${
        rail
          ? `
        vec3 gravel=texture2D(map,vMapUv*4.87).rgb;
        float mineral=dot(gravel,vec3(.24,.63,.13));
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.56,.68,.78),vec3(.113,.107,.098)*(.36+2.67*mineral),.72);
        float wood=abs(fract(lane.y/.63)-.5);
        float edge=clamp(fwidth(lane.y)*.78,.031,.27);
        float sleeper=(1.-smoothstep(.184-edge,.184+edge,wood))*(1.-smoothstep(1.19,1.29,dist));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.272,.255,.231)*grit,sleeper);
        diffuseColor.rgb*=.57+.43*smoothstep(.065,.227,abs(dist-.7175));
      `
          : `
        float wheel=sin(dist*1.94);
        diffuseColor.rgb*=vec3(1.,1.12,1.22)*(.93+.31*wheel*wheel);
        float middle=1.-smoothstep(.066-aa,.066+aa,dist);
        float edge=1.-smoothstep(.07-aa,.07+aa,abs(apron-.26));
        // The approach at Wontong is paved across the nominal edge.
        // Its broken stripe is drawn by the path, once.
        float series=mod(lane.w,16.);
        if(lane.w>15.&&lane.x>0.)edge=0.;
        float opacity=min(1.,series);
        if(series>1.5){
          // OSM lane counts are per mapped carriageway. Place the median
          // between directions and use white broken stripes within each.
          float count=series-1.;
          float span=max(.1,2.*(halfWidth-.28));
          float band=span/count;
          float laneId=floor((lane.x+.5*span)/band+.5);
          if(laneId>.5&&laneId<count-.5){
            float d=abs(lane.x+.5*span-band*laneId);
            float paint=1.-smoothstep(.068-aa,.068+aa,d);
            if(lane.z>0.&&abs(laneId-ceil(count*.5))<.1)
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.81,.47,.113),paint*grit);
            else edge=max(edge,paint*step(.43,fract(lane.y*.125)));
          }
        }else if(halfWidth>2.8){
          if(lane.z>0.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.81,.47,.113),middle*grit*opacity);
          else if(halfWidth<5.)edge=max(edge,middle*step(.43,fract(lane.y*.125)));
          if(halfWidth>5.1){
            float whiteLine=1.-smoothstep(.066-aa,.066+aa,abs(dist-halfWidth*(lane.z>0.?.5:.333)));
            edge=max(edge,whiteLine*step(.43,fract(lane.y*.125)));
          }
        }
        if(halfWidth>2.2)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.71,.71,.67),edge*grit*opacity);
      `
      }
      // Follow the ditch with a sloping strip of crushed stone and weeds.
      // Reuse the verge texture. Preserve the broad asphalt and ballast
      // tangents so that a steep edge does not shade the carriageway.
      vec3 vergeSample=texture2D(marginMap,lane.xy*.44).rgb;
      float dirt=1.-smoothstep(-.51,.015,apron+.3*(vergeSample.g-.13));
      float plant=1.-smoothstep(-.92,-.26,apron+.52*(vergeSample.r-.19));
      vec3 scree=mix(vec3(.133,.11,.075)*(.57+3.*vergeSample.r),vergeSample*vec3(.648,.804,.481),plant);
      diffuseColor.rgb=mix(diffuseColor.rgb,scree,dirt);
      diffuseColor.rgb*=.70+.30*smoothstep(-.41,.19,apron);
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      normal=normalize(normal+mat3(viewMatrix)*vec3(vergeSample.r-.13,0.,vergeSample.g-.12)*dirt*1.9);
    `,
        )
    if (lit) {
      s.uniforms.lampPower = lampPower
      s.vertexShader =
        'attribute float lighting; varying float publicLight;\n' +
        s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npublicLight=lighting;')
      s.fragmentShader =
        'uniform float lampPower; varying float publicLight;\n' +
        s.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lampPower*publicLight*diffuseColor.rgb*vec3(1.62,1.27,.84);',
        )
    }
  }
  return mat
}
export const roadMat = streetMaterial(false)
const trackMat = streetMaterial(true),
  litStreet = streetMaterial(false, true)
const guardMetal = solid(0x98a1a5, 0.52, 0.54),
  guardLips = solid(0xd2d6d5, 0.41, 0.61)
type Row = { centre: T.Vector3; side: T.Vector3; elevation: number[]; along: number }
class Ribbon {
  xyz: number[] = []
  uv: number[] = []
  width: number[] = []
  indices: number[] = []
  add(
    a: Row,
    b: Row,
    w: number,
    oneway = false,
    lanes = 0,
    sharedMargin = false,
    ground?: Ground,
    base?: T.Vector3,
  ) {
    const index = this.xyz.length / 3
    const cross = [-w - 0.66, -w, 0, w, w + 0.66]
    for (const p of [a, b]) {
      for (let i = 0; i < cross.length; i++) {
        let x = cross[i],
          y = p.elevation[i]
        if (ground && base && (i === 0 || i === 4)) {
          const sign = Math.sign(x),
            lip = roadLip(p, w, sign, base, ground)
          x = sign * lip.width
          y = lip.y
        }
        const edge = p.centre.clone().addScaledVector(p.side, x)
        this.xyz.push(edge.x, y, edge.z)
        this.uv.push(x / 4, p.along / 4)
        this.width.push(
          oneway ? -w : w,
          (sharedMargin ? 16 : 0) + (lanes && lanes * 2.1 <= w * 2 + 0.45 ? lanes + 1 : 1),
        )
      }
    }
    for (let i = index; i < index + 4; i++) this.indices.push(i, i + 1, i + 5, i + 5, i + 1, i + 6)
  }
  finish(root: T.Group, mat: T.Material, lights?: StreetLights) {
    if (!this.indices.length) return
    const lighting = lights?.lighting(this.xyz)
    const mesh = surface(root, this.xyz, this.uv, this.indices, lighting ? litStreet : mat)
    if (lighting) mesh.geometry.setAttribute('lighting', lighting)
    mesh.geometry.setAttribute('halfSpan', new T.Float32BufferAttribute(this.width, 2))
    return mesh
  }
}
// Retaining walls and safety barriers use vertical UVs in real metres.
// Do not stretch the asphalt texture down exposed embankments.
class Walls {
  private xyz: number[] = []
  private uv: number[] = []
  private indices: number[] = []
  add(a: T.Vector3, b: T.Vector3, da: number, db: number, u: number, w: number, above = false) {
    const i = this.xyz.length / 3
    const low = above ? -0.22 : 0,
      ah = above ? da : -da,
      bh = above ? db : -db
    this.xyz.push(a.x, a.y + low, a.z, a.x, a.y + ah, a.z, b.x, b.y + low, b.z, b.x, b.y + bh, b.z)
    this.uv.push(u * 0.37, low * 0.4, u * 0.37, ah * 0.4, w * 0.37, low * 0.4, w * 0.37, bh * 0.4)
    this.indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3)
  }
  finish(root: T.Group) {
    if (!this.indices.length) return
    surface(root, this.xyz, this.uv, this.indices, surfaces.formwork)
  }
}
export class Streets {
  private wall = new Walls()
  private road = new Ribbon()
  private rail = new Ribbon()
  private elevated = new Ribbon()
  readonly lights: StreetLights
  private trackside: Trackside
  constructor(
    private batch: Batch,
    private ground: Ground,
  ) {
    this.lights = new StreetLights(batch, ground)
    this.trackside = new Trackside(batch, ground)
  }
  private tracks(a: Row, b: Row, close: boolean) {
    for (const d of [-0.7175, 0.7175]) {
      const p = a.centre.clone().addScaledVector(a.side, d).add(v(0, 0.098))
      const q = b.centre.clone().addScaledVector(b.side, d).add(v(0, 0.098))
      this.batch.beam(0x605951, p, q, 0.099, 0.162)
      if (close) this.batch.beam(0x989692, p.add(v(0, 0.084)), q.add(v(0, 0.084)), 0.082, 0.021)
    }
  }
  deck(
    a: T.Vector3,
    b: T.Vector3,
    left: T.Vector3,
    right: T.Vector3,
    w: number,
    offset: number,
    len: number,
    rail: boolean,
    oneway: boolean,
    dist: number,
    info?: StreetInfo,
  ) {
    const row = (centre: T.Vector3, side: T.Vector3, along: number) => {
      const h = centre.y
      return { centre, side, along, elevation: [h - 0.23, h, h + 0.018, h, h - 0.23] }
    }
    const start = row(a, left, offset),
      end = row(b, right, offset + len)
    const path = rail ? this.rail : this.road
    path.add(start, end, w * 0.5 - 0.36, oneway, info?.[3])
    if (!rail && dist < 368) this.lights.edge(start, end, w * 0.5 - 0.36, true, info)
    if (!rail && dist < 369)
      this.ground.drives.add(info, w * 0.5 - 0.36, start, end, this.ground, this.batch.root.position)
    if (rail && dist < 315) this.tracks(start, end, dist < 150)
  }
  draw(bed: RoadBed) {
    const { road, half: w, start: prev, end: row, over } = bed
    const rail = road[1] < 0,
      oneway = !!road[5],
      info = road[6]
    const base = this.batch.root.position
    const dist = row.centre.length()
    const grid = rail ? this.rail : over ? this.elevated : this.road
    const chainage =
      info?.[0] === junction.road
        ? this.ground.near(row.centre.x + base.x, row.centre.z + base.z).closest?.station
        : undefined
    const sharedMargin = chainage != null && chainage >= junction.start && chainage <= junction.end + 2
    grid.add(prev, row, w, oneway, info?.[3], sharedMargin, over || rail ? undefined : this.ground, base)
    if (!rail && dist < 365) this.lights.edge(prev, row, w, !!over, info)
    if (!rail && dist < 365) this.ground.drives.add(info, w, prev, row, this.ground, base)
    if (rail && dist < 225) {
      this.tracks(prev, row, dist < 98)
      this.trackside.add(bed, dist)
    }
    if (over) {
      const a = prev.centre,
        b = row.centre
      // The underside is above the path. Never generate solid vertical
      // retaining walls through an underpass or raise the DEM to deck level.
      this.ground.overhead(a, b, w + 0.56, base, 0.89)
      this.ground.drives.deck(a, b, w + 0.34)
      this.batch.beam(
        surfaces.formwork,
        a.clone().add(v(0, -0.412)),
        b.clone().add(v(0, -0.412)),
        w * (prev.side.length() + row.side.length()) + 0.36,
        0.713,
      )
      for (const dir of [-1, 1]) {
        const x = a.clone().addScaledVector(prev.side, w * dir)
        const y = b.clone().addScaledVector(row.side, w * dir)
        this.batch.beam(0x828e99, x.clone().add(v(0, -0.42)), y.clone().add(v(0, -0.42)), 0.34, 0.85)
        this.batch.beam(0x9c9e99, x.clone().add(v(0, 0.34)), y.clone().add(v(0, 0.34)), 0.31, 0.82)
        this.batch.beam(guardLips, x.clone().add(v(0, 0.82)), y.clone().add(v(0, 0.82)), 0.33, 0.083)
      }
      return
    }
    this.ground.connections.street(
      prev.centre.x + base.x,
      prev.centre.z + base.z,
      row.centre.x + base.x,
      row.centre.z + base.z,
      w,
    )
    for (const side of [-1, 1]) {
      const edge = side < 0 ? 1 : 3
      const at = (r: Row) => {
        const p = r.centre.clone().addScaledVector(r.side, side * (w + 0.12))
        p.y = r.elevation[edge] - 0.037
        const floor = this.ground.onMesh(p.x + base.x, p.z + base.z) - base.y
        return { p, depth: Math.max(0.37, p.y - floor + 0.31) }
      }
      const a = at(prev),
        b = at(row)
      if (a.depth > 0.47 || b.depth > 0.47) {
        this.wall.add(a.p, b.p, a.depth, b.depth, prev.along, row.along)
      }
      if (
        rail ||
        dist > 208 ||
        !info ||
        !['trunk', 'motorway'].includes(info[2]) ||
        Math.min(w, info[3] || 3) < 1.9
      )
        continue
      const mid = a.p.clone().lerp(b.p, 0.5)
      const near = this.ground.near(mid.x + base.x, mid.z + base.z)
      if (side === 1 && chainage != null && chainage >= junction.start - 9 && chainage < junction.stop + 9)
        continue
      if (near.closest && near.distance < this.ground.route.half(near.closest.station) + 2.1) continue
      if (info[2] === 'motorway' && side < 0) {
        // Short retaining parapet on the median side only.
        this.wall.add(a.p, b.p, 0.83, 0.83, prev.along, row.along, true)
        this.batch.beam(0xc6c6bf, a.p.clone().add(v(0, 0.83)), b.p.clone().add(v(0, 0.83)), 0.28, 0.09)
      } else {
        const p = a.p.clone().add(v(0, 0.627)),
          q = b.p.clone().add(v(0, 0.627))
        this.batch.beam(guardMetal, p, q, 0.087, 0.239)
        if (dist < 86)
          for (const h of [-0.082, 0.079]) {
            this.batch.beam(guardLips, p.clone().add(v(0, h)), q.clone().add(v(0, h)), 0.138, 0.052)
          }
        for (let index = Math.ceil(prev.along / 4); index * 4 < row.along; index++) {
          const k = (index * 4 - prev.along) / (row.along - prev.along)
          const pt = a.p.clone().lerp(b.p, k)
          const depth = lerp(a.depth, b.depth, k)
          this.batch.bar(
            guardMetal,
            pt.clone().add(v(0, -Math.min(0.34, depth))),
            pt.clone().add(v(0, 0.76)),
            0.087,
            true,
          )
          if (index % 3 === 0 && dist < 111) {
            const yaw = Math.atan2(b.p.x - a.p.x, b.p.z - a.p.z)
            this.batch.box(0x484746, pt.clone().add(v(0, 0.832)), 0.092, 0.147, 0.036, yaw)
            this.batch.box(0xecc777, pt.clone().add(v(0, 0.846)), 0.075, 0.078, 0.046, yaw)
          }
        }
      }
    }
  }
  finish() {
    this.wall.finish(this.batch.root)
    this.ground.drives.finish()
    this.lights.finish(this.road.xyz, this.elevated.xyz, this.rail.xyz)
    this.road.finish(this.batch.root, roadMat, this.lights)
    const deck = this.elevated.finish(this.batch.root, roadMat, this.lights)
    if (deck) deck.name = '교량 접속부 상판'
    this.rail.finish(this.batch.root, trackMat)
  }
}
