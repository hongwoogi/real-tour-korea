import { sunOcclusion } from './atmosphere'
import * as T from 'three'
import { PlanarMirror } from './reflection'
import { Daylight, skyFunctions } from './light'
import { variationTexture } from './assets'
import { type Ground } from './terrain'

// Stable, filtered capillary ripples. Sun glitter depends on the half-vector,
// and low grazing angles receive a larger Fresnel sky reflection.
export function sea(scene: T.Scene, lighting: Daylight) {
  const waves = new T.ShaderMaterial({
    uniforms: {
      ...lighting.uniforms,
      ...lighting.surfaceSun.uniforms,
      noiseMap: { value: variationTexture },
      seconds: { value: 0 },
      mist: { value: (scene.fog as T.FogExp2).color },
      tideOffset: { value: new T.Vector2() },
      planar: { value: null },
      waterSlice: new T.Uniform(1),
      reflectedVP: { value: new T.Matrix4() },
      waterline: { value: -1e6 },
    },
    vertexShader: `varying vec3 world; varying float depth; attribute float bank;
    uniform mat4 reflectedVP;
    varying vec4 proj;
    void main(){
      world=(modelMatrix*vec4(position,1.)).xyz;
      depth=-bank/21.;
      proj=reflectedVP*vec4(world,1.);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:
      sunOcclusion +
      skyFunctions +
      `
    varying vec3 world;varying float depth;
    uniform float seconds;
    uniform vec2 tideOffset;
    uniform sampler2D noiseMap;
    uniform sampler2D planar;
    uniform float waterline,waterSlice,airDensity,rainAmount;
    varying vec4 proj;
    uniform vec3 mist;
    vec2 noise(vec2 p){
      return vec2(texture2D(noiseMap,p).r,texture2D(noiseMap,p+vec2(.38,.53)).r)-.5;
    }
    void main(){
      vec3 ray=world-cameraPosition;
      float dist=length(ray);
      vec3 v=-normalize(ray);
      vec2 p=world.xz/256.+tideOffset;
      float t=seconds*.001;
      vec2 s=noise(p*vec2(.43,1.21)+t*vec2(.12,.93))*.093
        +noise(p*vec2(1.09,3.1)-vec2(1.62,-1.1)*t)*.123
        +noise(p*vec2(3.8,6.)+vec2(1.03,1.3)*t)*.121
        +noise(p*vec2(9.2,16.)+t*3.17)*.078;
      s*=.81;
      if(rainAmount>.001)s+=noise(p*22.+vec2(3.2,33.)*t)*.18*rainAmount;
      vec3 n=normalize(vec3(s.x,1.,s.y));
      vec3 r=reflect(-v,n);
      float facing=max(0.,dot(v,n));
      float f=.021+.979*pow(1.-facing,5.);
      vec3 sky=skyRadiance(normalize(vec3(r.x,abs(r.y)+.07,r.z)));
      float shadow=mix(directSun(world),1.,smoothstep(85.,152.,dist));
      float shallow=1.-smoothstep(.1,5.,depth);
      vec3 bed=mix(vec3(.039,.143,.134),vec3(.168,.172,.094),shallow);
      bed*=.43+.57*shadow;
      bed*=1.+shallow*.37*noise(p*2.+s*.0015).x;
      vec2 uv=proj.xy/max(.0001,proj.w)*.5+.5;
      vec2 fade=smoothstep(vec2(0.),vec2(.039),min(uv,1.-uv));
      float validity=fade.x*fade.y*(1.-smoothstep(.65,3.,abs(world.y-waterline)));
      vec2 warp=s*vec2(.129,.21)*mix(1.,.26,smoothstep(36.,330.,dist));
      vec2 coord=uv+warp;
      validity*=1.-smoothstep(waterSlice-.028,waterSlice,coord.y);
      vec3 mirror=texture2D(planar,vec2(coord.x,coord.y/waterSlice)).rgb;
      vec3 reflected=mix(sky,mirror,validity);
      vec3 water=mix(bed*brightness,reflected*vec3(.57,.72,.76),.16+.82*f);
      float spec=pow(max(dot(n,normalize(v+sunDir)),0.),1560.);
      water+=sunlight*spec*4.*shadow;
      vec3 col=mix(water,mist,1.-exp(-dist*airDensity));
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  waves.onBeforeRender = lighting.surfaceSun.refresh
  return waves
}

// One off-screen view of the opposite bank for the surface currently visible.
// The clip plane removes submerged terrain that would mask the reflection.
export class BankReflection {
  private mirror: PlanarMirror
  private last = -1e6
  private lastWet = -1e6
  private eye = new T.Vector3(1e6, 0, 0)
  private facing = new T.Vector3()
  private oldSky?: T.Texture | null
  private oldAspect = 0
  constructor(
    private scene: T.Scene,
    renderer: T.WebGLRenderer,
    private waves: T.ShaderMaterial,
  ) {
    this.mirror = new PlanarMirror(scene, renderer, 2)
    waves.uniforms.waterSlice = this.mirror.fraction
    waves.uniforms.reflectedVP.value = this.mirror.projection
  }
  include(group: T.Group) {
    group.traverse((o) => {
      if (o instanceof T.Mesh && !o.userData.detail && o.material !== this.waves) o.layers.enable(2)
    })
  }
  reflect(camera: T.PerspectiveCamera, ground: Ground, t: number, on: boolean, shift: T.Vector3) {
    const u = this.waves.uniforms,
      scene = this.scene
    // The noise texture repeats every 100 UV units for all four wave
    // frequencies. Carry the phase across 512 m floating-origin changes.
    u.tideOffset.value.set((-shift.x % 25600) / 256, (-shift.z % 25600) / 256)
    if (!on) {
      u.waterline.value = -1e6
      this.last = -1e6
      u.planar.value = null
      this.mirror.release()
      return
    }
    const eye = camera.position,
      dir = camera.getWorldDirection(new T.Vector3())
    const dist = eye.distanceTo(this.eye),
      turn = 1 - dir.dot(this.facing)
    if (
      this.oldSky === scene.environment &&
      camera.aspect === this.oldAspect &&
      turn < 0.0004 &&
      dist < 1.6 &&
      t - this.last < (dist < 0.08 ? 0.72 : 0.079)
    )
      return
    this.last = t
    this.eye.copy(eye)
    this.facing.copy(dir)
    this.oldSky = scene.environment
    this.oldAspect = camera.aspect
    let level: number | undefined
    const width = camera.aspect * Math.tan((camera.fov * Math.PI) / 360)
    const across = new T.Vector3(-dir.z, 0, dir.x).normalize()
    for (const d of [9, 18, 32, 49, 72, 109, 174, 255, 397, 620]) {
      for (const dx of [0, 0.42, -0.42, 0.81, -0.81, 1, -1]) {
        const x = eye.x - shift.x + (dir.x + across.x * dx * width) * d
        const z = eye.z - shift.z + (dir.z + across.z * dx * width) * d
        const pond = ground.basins.at(x, z)
        if (pond !== undefined && pond < eye.y - 0.05) {
          level = pond
          break
        }
        const s = ground.route.atlas.sample(x, z)
        if (s.bank < 0) {
          const q = ground.point(x, z)
          if (q.level < eye.y - 0.05) {
            level = q.level
            break
          }
        }
      }
      if (level !== undefined) break
    }
    if (level === undefined) {
      u.waterline.value = -1e6
      if (t - this.lastWet > 2.5 || dist > 90) {
        u.planar.value = null
        this.mirror.release()
      }
      return
    }
    this.lastWet = t
    u.waterline.value = level
    u.planar.value = this.mirror.target.texture
    this.mirror.render(camera, new T.Plane(new T.Vector3(0, 1, 0), -level + 0.04), 0.51)
  }
}
