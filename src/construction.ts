import * as T from 'three'
import { buildingFinish, construction } from './assets'
import type { TitleInfo } from './atlas'

// Indices match tools/masonry.mjs. Source roof codes describe covers,
// not pitch. OSM shape, where present, takes priority over a visual guess.
export function cladding(title: TitleInfo | undefined, use: number, h: number, seed: number) {
  const [role, frame, cover, year] = title ?? ['', '', '', 0]
  const factory = use === 2
  const ceramic = cover.includes('기와')
  const sheet = /금속|강판|함석|패널|슬레이트|철판/.test(cover)
  const sloped = sheet || ceramic || cover.includes('슁글')
  const residential = role === '공동주택' || role === '단독주택'
  const masonry = /벽돌|연와/.test(frame) || (!frame && use === 0 && h < 13 && seed < 0.31)
  const wall = masonry ? 0 : factory || (sheet && frame.includes('철골') && h < 9) ? 2 : 1
  const cap = ceramic ? 3 : sheet ? 2 : 1
  const age = year ? Math.min(1, (2026 - year) / 55) : 0.13 + seed * 0.58
  return { wall, cap, age, sloped, residential, knownRoof: !!cover && cover !== '기타지붕' }
}

// The base face holds the fenestration layout. A second set of coordinates
// in metres keeps brick courses, sheet ribs and rain stains at world scale.
// Gradients must be taken before fract, otherwise each seam picks a grey mip.
const scans = `
    float surfaceId=floor(vShell.z+.5);
    float tile=mod(surfaceId,4.);
    float seed=floor(vShell.w+.008);
    float age=fract(vShell.w+.008);
    vec2 gauge=tile<.5?vec2(1.16,1.13):(tile<1.5?vec2(2.85):tile<2.5?vec2(2.68):vec2(2.35,2.31));
    vec2 st=vShell.xy/gauge;
    st.x+=fract(.071*seed);
    vec2 origin=vec2(mod(tile,2.),1.-floor(tile*.5))*.5;
    vec2 coord=origin+.015625+.46875*fract(st);
    vec2 gu=dFdx(st),gv=dFdy(st);
    float coverage=1.-smoothstep(.043,.214,max(length(gu),length(gv)));
    vec3 scan=textureGrad(constructionAlbedo,coord,.46875*gu,.46875*gv).rgb;
    vec3 fibre=textureGrad(constructionDetail,coord,.46875*gu,.46875*gv).rgb;
    // Each scan is relative to a different diffuse white point.
    vec3 base=tile<.5?vec3(.167,.087,.069):tile<1.5?vec3(.539,.503,.45):tile<2.5?vec3(.319,.346,.216):vec3(.46,.283,.16);
    vec3 localColour=mix(vec3(1.),clamp(scan/base,.18,2.3),coverage);
    float relief=tile<.5?.85:tile<1.5?.73:tile<2.5?.77:1.;
`

