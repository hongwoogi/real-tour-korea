import * as T from 'three'
import { surfaces, variationTexture } from './assets'
import type { GroundArea } from './atlas'

// The polygon comes from the map. Inner lines are an illustration in
// physical metres, fitted to its rotated bounding box, never survey points.
export function treatment([, kind, sport, material, , , box]: GroundArea) {
  const sand = ['sand', 'ground', 'earth', 'dirt', 'clay', 'gravel'].includes(material)
  if (kind === 'parking') return sand ? 7 : box[6] > 6 && box[7] > 3.6 ? 1 : 0
  if (kind === 'pitch') {
    if (sport === 'tennis') return sand ? 20 : 2
    if (sport === 'badminton') return 16
    if (sport === 'volleyball') return 17
    if (['foot_volleyball', 'jokgu', 'footvolley'].includes(sport)) return 18
    if (sport === 'basketball') return 3
    if (sport === 'soccer' || sport === 'futsal') return sand ? 14 : 4
    if (sport === 'baseball') return 5
    return sand ? 7 : 15
  }
  if (kind === 'track') return 6
  if (kind === 'pier') return material === 'concrete' ? 8 : 12
  if (kind === 'platform') return 9
  if (kind === 'helipad') return 10
  if (kind === 'swimming_pool') return 11
  if (kind === 'playground' || kind === 'fitness_station') return sand ? 7 : 13
  if (material === 'asphalt') return 0
  return sand ? 7 : 8
}

