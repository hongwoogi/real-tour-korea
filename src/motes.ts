import { sunOcclusion } from './atmosphere'
import * as T from 'three'
import { random } from './route'
import type { Daylight } from './light'
import { compact } from './budget'

// A fixed volume of wind-blown seeds and leaf fragments. World-space positions
// repeat on a 32 m period, an exact divisor of the 512 m floating-origin shift.
// The CPU never advances, sorts or allocates individual particles.
export class Motes extends T.Points<T.BufferGeometry, T.ShaderMaterial> {
  constructor(lights: Daylight) {
    const count = compact ? 88 : 224,
      seed = random(48571)
    const vertices = new Float32Array(count * 3),
      a = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      vertices.set([32 * seed(), seed(), 32 * seed()], i * 3)
      a.set([seed(), seed(), seed()], i * 3)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(vertices, 3))
    g.setAttribute('variation', new T.BufferAttribute(a, 3))
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        ...lights.surfaceSun.uniforms,
        seconds: { value: 0 },
        height: { value: 0 },
        pixels: { value: 1 },
        sun: lights.uniforms.sunDir,
        sunlight: lights.uniforms.sunlight,
      },
      vertexShader:
        sunOcclusion +
        `
        attribute vec3 variation;
        uniform float seconds;
        uniform float height;
        uniform float pixels;
        uniform vec3 sun;
        uniform vec3 sunlight;
        varying vec4 tint;
        varying vec4 flutter;
        void main(){
          float t=seconds,phase=6.2831853*variation.y;
          float leaf=step(.904,variation.x);
          float drift=.72+.36*variation.y;
          float gust=sin(t*.83+phase)+.26*sin(t*1.7+phase);
          vec2 wind=vec2(.47,.147)*t*drift+vec2(gust,-.24*cos(phase+1.35*t));
          vec2 delta=mod(position.xz+wind-cameraPosition.xz+16.,32.)-16.;
          float life=fract(position.y-t*mix(.016,.099,leaf)*drift);
          float h=life*6.3+.16*gust+.38*leaf*cos(1.9*t+phase);
          vec3 centre=vec3(cameraPosition.x+delta.x,height+h,cameraPosition.z+delta.y);
          vec4 view=modelViewMatrix*vec4(centre,1.);
          gl_Position=projectionMatrix*view;
          float d=length(cameraPosition-centre);
          float alpha=smoothstep(.8,2.6,d)*(1.-smoothstep(10.,15.9,d));
          alpha*=smoothstep(.1,.66,h)*(1.-smoothstep(.8,1.,life));
          float forward=pow(max(dot(normalize(centre-cameraPosition),sun),.0),6.);
          float angle=phase+t*(.78+1.7*variation.z);
          float size=mix(.007+.016*variation.z,.063+.042*variation.z,leaf);
          float diameter=size*pixels/max(-view.z,.1);
          gl_PointSize=clamp(diameter,1.3,36.);
          alpha*=min(1.,diameter*.8)*mix(.39+.47*forward,.74,leaf);
          vec3 colour=mix(vec3(.44,.41,.32),vec3(.19,.105,.036),leaf);
          float light=directSun(centre);
          tint=vec4(colour*(.48+sunlight*light*(.15+.71*forward)),alpha*mix(.26,1.,light));
          flutter=vec4(cos(angle),sin(angle),leaf,.39+.54*abs(cos(t*3.1+phase)));
        }`,
      fragmentShader: `
        varying vec4 tint;
        varying vec4 flutter;
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          vec2 q=mat2(flutter.x,-flutter.y,flutter.y,flutter.x)*p;
          float scale=mix(.84,.63*flutter.w,flutter.z);
          q.y/=scale;
          float blade=length(q)+.33*flutter.z*abs(q.x*q.y);
          float coverage=1.-smoothstep(mix(.14,.75,flutter.z),1.,blade);
          if(coverage*tint.a<.018)discard;
          vec3 col=tint.rgb*(1.+flutter.z*(.38*smoothstep(-.04,.04,q.y)+.26*exp(-18.*abs(q.y))));
          gl_FragColor=vec4(col,tint.a*coverage);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    mat.onBeforeRender = lights.surfaceSun.refresh
    super(g, mat)
    this.frustumCulled = false
    this.renderOrder = 4
  }
  update(t: number, level: number, px: number, high: boolean, hidden: boolean) {
    this.visible = !hidden
    if (hidden) return
    const u = this.material.uniforms
    u.seconds.value = t
    u.height.value = level
    u.pixels.value = px
    this.geometry.setDrawRange(0, high ? (compact ? 88 : 224) : compact ? 60 : 116)
  }
}