const walls = `
    float style=floor(surfaceId*.25);
    bool curtain=style>2.5;
    bool warehouse=style>1.5&&!curtain;
    bool wide=style>.5&&style<1.5&&mod(cellId.x,4.)<2.;
    bool shutter=warehouse&&mod(7.-mod(cellId.y,8.),3.)!=1.;
    float sill=wide?.125:(curtain?0.:.3125);
    float halfPane=wide?.49:(curtain?.495:.349);
    vec2 border=vec2(halfPane-abs(grid.x-.5),min(grid.y-sill,.90625-grid.y));
    vec2 px=max(fwidth(part),vec2(.001));
    float pane=shutter?0.:smoothstep(-.027,.004,min(border.x,border.y)/max(1.,14.*max(px.x,px.y)));
    float foot=1.-smoothstep(.0,.24,vShell.y);
    // Portions below the surveyed foundation are solid retaining walls.
    glazed*=1.-foot;
    float side=curtain?.0:1.-pane;
    side*=smoothstep(.125,.398,sampledDiffuseColor.r);
    side=mix(side,curtain?.0:(warehouse?.91:.57),1.-facet);
    float plating=max(foot,side)*(1.-glazed);
    // Sub-sill recess, drip marks and dirt at the base. Jitter is constant
    // within a window so an approaching camera never sees the pattern swim.
    float run=exp(-max(0.,sill-grid.y)*6.)*(1.-step(sill,grid.y));
    float streak=exp(-abs(border.x)*29.)*run*facet;
    float stain=age*(.08+.53*streak+.065*run*facet);
    float pond=1.-smoothstep(.0,1.13+.34*jitter.x,vShell.y);
    vec3 finish=tile<.5?vec3(.234,.113,.074):tile<1.5?vec3(.729,.713,.674):vec3(.633,.64,.613);
    finish*=localColour*(1.-stain);
    finish=mix(finish,localColour*vec3(.34,.336,.298),foot);
    diffuseColor.rgb=mix(diffuseColor.rgb,finish*vColor.rgb,plating);
    diffuseColor.rgb*=1.-(.24+.23*age)*pond;
    // Recesses darken the reveal at oblique angles. Different depths for
    // the blind and the interior back wall provide parallax through glass.
    vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
    vec2 sx=dFdx(vShell.xy),sy=dFdy(vShell.xy);
    vec3 outward=normalize(vNormal);
    vec3 rightSide=cross(dy,outward),upSide=cross(outward,dx);
    vec3 across=rightSide*sx.x+upSide*sy.x;
    vec3 vertical=rightSide*sx.y+upSide*sy.y;
    float inv=inversesqrt(max(1e-10,max(dot(across,across),dot(vertical,vertical))));
    vec3 eye=normalize(vViewPosition);
    vec2 direction=vec2(dot(eye,across),dot(eye,vertical))*inv/max(.27,dot(eye,outward));
    vec2 inner=grid-direction*.045;
    float inset=min(halfPane-abs(inner.x-.5),min(inner.y-sill,.90625-inner.y));
    float recess=smoothstep(-.003,.039,inset);
    vec2 back=grid-direction*(.34+.19*jitter.x);
    float shade=smoothstep(.005,.06,min(halfPane-abs(back.x-.5),min(back.y-sill,.906-back.y)));
    vec3 interior=mix(vec3(.54,.589,.633),vec3(.207,.243,.265),shade);
    float blind=step(.08,jitter.y)*smoothstep(.22+jitter.x*.23,.257+jitter.x*.23,inner.y-sill);
    float slat=sin(inner.y*205.)*(1.-smoothstep(.006,.032,px.y));
    interior=mix(interior,vec3(1.04,1.,.89)*(.92+.26*slat),blind);
    diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.27),interior,recess),glazed*facet);
    diffuseColor.rgb*=1.-.21*run*facet*(1.-foot)*(1.-step(halfPane+.026,abs(grid.x-.5)));
`

// Use the actual tangent frame, including rotated and sloped roofs.
// Avoid storing tangent vectors on every building in the loaded tiles.
const reliefNormal = `
    vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition);
    vec3 eU=cross(dpy,normal),eV=cross(normal,dpx);
    vec3 Tx=eU*gu.x+eV*gv.x,Ty=eU*gu.y+eV*gv.y;
    float normScale=inversesqrt(max(1e-10,max(dot(Tx,Tx),dot(Ty,Ty))));
    vec2 dent=(fibre.rg*2.-1.)*plating*relief*coverage;
    normal=normalize(normal+(Tx*dent.x+Ty*dent.y)*normScale);
`

export function buildingMaterial(kind: number) {
  const facade = kind >= 0
  const mat = new T.MeshStandardMaterial({
    map: facade ? buildingFinish('facade' + kind) : null,
    vertexColors: true,
    side: T.DoubleSide,
    metalness: 0.06,
    roughness: 0.83,
  })
  mat.userData.variant = facade ? 'facade' : 'roof'
  if (facade) mat.userData.glazing = 'window'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.constructionAlbedo = { value: construction.color }
    shader.uniforms.constructionDetail = { value: construction.surface }
    shader.vertexShader =
      'attribute vec4 shell; varying vec4 vShell;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShell=shell/32.;')
    shader.fragmentShader =
      `
      varying vec4 vShell;
      uniform sampler2D constructionAlbedo,constructionDetail;
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n${scans}
        ${facade ? walls : `float plating=1.; diffuseColor.rgb*=localColour*(1.-.17*age);`}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,clamp(fibre.b+.047,.275,1.),plating*coverage);
      `,
        )
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${reliefNormal}`)
  }
  return mat
}
