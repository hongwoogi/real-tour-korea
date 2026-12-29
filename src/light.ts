import { distanceFilter } from './focus'
import { fogLimit, atmosphere, deposition, weatherProfiles, type Condition } from './weather'
import { localLampResponse } from './tunnel-lights'
import { lampPower } from './lamp-survey'
import { animatePlant, plantDepth, leafLight, trimForeground } from './foliage'
import { animateReeds } from './reeds'
import * as T from 'three'
import { compressedSky } from './assets'
import { assetBase } from './budget'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { CSM } from 'three/addons/csm/CSM.js'
import type { EffectComposer } from 'postprocessing'
import solar from './sky-data.json'
import { v } from './geometry'
import { sampleDepth, SurfaceSun } from './atmosphere'

const skyPresets = {
  afternoon: {
    title: '오후',
    sun: 251,
    color: 0xffedd1,
    strength: 6.84,
    sky: 0.365,
    ambient: 1.01,
    haze: 0.00074,
    fog: 0xb5c8dc,
  },
  day: {
    title: '한낮',
    sun: 203,
    color: 0xfff1dd,
    strength: 6.1,
    sky: 0.435,
    ambient: 0.99,
    haze: 0.00058,
    fog: 0xb1ccdf,
  },
  morning: {
    title: '아침',
    sun: 89,
    color: 0xffd394,
    strength: 7.5,
    sky: 0.51,
    ambient: 0.91,
    haze: 0.00086,
    fog: 0xc1cfdc,
  },
  golden: {
    title: '늦은 오후',
    sun: 246,
    color: 0xffc68a,
    strength: 8.4,
    sky: 0.52,
    ambient: 0.83,
    haze: 0.00088,
    fog: 0xcac7c8,
  },
  dusk: {
    title: '해 질 녘',
    sun: 272,
    color: 0xffac70,
    strength: 5.1,
    sky: 0.39,
    ambient: 0.64,
    haze: 0.00103,
    fog: 0xcfb6a7,
  },
}
export type Weather = keyof typeof skyPresets
export const times = Object.keys(skyPresets) as Weather[]
export const lightLabel = (name: Weather) => skyPresets[name].title

export const skyFunctions = `
  uniform sampler2D skyLog;
  uniform float azimuth;
  uniform float brightness;
  uniform vec3 skyTint,skyMist;
  uniform float skyVeil;
  uniform vec3 sunDir;
  uniform vec3 sunlight;
  vec3 skyRadiance(vec3 d) {
    vec2 p=vec2(atan(d.z,d.x)*0.159154943+azimuth,asin(clamp(d.y,-1.,1.))*.63661977);
    vec3 hdr=(exp2(texture2D(skyLog,p).rgb*7.28571428)-1.)*.25;
    float skyBlue=smoothstep(.14,.54,(hdr.b-hdr.r)/max(.08,hdr.b));
    vec3 radiance=hdr*brightness*skyTint*mix(vec3(1.),vec3(.62,.81,1.044),skyBlue);
    float veil=skyVeil*mix(1.,.18,smoothstep(.03,.88,d.y));
    return mix(radiance,skyMist,veil);
  }`
