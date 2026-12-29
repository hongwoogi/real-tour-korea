import { atmosphere } from './weather'
import * as T from 'three'
import { PlanarMirror } from './reflection'
import { type Frame } from './route'

const wetSurface = {
  rainRate: atmosphere.rainAmount,
  rainClock: atmosphere.travelTime,
  dampness: new T.Uniform(0),
  roadMirror: new T.Uniform<T.Texture | null>(null),
  roadProjection: new T.Uniform(new T.Matrix4()),
  roadSlice: new T.Uniform(1),
  roadLevel: new T.Uniform(new T.Vector4()),
}

// Rain fills the low spots first. Preserve the scanned normal map and the
// aggregate on damp areas, then flatten the air/water interface of a puddle.
export function waterFilm(shader: T.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, wetSurface)
  shader.vertexShader =
    'attribute float rainCover; varying float covered; varying vec3 pavementPoint;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `
    #include <project_vertex>
    vec4 paved=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      paved=instanceMatrix*paved;
    #endif
    pavementPoint=(modelMatrix*paved).xyz;
    covered=rainCover;
  `,
    )
  shader.fragmentShader =
    `
    varying vec3 pavementPoint;
    varying float covered;
    uniform float dampness,roadSlice,rainRate,rainClock;
    // Short expanding capillary rings on exposed pools. Timed in the
    // same reference as the airborne drops, independent of frame count.
    vec2 ripple(vec2 uv,float tick){
      vec2 area=floor(uv);
      vec2 h=fract(area*vec2(.119,.071));
      h=fract((h+dot(h,h.yx+19.19))*vec2(12.154,33.15));
      float age=fract(tick+h.x*7.2+h.y);
      vec2 delta=fract(uv)-.27-.46*h;
      float radius=length(delta);
      float ring=radius-age*.27;
      float wave=sin(ring*91.)*(1.-smoothstep(.0,.094,abs(ring)));
      return wave*(1.-age)*delta/max(radius,.004);
    }

    uniform sampler2D roadMirror;
    uniform mat4 roadProjection;
    uniform vec4 roadLevel;
  ` + shader.fragmentShader
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <normal_fragment_maps>',
      `
    #include <normal_fragment_maps>
    float pool=0.;
    float rain=1.-smoothstep(.02,.93,covered);
    vec2 ridges=vec2(0.);
    if(dampness>.01&&rain>.001){
      vec2 xz=pavementPoint.xz/256.;
      float patches=texture2D(grainMap,xz*.5).r;
      float pebbles=texture2D(grainMap,xz*2.5).r;
      float grains=texture2D(grainMap,xz*13.).r;
      float depth=.53*patches+.26*pebbles+.12*grains+.09*fine;
      vec3 groundNormal=normalize(nonPerturbedNormal*mat3(viewMatrix));
      float grade=length(groundNormal.xz);
      float drainage=smoothstep(.013,.065,grade);
      depth+=.074*rainRate;
      float film=smoothstep(.25,.75,depth)*(1.-.48*drainage);
      pool=smoothstep(.568,.651,depth-.089*drainage)*(1.-drainage)*rain;
      ridges=(normal.xz-nonPerturbedNormal.xz)*vec2(.076,.131);
      normal=normalize(mix(normal,nonPerturbedNormal,pool*.94));
      roughnessFactor=mix(roughnessFactor,mix(roughnessFactor*.826,.116,.568*film+.432*pool),rain);
      diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.72,.714,.71),vec3(.31,.335,.384),film),rain);
    }
  `,
    )
    .replace(
      '#include <opaque_fragment>',
      `
    if(dampness>1.5&&rain>.001){
      vec4 q=roadProjection*vec4(pavementPoint,1.);
      vec2 uvDrop=q.xy/max(.01,q.w)*.5+.5;
      vec2 edge=smoothstep(vec2(.0),vec2(.059),min(uvDrop,1.-uvDrop));
      float elevation=abs(dot(roadLevel,vec4(pavementPoint,1.)));
      float weight=edge.x*edge.y*(1.-smoothstep(.065,.53,elevation))*(1.-smoothstep(21.,53.,vFogDepth));
      float cosNV=saturate(dot(normalize(vViewPosition),normal));
      float f=.022+.978*pow(1.-cosNV,5.);
      vec2 distortion=mix(1.,.052,pool)*ridges+.00094*vec2(pits-.5,fine-.5);
      if(rainRate>.01&&pool>.01&&vFogDepth<18.){
        vec2 p=pavementPoint.xz*3.;
        vec2 wave=ripple(p,rainClock*2.4)+ripple(p*1.63+.46,rainClock*2.83);
        distortion+=wave*pool*.011*rainRate*(1.-smoothstep(6.,18.,vFogDepth));
      }
      vec2 sampleDrop=uvDrop+distortion;
      weight*=1.-smoothstep(roadSlice-.032,roadSlice,sampleDrop.y);
      vec3 reflected=textureLod(roadMirror,vec2(sampleDrop.x,sampleDrop.y/roadSlice),mix(3.3,.62,pool)).rgb;
      float mask=weight*rain*mix(.104,.982,pool);
      // Replace the sky-only specular with the local reflected scene.
      outgoingLight=mix(outgoingLight,
        totalDiffuse*(1.-f)+reflectedLight.directSpecular+reflected*f,mask);
    }
    #include <opaque_fragment>
  `,
    )
}

export class Pavement {
  private mirror: PlanarMirror
  private anchor = new T.Vector3(0, -1e5)
  private forward = new T.Vector3()
  private last = -1e6
  private lit?: T.Texture | null
  enabled = false
  constructor(
    private scene: T.Scene,
    renderer: T.WebGLRenderer,
  ) {
    this.mirror = new PlanarMirror(scene, renderer, 3, true)
    wetSurface.roadSlice = this.mirror.fraction
    wetSurface.roadProjection.value = this.mirror.projection
  }
  include(group: T.Object3D) {
    group.traverse((obj) => {
      if (!(obj instanceof T.Mesh) || obj.userData.detail) return
      const mat = obj.material
      if (mat.userData?.puddle || (mat.isShaderMaterial && mat.uniforms.planar)) return
      obj.layers.enable(3)
    })
  }
  update(camera: T.PerspectiveCamera, f: Frame, t: number, high: boolean, shift: T.Vector3, inside: boolean) {
    wetSurface.dampness.value = !this.enabled || inside ? 0 : high ? 2 : 1
    if (wetSurface.dampness.value <= 1) {
      this.last = -1e6
      if (!high || !this.enabled) {
        wetSurface.roadMirror.value = null
        this.mirror.release()
      }
      return
    }
    wetSurface.roadMirror.value = this.mirror.target.texture
    const eye = camera.position,
      dir = camera.getWorldDirection(new T.Vector3())
    const dist = this.anchor.distanceTo(eye)
    if (
      this.lit === this.scene.environment &&
      dist < 0.65 &&
      this.forward.dot(dir) > 0.99989 &&
      t - this.last < (dist < 0.025 ? 0.19 : 0.045)
    )
      return
    this.anchor.copy(eye)
    this.forward.copy(dir)
    this.lit = this.scene.environment
    this.last = t
    const n = f.right.clone().cross(f.f).normalize()
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(n, f.p.clone().add(shift))
    wetSurface.roadLevel.value.set(n.x, n.y, n.z, plane.constant)
    plane.constant -= 0.024
    this.mirror.render(camera, plane, 0.48)
  }
}