export const groundFinish = new T.MeshStandardMaterial({
  roughness: 0.8,
  polygonOffset: true,
  polygonOffsetFactor: -0.45,
  polygonOffsetUnits: -0.6,
})
groundFinish.userData.variant = 'outdoor-surfaces'
groundFinish.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, {
    pavingFinish: { value: surfaces.pavers.map },
    pavingBump: { value: surfaces.pavers.normalMap },
    courtFinish: { value: surfaces.asphalt.map },
    courtBump: { value: surfaces.asphalt.normalMap },
    fieldFinish: { value: surfaces.grass.map },
    wharfFinish: { value: surfaces.timber.map },
    patina: { value: variationTexture },
  })
  const data = 'varying vec2 paper; varying vec3 dimensions;\n'
  shader.vertexShader =
    data +
    'attribute vec3 zone;\n' +
    shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
    #include <uv_vertex>
    paper=uv;dimensions=zone;
  `,
    )
  shader.fragmentShader =
    data +
    `
    uniform sampler2D pavingFinish,pavingBump,courtFinish,courtBump,fieldFinish,wharfFinish,patina;
    float rule(float d,float w,float px){
      return (1.-smoothstep(max(0.,w-px*.5),w+px*.5,abs(d)))*min(1.,2.*w/px);
    }
    float border(vec2 v,vec2 h,float w,float px){
      return rule(max(v.x-h.x,v.y-h.y),w,px);
    }
  ` +
    shader.fragmentShader
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    int useID=int(dimensions.z+.5);
    vec2 halfSpan=dimensions.xy;
    vec2 d=abs(paper);
    // Keep derivatives continuous over the cell boundaries. Only painted
    // markings repeat. Surface wear stays in the original venue space.
    if(useID==2||useID==3||useID==16||useID==17||useID==18||useID==20)
      d=abs(mod(paper+halfSpan,2.*halfSpan)-halfSpan);
    float px=max(.009,max(fwidth(paper.x),fwidth(paper.y)));
    float broad=texture2D(patina,paper*.00031).r;
    float dots=texture2D(patina,paper*.0087).r;
    float wear=.39+.37*broad+.24*dots;
    vec2 asphaltUv=paper/4.15;
    vec2 tileUv=paper/2.75;
    vec3 stone=texture2D(courtFinish,asphaltUv).rgb;
    vec3 paving=texture2D(pavingFinish,tileUv).rgb;
    vec3 lawn=texture2D(fieldFinish,paper*.172).rgb;
    float grain=clamp(dot(stone,vec3(2.12,2.97,1.56)),.33,1.65);
    vec3 albedo=stone*vec3(1.16,1.21,1.31);
    vec3 stripe=vec3(.82,.82,.76);
    float ink=0.,polish=.82;
    if(useID==1){
      // Rows of bays next to 6 m gangways, 2.55 m nominal pitch.
      vec2 p=paper+halfSpan;
      float aisle=mod(p.y-.48,16.);
      float bay=mod(p.x-.51,2.55);
      ink=rule(min(bay,2.55-bay),.051,px)*step(.0,aisle)*step(aisle,10.);
      ink=max(ink,rule(aisle-5.,.054,px));
      ink*=smoothstep(.12,.41,min(halfSpan.x-d.x,halfSpan.y-d.y));
      float stain=exp(-.84*pow(abs(bay-1.23),2.))*exp(-.62*pow(abs(abs(aisle-5.)-1.5),2.));
      albedo*=1.-.35*stain*broad;
    }else if(useID==19){
      albedo=vec3(.053,.198,.159)*grain;
    }else if(useID==16||useID==17||useID==18){
      bool shuttle=useID==16;
      vec2 stdSize=shuttle?vec2(6.70,3.05):(useID==17?vec2(9.,4.5):vec2(7.5,3.25));
      vec2 h=min(halfSpan*.933,stdSize);
      float inside=step(max(d.x-h.x,d.y-h.y),0.);
      vec3 center=useID==17?vec3(.46,.173,.057):(shuttle?vec3(.067,.188,.137):vec3(.41,.285,.156));
      albedo=mix(vec3(.058,.225,.183),center,inside)*grain;
      ink=border(d,h,.046,px);
      if(shuttle){
        ink=max(ink,max(rule(d.y-.85*h.y,.034,px),rule(d.x-.886*h.x,.034,px))*inside);
        ink=max(ink,rule(d.y,.036,px)*step(.295*h.x,d.x)*inside);
      }
      float attack=useID==17?h.x/3.:(shuttle?.295*h.x:0.);
      ink=max(ink,rule(d.x-attack,.041,px)*step(d.y,h.y));
      if(!shuttle)ink=max(ink,rule(d.x,.045,px)*step(d.y,h.y));
    }else if(useID==2||useID==20){
      vec2 h=min(halfSpan*.87,vec2(11.89,5.49));
      albedo=(d.x<h.x&&d.y<h.y?vec3(.05,.158,.24):vec3(.046,.226,.151))*grain;
      if(useID==20)albedo=vec3(.423,.18,.101)*(.87+.13*step(d.x,h.x)*step(d.y,h.y))*grain;
      ink=border(d,h,.045,px);
      ink=max(ink,rule(d.y-h.y*.75,.035,px)*step(d.x,h.x));
      ink=max(ink,rule(d.x-h.x*.538,.039,px)*step(d.y,h.y*.75));
      ink=max(ink,rule(d.y,.038,px)*step(d.x,h.x*.54));
    }else if(useID==3){
      vec2 h=min(halfSpan*.9,vec2(14.,7.5));
      vec2 goal=vec2(h.x-d.x,d.y);
      albedo=vec3(.105,.235,.213)*grain;
      if(goal.x>0.&&goal.x<5.8&&goal.y<2.45)albedo=vec3(.388,.148,.082)*grain;
      ink=max(border(d,h,.044,px),rule(d.x,.048,px));
      ink=max(ink,rule(length(d)-1.8,.048,px));
      ink=max(ink,rule(length(goal-vec2(5.8,0.))-1.8,.041,px));
      ink=max(ink,border(goal,vec2(5.8,2.45),.047,px));
      ink=max(ink,rule(length(vec2(max(0.,goal.x-1.57),goal.y))-6.7,.05,px));
      ink*=step(0.,min(goal.x,h.y-goal.y));
    }else if(useID==4||useID==14||useID==5||useID==15){
      vec2 h=min(halfSpan*.968,vec2(52.5,34.));
      float cut=sin(paper.x*.63)*.048;
      albedo=lawn*vec3(.97,1.46,1.07)*(.97+cut);
      if(useID==14)albedo=vec3(.51,.36,.224)*grain;
      if(useID==4||useID==14){
        float sc=min(1.,min(h.x/43.,h.y/25.));
        float w=.085;
        ink=max(border(d,h,w,px),rule(d.x,w,px)*step(d.y,h.y));
        ink=max(ink,rule(length(d)-sc*9.15,w,px));
        if(d.x<h.x){
          ink=max(ink,rule(max(h.x-d.x-16.5*sc,d.y-20.16*sc),w,px));
          ink=max(ink,rule(max(h.x-d.x-5.5*sc,d.y-9.16*sc),w,px));
          ink=max(ink,rule(length(vec2(h.x-d.x-11.*sc,d.y)),.17,px));
        }
      }else if(useID==5){
        float r=length((paper+halfSpan*.49)/halfSpan);
        albedo=mix(albedo,vec3(.45,.245,.106)*grain,1.-smoothstep(.812,.83,r));
      }
    }else if(useID==6){
      albedo=vec3(.37,.132,.088)*grain;
      float bend=length(vec2(max(0.,d.x-halfSpan.x+halfSpan.y),d.y));
      ink=rule(mod(halfSpan.y-bend,1.22)-.61,.032,px)*step(halfSpan.y-10.,bend);
    }else if(useID==7){
      albedo=vec3(.49,.39,.263)*grain;
      polish=.94;
    }else if(useID==8||useID==9){
      albedo=paving*vec3(.89,.897,.92);
      ink=useID==9?rule(d.y-halfSpan.y+.78,.19,px):0.;
      stripe=vec3(.85,.57,.063);
    }else if(useID==10){
      float r=min(halfSpan.x,halfSpan.y);
      albedo=vec3(.134,.264,.186)*grain;
      ink=rule(length(d)-r*.86,.17,px);
      ink=max(ink,rule(d.x-r*.22,.06*r,px)*step(d.y,.43*r));
      ink=max(ink,rule(d.y,.053*r,px)*step(d.x,.22*r));
    }else if(useID==11){
      albedo=vec3(.027,.271,.365)*(.6+.32*grain);polish=.18;
    }else if(useID==12){
      albedo=texture2D(wharfFinish,paper*.29).rgb;
      albedo*=.79+.21*smoothstep(.0,.019,abs(mod(paper.x,.18)-.09));
    }else if(useID==24){
      // Long pale stone stripes separating red pavers in the forecourt.
      float joint=abs(mod(paper.x+.2,4.86)-2.43);
      albedo=paving*mix(vec3(.83,.394,.281),vec3(.95,.91,.84),rule(joint,.21,px));
      albedo*=.816+.27*grain+.071*broad;
      polish=.71;
    }else if(useID>=21){
      float wallEdge=smoothstep(.0,.53,paper.y);
      if(useID==21){
        albedo=paving*vec3(.81,.81,.79);
        float ledge=halfSpan.y-.163;
        float slab=abs(mod(paper.x+.006,1.15)-.58);
        float seam=rule(paper.y-ledge,.008,px);
        if(paper.y>ledge){
          albedo=vec3(.31,.304,.29)*grain;
          seam=max(seam,rule(slab,.007,px));
        }
        albedo*=1.-.53*seam;
      }else if(useID==22){
        albedo=stone*vec3(1.19,1.245,1.23);
        float gutter=abs(paper.y-.27);
        float vent=step(gutter,.073)*rule(abs(mod(paper.x,.06)-.03),.011,px);
        albedo*=1.-.24*step(gutter,.091)-.48*vent;
      }else{
        albedo=vec3(.294,.246,.171)*grain*(.76+.35*dots);
      }
      albedo*=mix(.42,1.,wallEdge)*(.89+wear*.18);
      polish=.92;
    }else if(useID==13){
      albedo=mix(vec3(.32,.15,.097),vec3(.1,.194,.225),smoothstep(-.2,.12,sin(.44*paper.x)+.54*cos(.55*paper.y)))*grain;
    }
    diffuseColor.rgb=mix(albedo*(.68+.35*wear),stripe,clamp(ink*wear,0.,.92));
  `,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `
    #include <normal_fragment_maps>
    vec2 bump=texture2D(courtBump,asphaltUv).rg;
    if(useID==8||useID==9||useID==21||useID==24)bump=texture2D(pavingBump,tileUv).rg;
    bump=(bump-.5)*1.41*(1.-smoothstep(.055,.23,px));
    normal=normalize(normal+mat3(viewMatrix)*vec3(bump.x,0.,bump.y));
  `,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `
    #include <roughnessmap_fragment>
    roughnessFactor=polish*(.84+.17*dots);
  `,
    )
}
