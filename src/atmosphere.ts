import * as T from 'three'
import { type CSM } from 'three/addons/csm/CSM.js'

// The angular radius of the solar disc determines how fast a cast shadow
// softens as the blocking surface moves away from the ground.
const penumbra = `
  #if defined(SHADOWMAP_TYPE_PCF)
    float az=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 axis=vec2(sin(az),cos(az));
    mat2 spin=mat2(-.73737,.67549,-.67549,-.73737);
    vec2 texel=1./shadowMapSize;
    float total=0.,blockers=0.;
    for(int j=0;j<7;j++){
      vec2 p=shadowCoord.xy+texel*axis*(.12+float(j)*.43);
      float blocker=textureLod(shadowMap,p,0.).r;
      float delta=shadowCoord.z-blocker;
      if(delta>.000035){total+=delta;blockers+=1.;}
      axis=spin*axis;
    }
    float spread=clamp(.9+shadowRadius*total/max(1.,blockers),1.,5.75);
    float vis=0.;
    for(int j=0;j<19;j++){
      vec2 p=shadowCoord.xy+texel*axis*sqrt((float(j)+.5)/19.)*spread;
      vis+=step(shadowCoord.z,textureLod(shadowMap,p,0.).r);
      axis=spin*axis;
    }
    shadow=vis/19.;
  #elif defined(SHADOWMAP_TYPE_PCF)
`
// Directional lights have an independent depth texture. Three's default
// packed sampler remains unused, so there is no additional texture unit.
const shadowCode =
  T.ShaderChunk.shadowmap_pars_fragment.replace(
    'unpackRGBAToDepth( texture2D( depths, uv ) )',
    'texture2D( depths, uv ).r',
  ) +
  `
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    uniform highp sampler2D rtLightDepth[NUM_DIR_LIGHT_SHADOWS];
    #define directionalShadowMap rtLightDepth
  #endif
`
const softShadows = shadowCode.replace('#if defined( SHADOWMAP_TYPE_PCF )', penumbra)
export function sampleDepth(shader: T.WebGLProgramParametersWithUniforms, depth: T.Uniform, soft: boolean) {
  shader.uniforms.rtLightDepth = depth
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <shadowmap_pars_fragment>',
    soft ? softShadows : shadowCode,
  )
}

// Thin particles and the water surface do not use MeshStandardMaterial.
// Sample the existing directional maps in world space. Reuse the last two
// cascades, including on devices which only have two.
export const sunOcclusion = `
  #include <common>
  #include <packing>
  uniform highp sampler2D innerDepth;
  uniform highp sampler2D outerDepth;
  uniform mat4 innerLight,outerLight;

  float filterLight(sampler2D map,vec3 p){
    vec2 texel=.51/vec2(textureSize(map,0));
    vec4 z=vec4(
      textureLod(map,p.xy+vec2( texel.x, texel.y),0.).r,
      textureLod(map,p.xy+vec2(-texel.x, texel.y),0.).r,
      textureLod(map,p.xy+vec2( texel.x,-texel.y),0.).r,
      textureLod(map,p.xy-texel,0.).r
    );
    return dot(step(vec4(p.z-.00028),z),vec4(.25));
  }
  float directSun(vec3 p){
    vec3 uv=(innerLight*vec4(p,1.)).xyz;
    float light=1.;
    if(max(abs(uv.x-.5),abs(uv.y-.5))<.492&&uv.z>0.&&uv.z<1.){
      light=filterLight(innerDepth,uv);
    }else{
      uv=(outerLight*vec4(p,1.)).xyz;
      float border=max(abs(uv.x-.5),abs(uv.y-.5));
      if(border<.498&&uv.z>0.&&uv.z<1.)light=mix(filterLight(outerDepth,uv),1.,smoothstep(.422,.498,border));
    }
    return light;
  }
`

export class SurfaceSun {
  readonly uniforms
  readonly refresh: () => void
  constructor(csm: CSM) {
    const [a, b] = csm.lights.slice(-2).map((l) => l.shadow)
    const innerDepth = new T.Uniform<T.Texture | null>(null),
      outerDepth = new T.Uniform<T.Texture | null>(null)
    this.uniforms = {
      innerLight: new T.Uniform(a.matrix),
      outerLight: new T.Uniform(b.matrix),
      innerDepth,
      outerDepth,
    }
    this.refresh = () => {
      innerDepth.value = a.map?.depthTexture ?? null
      outerDepth.value = b.map?.depthTexture ?? null
    }
  }
}
