import { distanceFilter } from './focus'
import { atmosphere } from './weather'
import * as T from 'three'
import type { CSM } from 'three/addons/csm/CSM.js'
import {
  BlendFunction,
  EffectAttribute,
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  Effect,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing'
import { N8AOPostPass } from 'n8ao'

// Integrate the illuminated fraction of the camera ray through the same shadow
// maps used for direct light. Work in eye space to avoid long-route precision loss.
const scatter =
  distanceFilter() +
  `
  uniform highp sampler2D nearSun;
  uniform highp sampler2D middleSun;
  uniform mat4 toNear;
  uniform mat4 toMiddle;
  uniform mat4 toEye;
  uniform vec3 solarDir;
  uniform vec3 solarRadiance;

  float sunAt(vec3 pt){
    vec3 q=(toNear*vec4(pt,1.)).xyz;
    float visibility=1.;
    if(min(q.x,q.y)>.002&&max(q.x,q.y)<.998){
      visibility=step(q.z-.00006,textureLod(nearSun,q.xy,0.).r);
    }else{
      q=(toMiddle*vec4(pt,1.)).xyz;
      if(min(q.x,q.y)>.002&&max(q.x,q.y)<.998){
        visibility=step(q.z-.00008,textureLod(middleSun,q.xy,0.).r);
      }
    }
    return visibility;
  }
  void mainImage(const in vec4 inputColor,const in vec2 uv,const in float depth,out vec4 outputColor){
    vec4 pt=toEye*vec4(uv*2.-1.,depth*2.-1.,1.);
    vec3 eye=pt.xyz/max(pt.w,1e-5);
    vec3 ray=normalize(eye);
    float distanceInAir=min(43.,length(eye));
    float forward=dot(ray,solarDir);
    float haze=.63;
    float phase=(1.-haze*haze)*pow(max(1.+haze*haze-2.*haze*forward,.08),-1.5);
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float lit=0.;
    for(int i=0;i<18;i++){
      float t=(float(i)+jitter)*(1./18.);
      lit+=sunAt(ray*t*distanceInAir);
    }
    vec3 scattered=solarRadiance*(lit/18.)*(.000069+.000085*phase)*distanceInAir;
    vec3 sceneColor=softenDistance(inputColor.rgb,uv,-eye.z);
    outputColor=vec4(sceneColor+scattered,inputColor.a);
  }
`
class Air extends Effect {
  constructor(
    private camera: T.PerspectiveCamera,
    private csm: CSM,
    private sun: T.Vector3,
    radiance: T.Uniform,
  ) {
    super('AerialScatter', scatter, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, T.Uniform>([
        ['nearSun', new T.Uniform(null)],
        ['middleSun', new T.Uniform(null)],
        ['toNear', new T.Uniform(new T.Matrix4())],
        ['toMiddle', new T.Uniform(new T.Matrix4())],
        ['toEye', new T.Uniform(camera.projectionMatrixInverse)],
        ['solarDir', new T.Uniform(new T.Vector3())],
        ['solarRadiance', radiance],
        ['distanceSoftness', atmosphere.distanceSoftness],
      ]),
    })
  }
  update() {
    const a = this.csm.lights[0].shadow,
      b = this.csm.lights[1].shadow
    const u = this.uniforms
    u.get('nearSun')!.value = a.map?.depthTexture
    u.get('middleSun')!.value = b.map?.depthTexture
    u.get('toNear')!.value.multiplyMatrices(a.matrix, this.camera.matrixWorld)
    u.get('toMiddle')!.value.multiplyMatrices(b.matrix, this.camera.matrixWorld)
    u.get('solarDir')!.value.copy(this.sun).transformDirection(this.camera.matrixWorldInverse)
  }
}

// Pass.dispose() only discovers direct Three.js properties. The depth
// pyramid owns a separate render target under a nested helper in n8ao.
class JourneyAO extends N8AOPostPass {
  // Our only swap is RenderPass → AO → final screen effects. N8AO
  // normally blits the finished AO image unchanged to the second buffer.
  // Alias that destination while this is a single offscreen pass.
  shareOutput(fx: EffectComposer) {
    fx.outputBuffer.depthBuffer = false
    if (this.depthDownsampleTarget) this.depthDownsampleTarget.depthBuffer = false
    if (!this.outputTargetInternal || !this.copyQuad) return
    this.outputTargetInternal.dispose()
    this.outputTargetInternal = fx.outputBuffer
    this.copyQuad.render = () => {}
  }
  override configureDenoisePass(depth?: number, ortho?: boolean) {
    super.configureDenoisePass(depth, ortho)
    // These two internal buffers have a single mip level. An explicit
    // level avoids derivative-dependent reads inside the Poisson loop.
    const mat = this.standardDenoiseMaterial
    mat.fragmentShader = mat.fragmentShader
      .replace('texture2D(tDiffuse, uv + offset)', 'textureLod(tDiffuse, uv + offset, 0.)')
      .replace('texture2D(sceneDepth, uv + offset)', 'textureLod(sceneDepth, uv + offset, 0.)')
  }
  override dispose() {
    this.depthMipAtlas?.dispose()
    super.dispose()
  }
}

export function highEffects(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  csm: CSM,
  sun: T.Vector3,
  radiance: T.Uniform,
  grade: string,
) {
  const fx = new EffectComposer(renderer, { frameBufferType: T.HalfFloatType, multisampling: 0 })
  fx.addPass(new RenderPass(scene, camera))
  const ao = new JourneyAO(scene, camera, innerWidth, innerHeight)
  // Transparent objects are contact decals and small airborne particles.
  // They don't write depth and need no additional full-frame AO layers.
  ao.autoDetectTransparency = false
  ao.setQualityMode('Medium')
  Object.assign(ao.configuration, {
    aoRadius: 1.2,
    intensity: 4.4,
    distanceFalloff: 0.55,
    halfRes: true,
    gammaCorrection: false,
  })
  ao.shareOutput(fx)
  fx.addPass(ao)
  const bloom = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    luminanceThreshold: 1.32,
    luminanceSmoothing: 0.61,
    intensity: 0.061,
    mipmapBlur: true,
    levels: 5,
    radius: 0.64,
  })
  const print = new Effect('PrintGrade', grade, { blendFunction: BlendFunction.NORMAL })
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })
  const scatter = new Air(camera, csm, sun, radiance)
  const aa = new SMAAEffect({ preset: SMAAPreset.HIGH })
  fx.addPass(new EffectPass(camera, scatter, bloom, tone, print, aa))
  // The solid sky makes the scene opaque. AO reads a separate depth
  // attachment, and transparency uses source alpha only. Keep scene
  // radiance in positive HDR RGB rather than storing a fourth channel.
  for (const target of [fx.inputBuffer, fx.outputBuffer]) {
    target.texture.format = T.RGBFormat
    target.texture.type = T.UnsignedInt101111Type
  }
  // Edge detection writes one value per axis. The bright pass is RGB.
  aa.edgesTexture.format = T.RGFormat
  bloom.luminancePass.texture.format = T.RGBFormat
  bloom.luminancePass.texture.type = T.UnsignedInt101111Type
  return fx
}
