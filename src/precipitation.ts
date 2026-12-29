import * as T from 'three'
import { compact } from './budget'
import { random } from './route'
import { atmosphere } from './weather'

// A bounded 32 m cell is periodic under the 512 m local-origin shift.
// Project each physical fall vector into the view, including bird's eye.
// The depth test hides rain behind buildings, tree trunks and the rider.
const fall = `
  attribute vec4 seed;
  uniform float rainAmount,snowAmount,travelTime,screenScale;
  uniform vec3 skyMist;
  varying vec2 coords;
  varying vec4 drop;
  void main(){
    float snow=step(.01,snowAmount);
    float t=travelTime;
    float phase=seed.w*6.283185;
    float rate=mix(6.8+3.1*fract(seed.w*37.2),.67+.93*fract(seed.w*73.7),snow);
    float drift=1.13+fract(seed.w*13.23)*.51;
    float eddy=sin(t*.87+phase);
    vec3 velocity=vec3(drift,-rate,-drift*.54);
    vec3 wind=velocity*t+snow*vec3(.92*eddy,.27*cos(phase+t*1.4),.57*cos(phase+t*.78));
    float scale=mix(.5,1.,step(.37,fract(seed.w*57.17)));
    vec3 span=vec3(32.,20.,32.)*scale;
    vec3 delta=mod(seed.xyz*span+wind-cameraPosition+span*.5,span)-span*.5;
    float d=length(delta);
    float alpha=smoothstep(.42,1.78,d)*(1.-smoothstep(11.8,16.,d/scale));
    alpha*=1.-smoothstep(7.,10.,abs(delta.y)/scale);
    vec3 eye=mat3(viewMatrix)*delta;
    float unit=max(.0001,-eye.z/screenScale);
    vec2 axis=(mat3(viewMatrix)*velocity).xy;
    float size=mix(.007+.003*seed.w,.017+.017*seed.w,snow);
    float halfWidth=max(size*.5,unit*mix(1.,1.33,snow));
    float stretch=.5*length(axis)*(.011+.010*seed.w);
    float halfHeight=mix(max(halfWidth,stretch),halfWidth,snow);
    vec2 along=normalize(axis+vec2(.00001,-.00001));
    vec2 across=vec2(-along.y,along.x);
    eye.xy+=position.x*across*halfWidth+position.y*along*halfHeight;
    coords=position.xy;
    alpha*=mix(.19+.26*seed.w,.53+.37*seed.w,snow)*min(1.,size/unit);
    alpha*=mix(.73+.27*rainAmount,.83+.17*eddy*eddy,snow);
    drop=vec4(skyMist*mix(1.86,2.14,snow)+vec3(.21,.23,.27),alpha);
    gl_Position=projectionMatrix*vec4(eye,1.);
  }
`
const sprite = `
  varying vec2 coords;
  varying vec4 drop;
  uniform float snowAmount;
  void main(){
    float r=dot(coords,coords);
    float shape=1.-smoothstep(.02,1.,r);
    if(snowAmount<.01)shape*=(.82+.18*coords.y);
    float a=shape*drop.a;
    if(a<.01)discard;
    gl_FragColor=vec4(drop.rgb,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export class Precipitation extends T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial> {
  private capacity: number
  constructor() {
    const count = compact ? 3400 : 6850
    const g = new T.InstancedBufferGeometry()
    const seed = random(735135),
      data = new Float32Array(count * 4)
    for (let i = 0; i < data.length; i++) data[i] = seed()
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setAttribute('seed', new T.InstancedBufferAttribute(data, 4))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.instanceCount = count
    super(
      g,
      new T.ShaderMaterial({
        uniforms: { ...atmosphere, screenScale: new T.Uniform(1) },
        vertexShader: fall,
        fragmentShader: sprite,
        depthTest: true,
        depthWrite: false,
        transparent: true,
        side: T.DoubleSide,
        forceSinglePass: true,
      }),
    )
    this.frustumCulled = false
    this.visible = false
    this.renderOrder = 5
    this.capacity = count
  }
  update(time: number, screenScale: number, high: boolean, sheltered: boolean, reduced: boolean) {
    atmosphere.travelTime.value = reduced ? 0 : time
    const amount = Math.max(atmosphere.rainAmount.value, atmosphere.snowAmount.value)
    this.visible = !sheltered && !reduced && amount > 0
    if (!this.visible) return
    this.material.uniforms.screenScale.value = screenScale
    this.geometry.instanceCount = Math.round(this.capacity * amount * (high ? 1 : 0.73))
  }
}