const skyShader = new T.ShaderMaterial({
  side: T.BackSide,
  depthWrite: false,
  uniforms: {
    ...atmosphere,
    skyLog: { value: null },
    azimuth: { value: 0 },
    sunDir: { value: v() },
    sunlight: { value: new T.Color() },
    brightness: { value: 1 },
    baking: { value: false },
  },
  vertexShader: `varying vec3 dir;
    void main(){dir=position; vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);gl_Position=clip.xyww;}`,
  fragmentShader:
    skyFunctions +
    `
    varying vec3 dir;
    uniform bool baking;
    void main(){
      vec3 d=normalize(dir);
      vec3 c=skyRadiance(d);
      if(baking){
        // Remove the disk from the IBL. Its directional radiance is shadowed separately.
        c=min(c,vec3(2.5));
        c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.36);
        c=mix(vec3(.18,.165,.14),c,smoothstep(-.10,.16,d.y));
      }else{
        float angle=length(d-sunDir);
        float disk=1.-smoothstep(.0039,.0056,angle);
        c+=sunlight*(disk*3.8+.021/(.03+angle*angle*30.));
      }
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})

// A clear sky is much sharper in a curtain wall than in the specular
// convolution used for concrete. Reuse the active HDR sky, never a second
// scene capture. Derive a glazing mask from the blue-tinted window pixels.
function glassLight(
  shader: T.WebGLProgramParametersWithUniforms,
  style: 'gold' | 'blue' | 'window' | 'station' | 'booth',
) {
  for (const key of [
    'skyLog',
    'azimuth',
    'brightness',
    'sunDir',
    'sunlight',
    'skyTint',
    'skyMist',
    'skyVeil',
  ] as const)
    shader.uniforms[key] = skyShader.uniforms[key]
  if (style === 'booth') {
    // Street-level, uncoated glazing. Sample the live sky and let the
    // renderer blend it over what's actually inside the transparent box.
    shader.fragmentShader =
      skyFunctions +
      '\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 ray = -normalize(vViewPosition);
      vec3 dir = normalize(reflect(ray, normal) * mat3(viewMatrix));
      float rim = pow(1. - clamp(dot(-ray,normal),0.,1.), 5.);
      vec3 sky = min(skyRadiance(dir),vec3(2.8));
      vec3 env = mix(vec3(.066,.071,.048), sky, smoothstep(-.035, .145, dir.y));
      outgoingLight = mix(outgoingLight, env + reflectedLight.directSpecular, .26 + .64*rim);
      diffuseColor.a = mix(diffuseColor.a, .92, rim);
      #include <opaque_fragment>
      `,
      )
    return
  }
  const station = style === 'station'
  if (station) {
    // No façade texture or render target. Align the glass panes with the
    // dimensions of each instanced, tapered window strip.
    shader.vertexShader =
      'varying vec2 vPanel;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 metres=vec2(length(instanceMatrix[2].xyz),length(instanceMatrix[1].xyz));
        vPanel=uv*max(vec2(1.),floor(metres/vec2(1.432,3.21)+.5));
      #else
        // Ruled curtain walls carry panel counts in their own UV coordinates.
        vPanel=uv;
      #endif
    `,
      )
    shader.fragmentShader = 'varying vec2 vPanel;\n' + shader.fragmentShader
  }
  const mask = station
    ? '1.'
    : style === 'window'
      ? 'smoothstep(.018,.068,sampledDiffuseColor.b-sampledDiffuseColor.r)'
      : style === 'gold'
        ? 'smoothstep(.041,.178,sampledDiffuseColor.r-sampledDiffuseColor.b)'
        : 'smoothstep(.028,.14,sampledDiffuseColor.b-sampledDiffuseColor.r)'
  const gold = style === 'gold'
  const divisions = style === 'window' ? 8 : 16
  shader.uniforms.officePower = lampPower
  shader.fragmentShader =
    skyFunctions +
    '\nuniform float officePower;\n' +
    shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      float glazed=${mask};
      vec2 part=${station ? 'vPanel' : 'vMapUv*' + divisions + '.'};
      vec2 grid=fract(part);
      vec2 cellId=floor(part);
      vec2 jitterKey=cellId${style === 'window' ? '+floor(vShell.w+.008)*.0197' : ''};
      vec2 jitter=fract(sin(vec2(dot(jitterKey,vec2(21.91,9.77)),dot(jitterKey,vec2(5.54,81.2))))*213.85)-.5;
      float facet=1.-smoothstep(.33,.98,max(fwidth(part.x),fwidth(part.y)));
      float soffit=(1.-smoothstep(.0,.095,1.-grid.y))*facet;
      diffuseColor.rgb*=1.-soffit*.26;
      ${style === 'window' ? 'diffuseColor.rgb*=mix(.43,1.,smoothstep(-.024,.051,vMapUv.y));' : ''}
    `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.175+.052*jitter.x*facet,glazed);
    `,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `
      #include <metalnessmap_fragment>
      metalnessFactor=mix(.04,${gold ? '.87' : '.28'},glazed);
    `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
      vec3 incident=-normalize(vViewPosition);
      vec3 reflected=reflect(incident,normal)*mat3(viewMatrix);
      // Small differences in neighbouring pane normals break up the reflection.
      reflected.xy+=.018*facet*glazed*(jitter+.38*(grid-.5));
      reflected=normalize(reflected);
      float grazing=pow(1.-clamp(dot(normal,-incident),0.,1.),5.);
      vec3 env=min(skyRadiance(reflected),vec3(3.8));
      env=mix(vec3(.084,.094,.083),env,smoothstep(-.06,.16,reflected.y));
      vec3 coating=${gold ? 'vec3(1.,.432,.094)' : 'vec3(.65,.836,.98)'};
      vec3 skyGlint=env*mix(coating,vec3(1.),grazing)*(.91+facet*jitter.x*.19);
      float spec=${gold ? '.54' : style === 'blue' ? '.34' : station ? '.29' : '.17'}+.35*grazing;
      outgoingLight=mix(outgoingLight,skyGlint+reflectedLight.directSpecular,glazed*spec);
      ${
        station
          ? `
        // A second plane a short distance behind each window. Its apparent
        // columns and hanging beams move with the eye and remain subtle
        // when the sky is reflected at grazing angles.
        vec3 ray=incident*mat3(viewMatrix);
        vec3 N=normal*mat3(viewMatrix);
        vec2 parallax=vec2(dot(ray.xz,vec2(-N.z,N.x)),ray.y)/max(.32,dot(-ray,N));
        vec2 inner=abs(fract(part*vec2(.25,.82)+parallax*vec2(.285,.51)+vec2(.112,.19))-.5);
        float frame=max(smoothstep(.476,.493,inner.x),smoothstep(.431,.464,inner.y));
        float depth=1.-smoothstep(.38,.55,inner.y);
        float reveal=(1.-grazing)*facet;
        vec3 indoor=vec3(.012,.025,.026)*(.84+.3*jitter.y);
        outgoingLight=mix(outgoingLight,indoor,reveal*(.23+.24*frame+.11*depth));
        outgoingLight*=1.+.25*facet*jitter.y;
        outgoingLight+=reveal*officePower*(1.-frame)*vec3(.21,.128,.058)*(.74+jitter.x*.21);
      `
          : style === 'window'
            ? ''
            : `
        // Integrate the apparent curtain-wall joint width over one fragment.
        vec2 spread=max(fwidth(part),vec2(.009));
        vec2 seam=abs(grid-.5);
        vec2 joint=smoothstep(vec2(.465,.405)-.5*spread,vec2(.465,.405)+.5*spread,seam);
        joint*=1.-smoothstep(vec2(.43),vec2(1.1),spread);
        float rib=max(joint.x*.71,joint.y);
        vec3 trim=${gold ? 'vec3(.46,.22,.064)' : 'vec3(.28,.386,.414)'};
        outgoingLight*=${gold ? 'vec3(.97,.778,.592)' : 'vec3(.81,.902,1.)'};
        outgoingLight*=1.+.26*facet*jitter.y;
        outgoingLight=mix(outgoingLight,outgoingLight*trim,rib*.68);
        vec2 room=vec2(floor(cellId.x*.25),cellId.y);
        float curtain=fract(sin(dot(room,vec2(1.883,7.116)))*6933.34);
        float offices=smoothstep(.797,.968,curtain+.046*jitter.y);
        outgoingLight+=officePower*glazed*(1.-rib)*facet*offices*vec3(.58,.364,.151);
      `
      }
      #include <opaque_fragment>
    `,
      )
}

