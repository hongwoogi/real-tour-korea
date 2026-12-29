import * as T from 'three'
import { type Route, clamp } from './route'
import { coveredLimits, crossSection } from './bore'

// Toggling a PointLight changes NUM_POINT_LIGHTS for every material in
// the scene. Keep a bounded uniform array instead, in the same rebased
// world space as the road and the reflected view. Skip all work in sun.
const slots = 4
const count = new T.Uniform(0)
const sources = new T.Uniform(Array.from({ length: slots }, () => new T.Vector3()))
const colour = new T.Uniform(Array.from({ length: slots }, () => new T.Color()))
export function localLampResponse(shader: T.WebGLProgramParametersWithUniforms) {
  shader.uniforms.boreCount = count
  shader.uniforms.boreOrigin = sources
  shader.uniforms.boreEnergy = colour
  shader.fragmentShader =
    `
    uniform int boreCount;
    uniform vec3 boreOrigin[${slots}];
    uniform vec3 boreEnergy[${slots}];
  ` +
    shader.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      `
    #include <lights_fragment_begin>
    #ifdef RE_Direct
      for(int lampIndex=0;lampIndex<boreCount;lampIndex++){
        vec3 fromSurface=(viewMatrix*vec4(boreOrigin[lampIndex],1.)).xyz-geometryPosition;
        float dist2=dot(fromSurface,fromSurface);
        if(dist2>=169.)continue;
        float d=sqrt(dist2);
        IncidentLight bulb;
        bulb.direction=fromSurface/max(.0001,d);
        bulb.color=boreEnergy[lampIndex]*getDistanceAttenuation(d,13.,2.);
        bulb.visible=true;
        RE_Direct(bulb,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
      }
    #endif
  `,
    )
}
export function tunnelLights(route: Route, m: number, origin: T.Vector3) {
  const first = Math.floor(m / 8) * 8 - 8
  count.value = 0
  for (let k = 0; k < slots; k++) {
    const s = first + k * 8
    const link = route.link(s)
    if (link.structure !== 2) continue
    const cover = coveredLimits(route, link)
    if (s < cover.start || s > cover.end) continue
    const frame = route.frame(s)
    const { height, width } = crossSection(route, s, frame, cover.shared)
    const fade = clamp((16 - Math.abs(m - s)) / 5)
    if (!fade) continue
    const i = count.value++
    if (link.name === '봉안터널') {
      const side = s % 16 === 0 ? 1 : -1
      sources.value[i].copy(frame.offset(side * (width - 0.35), 2.21)).add(origin)
      colour.value[i].setHex(side === 1 ? 0xffd286 : 0xffdfb4).multiplyScalar(18 * fade)
    } else {
      const shared = !!cover.shared
      sources.value[i].copy(frame.offset(shared ? -1.82 : 0, height - (shared ? 0.91 : 0.31))).add(origin)
      colour.value[i].setHex(shared ? 0xe9f3ff : 0xffe7c9).multiplyScalar((shared ? 53 : 30) * fade)
    }
  }
}