// Subtle contrast adjustment after the filmic transfer, with highlight roll-off.
const grade = `
  void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
    vec3 c=max(vec3(0.),inputColor.rgb);
    float y=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(y),c,1.003);
    c=max(c,vec3(0.0));
    c=pow(c,vec3(1.052)) * 1.031;
    c*=1.-.27*dot(uv-.5,uv-.5);
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))))-.5;
    outputColor=vec4(c+grain*.007*sqrt(c),inputColor.a);
  }`

let buildEffects: typeof import('./high-effects').highEffects | undefined
export async function prepareHighEffects() {
  try {
    buildEffects ??= (await import('./high-effects')).highEffects
    return true
  } catch (error) {
    // A failed optional download should still allow a compact tour.
    console.warn('고화질 효과를 불러올 수 없어 기본 화질로 표시합니다.', error)
    return false
  }
}

// A single HDR target keeps the linear material programs identical across
// quality changes. Resolve thin lines and apply the same film response in
// one full-screen pass. No multisampled back buffer or separate AA targets.
class CompactPass {
  private depth = new T.DepthTexture(1, 1, T.UnsignedIntType)
  readonly target = new T.WebGLRenderTarget(1, 1, {
    type: T.UnsignedInt101111Type,
    format: T.RGBFormat,
    depthTexture: this.depth,
  })
  private clip = new T.Vector2()
  private pixel = new T.Vector2()
  private material = new T.ShaderMaterial({
    uniforms: {
      source: { value: this.target.texture },
      pixel: { value: this.pixel },
      clip: { value: this.clip },
      distanceSoftness: atmosphere.distanceSoftness,
      sourceDepth: { value: this.depth },
    },
    vertexShader: `varying vec2 tc;
      void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:
      grade +
      `
      uniform vec2 pixel;
      uniform sampler2D source;
      uniform highp sampler2D sourceDepth;
      uniform vec2 clip;
      float readDepth(vec2 p){return texture2D(sourceDepth,p).r;}
      float getViewZ(float depth){return (clip.x*clip.y)/((clip.y-clip.x)*depth-clip.y);}
      #define texelSize pixel
      #define inputBuffer source
      ${distanceFilter(true)}
      varying vec2 tc;
      vec3 colour(vec2 uv){return texture2D(source,uv).rgb;}
      // Use bounded intensity for edge detection, even at solar glints.
      float luma(vec3 rgb){
        float y=dot(rgb,vec3(.25,.625,.125));
        return y/(.31+y);
      }
      void main(){
        vec3 rgb=colour(tc);
        float mid=luma(rgb);
        vec2 dx=pixel*vec2(1.,0.),dy=pixel*vec2(0.,1.);
        float a=luma(colour(tc-dx)),b=luma(colour(tc+dx));
        float c=luma(colour(tc-dy)),d=luma(colour(tc+dy));
        float lo=min(mid,min(min(a,b),min(c,d)));
        float hi=max(mid,max(max(a,b),max(c,d)));
        float range=hi-lo;
        if(range>max(.039,hi*.15)){
          // Trace both ways along the local edge. Fall back to the
          // subpixel pair on high curvature and at crossing lines.
          vec2 along=vec2(d-c,a-b);
          along=along*pixel/max(.13,max(abs(along.x),abs(along.y)));
          vec3 inner=.5*(colour(tc-.43*along)+colour(tc+.43*along));
          vec3 outer=.5*(colour(tc-1.21*along)+colour(tc+1.21*along));
          vec3 wide=mix(inner,outer,.35);
          float y=luma(wide);
          float isolated=abs(mid-(a+b+c+d)*.25)/range;
          rgb=mix(rgb,y<lo||y>hi?inner:wide,.5+.43*smoothstep(.13,.47,isolated));
        }
        rgb=softenDistance(rgb,tc,-getViewZ(readDepth(tc)));
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        vec4 graded;
        mainImage(gl_FragColor,tc,graded);
        gl_FragColor=graded;
        #include <colorspace_fragment>
      }`,
    depthTest: false,
    depthWrite: false,
  })
  private screen = new FullScreenQuad(this.material)
  resize(renderer: T.WebGLRenderer) {
    renderer.getDrawingBufferSize(this.pixel)
    this.target.setSize(this.pixel.x, this.pixel.y)
    this.depth.image.width = this.pixel.x
    this.depth.image.height = this.pixel.y
    this.depth.needsUpdate = true
    this.pixel.set(1 / this.pixel.x, 1 / this.pixel.y)
  }
  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera) {
    this.clip.set(camera.near, camera.far)
    renderer.setRenderTarget(this.target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.toneMapping = T.ACESFilmicToneMapping
    this.screen.render(renderer)
    renderer.toneMapping = T.NoToneMapping
  }
  release() {
    this.target.dispose()
  }
}
export class Daylight {
  private csm: CSM
  readonly surfaceSun: SurfaceSun
  private composer?: EffectComposer
  private compactPass?: CompactPass

  private env?: T.WebGLRenderTarget
  private noon = new T.Mesh(new T.SphereGeometry(8, 36, 18), skyShader)
  private sky?: T.Texture
  private requested = 0
  private redraw = true
  private lastCamera = new T.Matrix4()
  private views: T.Matrix4[] = []
  private readonly sunDepth = new T.Uniform<T.DepthTexture[]>([])
  private readonly canFloat: boolean
  private readonly detailedShadows: boolean
  readonly uniforms = skyShader.uniforms
  high = true
  constructor(
    private scene: T.Scene,
    private camera: T.PerspectiveCamera,
    private renderer: T.WebGLRenderer,
    small: boolean,
    high: boolean,
  ) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    this.canFloat = renderer.extensions.has('EXT_color_buffer_float')
    this.detailedShadows = !small
    this.noon.frustumCulled = false
    this.noon.renderOrder = -10
    scene.add(this.noon)
    scene.fog = new T.FogExp2(0xdde3eb, 0.0011)
    this.csm = new CSM({
      camera,
      parent: scene,
      cascades: small ? 2 : 3,
      maxFar: small ? 65 : 140,
      lightMargin: 80,
      lightFar: 350,
      mode: 'custom',
      customSplitsCallback: (_n, _near, _far, out) => {
        if (small) out.push(0.24, 1)
        else out.push(0.109, 0.33, 1)
      },
      shadowMapSize: small ? 1024 : 2048,
      shadowBias: -0.000008,
    })
    this.surfaceSun = new SurfaceSun(this.csm)
    this.csm.fade = true
    this.csm.updateFrustums()
    this.csm.lights.forEach((sun, i) => {
      this.views.push(new T.Matrix4())
      sun.shadow.camera.userData.cascade = i
      sun.shadow.autoUpdate = false
      sun.shadow.normalBias = (small ? 0.013 : 0.008) * (1 + i * 1.28)
      sun.shadow.radius = 1.25
      // Sample WebGL2 DEPTH_COMPONENT24 directly. Keep just the R8 colour
      // attachment required by Three's shadow pass instead of an RGBA copy.
      const n = sun.shadow.mapSize.x
      const depth = new T.DepthTexture(n, n, T.UnsignedIntType)
      depth.name = 'Sun depth ' + i
      this.sunDepth.value.push(depth)
      sun.shadow.map = new T.WebGLRenderTarget(n, n, {
        minFilter: T.NearestFilter,
        magFilter: T.NearestFilter,
        depthTexture: depth,
        format: T.RedFormat,
      })
      sun.shadow.camera.updateProjectionMatrix()
    })
    this.exposure(0)
    this.quality(high)
  }
  exposure(stops: number) {
    this.renderer.toneMappingExposure = 1.33 * 2 ** stops
  }
  private async loadSky(url: string) {
    // The sampler stores log radiance, so the browser must not colour-correct
    // this transfer. The image backing is unnecessary after uploading.
    if (typeof createImageBitmap === 'function') {
      const response = await fetch(url)
      if (!response.ok) throw Error('Sky ' + response.status)
      try {
        const pixels = await createImageBitmap(await response.blob(), {
          imageOrientation: 'flipY',
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        })
        const texture = new T.Texture(pixels)
        texture.flipY = false
        const close = () => {
          pixels.close()
          texture.onUpdate = null
          texture.removeEventListener('dispose', close)
        }
        texture.onUpdate = close
        texture.addEventListener('dispose', close)
        texture.needsUpdate = true
        return texture
      } catch {
        /* Older WebKit engines may reject imageOrientation. */
      }
    }
    return new T.TextureLoader().loadAsync(url)
  }
  condition: Condition = 'fair'
  private clock: Weather = 'afternoon'
  sight = Infinity
  private strength = 0.7
  private skyFile?: keyof typeof solar
  /**
   * The sun's bearing and elevation always follow the chosen time, including
   * under the diffuse dome. Slider changes only update scalar uniforms.
   */
  intensity(strength: number) {
    this.strength = T.MathUtils.clamp(strength, 0.15, 1)
    if (!this.skyFile) return
    const preset = skyPresets[this.clock]
    const state = weatherProfiles[this.condition]
    const fair = this.condition === 'fair',
      k = fair ? 0 : this.strength
    const shade = fair ? 0 : 0.53 + 0.47 * k
    const direction = this.uniforms.sunDir.value
    const sunColor = new T.Color(preset.color).lerp(new T.Color(0xfffcf6), 0.48 * shade)
    const sunlight = preset.strength * T.MathUtils.lerp(1, state.sun, fair ? 0 : 0.65 + 0.35 * Math.sqrt(k))
    this.csm.lightDirection.copy(direction).negate()
    for (const l of this.csm.lights) {
      l.color.copy(sunColor)
      l.intensity = sunlight
    }
    const u = this.uniforms
    u.brightness.value = preset.sky * T.MathUtils.lerp(1, state.sky, shade)
    u.sunlight.value.copy(sunColor).multiplyScalar(sunlight)
    u.skyTint.value.set(0xffffff).lerp(new T.Color(state.tint), shade * 0.68)
    if (!fair && ['golden', 'morning', 'dusk'].includes(this.clock)) {
      u.skyTint.value.lerp(new T.Color(preset.color), 0.38 * (1 - k * 0.61))
    }
    const fog = this.scene.fog as T.FogExp2
    fog.color.set(preset.fog).lerp(new T.Color(state.horizon), shade * 0.88)
    if (!fair) {
      const dusk = this.clock === 'dusk'
      fog.color.multiplyScalar(dusk ? 0.49 : 0.83)
      u.brightness.value *= dusk ? 0.6 : 1
    }
    u.skyMist.value.copy(fog.color)
    u.skyVeil.value = state.mist * shade
    fog.density = preset.haze + state.air * k ** 1.6
    u.airDensity.value = fog.density
    this.sight = fogLimit(fog.density)
    u.rainAmount.value = this.condition === 'rain' ? k : 0
    u.snowAmount.value = this.condition === 'snow' ? k : 0
    this.scene.environmentIntensity =
      preset.ambient * T.MathUtils.lerp(1, state.fill, shade) * (fair ? 1 : this.clock === 'dusk' ? 0.73 : 1)
    lampPower.value =
      this.clock === 'dusk'
        ? 1
        : this.condition === 'rain'
          ? 0.51 * k
          : this.condition === 'mist'
            ? 0.32 * k
            : 0
    this.redraw = true
  }
  async time(name: Weather, condition: Condition = this.condition) {
    const req = ++this.requested
    const dayFile =
      name === 'afternoon' ? 'day' : name === 'day' ? 'morning' : name === 'morning' ? 'afternoon' : name
    const skyFile = condition === 'fair' ? dayFile : 'overcast'
    const next =
      this.skyFile === skyFile
        ? this.sky!
        : ((await compressedSky(this.renderer, skyFile)) ??
          (await this.loadSky(assetBase + skyFile + '.webp')))
    if (req !== this.requested) {
      if (next !== this.sky) next.dispose()
      return
    }
    const changed = this.sky !== next
    this.clock = name
    this.condition = condition
    this.skyFile = skyFile
    const theta = T.MathUtils.degToRad(skyPresets[name].sun - 90)
    const elevation = solar[dayFile].elevation,
      u = this.uniforms
    u.sunDir.value.set(
      Math.cos(theta) * Math.cos(elevation),
      Math.sin(elevation),
      Math.sin(theta) * Math.cos(elevation),
    )
    u.azimuth.value = solar[skyFile].sunU - theta / (2 * Math.PI)
    u.skyLog.value = next
    this.intensity(this.strength)
    if (!changed) return
    next.wrapS = T.RepeatWrapping
    next.minFilter = T.LinearFilter
    next.generateMipmaps = false
    const s = new T.Scene()
    s.add(this.noon.clone())
    // Bake the diffuse sky in a fixed neutral state. Interactively changing
    // cloud cover or precipitation must not allocate another environment map.
    if (condition !== 'fair') {
      u.brightness.value = 0.5
      u.skyTint.value.setRGB(0.85, 0.93, 1)
      u.skyVeil.value = 0
    }
    u.baking.value = true
    const baker = new T.PMREMGenerator(this.renderer)
    let env: T.WebGLRenderTarget
    try {
      env = baker.fromScene(s, 0, 0.1, 24, { size: this.detailedShadows ? 256 : 128 })
    } finally {
      u.baking.value = false
      this.intensity(this.strength)
      baker.dispose()
    }
    this.scene.environment = env.texture
    this.env?.dispose()
    this.env = env
    this.sky?.dispose()
    this.sky = next
    this.redraw = true
  }
  private variants = new WeakMap<T.Material, number>()
  register(group: T.Object3D, ahead = false) {
    const unseen: T.Mesh[] = []
    group.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      if (ahead && o.userData.ownedEffect) unseen.push(o)
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!(mat instanceof T.MeshStandardMaterial || mat instanceof T.MeshLambertMaterial)) continue
        const woody = !!o.geometry.hasAttribute('_wind')
        const reed = mat.userData.variant === 'river-reeds'
        if (o.castShadow && (woody || reed))
          o.customDepthMaterial = plantDepth(mat, woody ? animatePlant : animateReeds)
        const variant = o instanceof T.InstancedMesh ? 2 : o instanceof T.SkinnedMesh ? 4 : 1
        const mask = this.variants.get(mat) ?? 0
        // A registered but culled object may still have no GPU program.
        // A jump can defer its first appearance by hundreds of metres.
        // Mark only variants actually passed to the driver for linking.
        if (ahead && !(mask & variant)) {
          this.variants.set(mat, mask | variant)
          unseen.push(o)
        }
        if (this.csm.shaders.has(mat)) continue
        const prior = mat.onBeforeCompile
        this.csm.setupMaterial(mat)
        const forget = () => {
          this.csm.shaders.delete(mat)
          mat.removeEventListener('dispose', forget)
        }
        mat.addEventListener('dispose', forget)
        const inject = mat.onBeforeCompile
        mat.onBeforeCompile = (shader, renderer) => {
          inject.call(mat, shader, renderer)
          prior.call(mat, shader, renderer)
          sampleDepth(shader, this.sunDepth, this.detailedShadows)
          if (mat.userData.glazing) glassLight(shader, mat.userData.glazing)
          // Atmospheric extinction over real distances, in linear colour space.
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <fog_fragment>',
            `
            #ifdef USE_FOG
              float extinction = 1.0-exp(-fogDensity * max(0.0,vFogDepth-12.) * mix(.49,1.1,smoothstep(60.,940.,vFogDepth)));
              extinction=mix(extinction,1.,smoothstep(1500.,2490.,vFogDepth));
              gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*.97,extinction);
            #endif`,
          )
          if (mat.userData.timedLamp) {
            shader.uniforms.lampPower = lampPower
            shader.fragmentShader =
              'uniform float lampPower;\n' +
              shader.fragmentShader.replace(
                '#include <emissivemap_fragment>',
                '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=lampPower;',
              )
          }
          if (
            !woody &&
            !reed &&
            !mat.userData.glazing &&
            !['surveyed-ground', 'outdoor-surfaces', 'grass-blades', 'roof', 'facade'].includes(
              mat.userData.variant,
            )
          )
            localLampResponse(shader)
          if (woody) {
            animatePlant(shader)
            trimForeground(shader)
          }
          if (mat.userData.leaves) leafLight(shader)
          if (mat instanceof T.MeshStandardMaterial) deposition(shader, mat, woody || reed)
        }
        mat.customProgramCacheKey = () =>
          (woody ? 'wind-' : '') +
          (mat.userData.leaves
            ? 'foliage'
            : mat.userData.timedLamp
              ? 'timed-lamp'
              : (mat.userData.variant ?? 'terrain'))
      }
    })
    if (unseen.length) this.warm(unseen)
    this.redraw = true
  }
  // Link shaders against the colour space, tone mapping and framebuffer
  // format of the real draw. Restore the target before any async wait.
  private withSceneTarget<R>(run: (gl: T.WebGLRenderer) => R) {
    const gl = this.renderer,
      previous = gl.getRenderTarget(),
      tone = gl.toneMapping
    try {
      if (this.composer) gl.setRenderTarget(this.composer.inputBuffer)
      else if (this.compactPass) gl.setRenderTarget(this.compactPass.target)
      else gl.toneMapping = T.ACESFilmicToneMapping
      return run(gl)
    } finally {
      gl.setRenderTarget(previous)
      gl.toneMapping = tone
    }
  }
  // Queue linking while the current patch is still visible. Do not poll
  // readiness for objects that can disappear on a map jump.
  private warm(items: T.Mesh[]) {
    const group = new T.Group()
    group.children = items
    this.withSceneTarget((gl) => gl.compile(group, this.camera, this.scene))
    group.children = []
  }
  async prepareScene(...objects: T.Object3D[]) {
    const jobs = this.withSceneTarget((gl) =>
      objects.map((object) => gl.compileAsync(object, this.camera, this.scene)),
    )
    await Promise.all(jobs)
  }
  prepareTravelers(root: T.Object3D) {
    // Some drivers defer building the actual pipeline until the first draw
    // even after compileAsync. Draw both player outfits small, once, so the
    // first walker entering the frame does not block the ride.
    const stage = new T.Scene()
    stage.environment = this.scene.environment
    stage.fog = this.scene.fog
    // Borrow objects without moving them out of the main scene.
    stage.children = [...this.csm.lights, root]
    const camera = new T.PerspectiveCamera(53, 1, 0.1, 50)
    root.getWorldPosition(camera.position)
    camera.position.y += 1
    camera.position.z += 27
    this.withSceneTarget((gl) => gl.render(stage, camera))
    stage.children = []
  }
  quality(high: boolean) {
    this.high = high && this.canFloat && !!buildEffects
    // Keep the first cascade crisp. Spend progressively fewer texels beyond
    // that split instead of allocating three full-resolution buffers.
    const sizes = this.detailedShadows
      ? this.high
        ? [2048, 1536, 1024]
        : [1152, 896, 640]
      : this.high
        ? [1152, 896]
        : [1024, 768]
    this.csm.shadowMapSize = sizes[0]
    this.csm.lights.forEach(({ shadow }, i) => {
      const size = sizes[i]
      if (shadow.mapSize.x === size) return
      shadow.mapSize.set(size, size)
      // Releasing the old render target also releases its depth buffer.
      shadow.map?.setSize(size, size)
      // A reflection can sample the depth texture BEFORE WebGLShadowMap
      // binds the resized target. Update its storage dimensions now, while
      // it is still unallocated. WebGL2 texture storage is immutable.
      const depth = this.sunDepth.value[i]
      depth.image.width = size
      depth.image.height = size
      depth.needsUpdate = true
      shadow.needsUpdate = true
    })
    if (this.high) {
      this.compactPass?.release()
      this.composer ??= buildEffects!(
        this.renderer,
        this.scene,
        this.camera,
        this.csm,
        this.uniforms.sunDir.value,
        this.uniforms.sunlight as T.Uniform,
        grade,
      )
    } else {
      if (this.composer) {
        this.composer.dispose()
        this.composer = undefined
      }
      if (this.canFloat) this.compactPass ??= new CompactPass()
    }
    // EffectComposer disabled automatic clears when it was created. The
    // compact scene owns a persistent depth attachment and must clear it.
    this.renderer.autoClear = !this.composer
    this.redraw = true
  }
  resize(width: number, height: number) {
    if (this.composer) this.composer.setSize(width, height)
    else {
      this.renderer.setSize(width, height)
      this.compactPass?.resize(this.renderer)
    }
    this.csm.updateFrustums()
    this.redraw = true
    if (this.detailedShadows) {
      for (const light of this.csm.lights) {
        const c = light.shadow.camera
        light.shadow.radius = (0.00466 * (c.far - c.near) * light.shadow.mapSize.x) / (c.right - c.left)
      }
    }
  }
  draw(dt: number, moving: boolean, nearby = false) {
    if (this.redraw || moving || nearby || !this.lastCamera.equals(this.camera.matrixWorld)) {
      this.csm.update()
      // Static scenery can reuse the farther maps while their texel footprint
      // barely moves. Always refresh the nearest split for the rider.
      this.csm.lights.forEach((light, i) => {
        const before = this.views[i],
          a = before.elements,
          b = this.camera.matrixWorld.elements
        const distance = Math.hypot(b[12] - a[12], b[13] - a[13], b[14] - a[14])
        const turn = 1 - (a[8] * b[8] + a[9] * b[9] + a[10] * b[10])
        if (this.redraw || !i || (i === 1 && nearby) || turn > 0.00038 || distance > (i === 1 ? 0.79 : 3.1)) {
          light.shadow.needsUpdate = true
          before.copy(this.camera.matrixWorld)
        }
      })
      this.renderer.shadowMap.needsUpdate = true
      this.lastCamera.copy(this.camera.matrixWorld)
      this.redraw = false
    }
    if (this.composer) this.composer.render(dt)
    else if (this.compactPass) this.compactPass.draw(this.renderer, this.scene, this.camera)
    else {
      this.renderer.toneMapping = T.ACESFilmicToneMapping
      this.renderer.render(this.scene, this.camera)
      this.renderer.toneMapping = T.NoToneMapping
    }
  }
}
