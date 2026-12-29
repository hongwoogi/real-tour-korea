import type { MeshStandardMaterial, SkinnedMesh } from 'three'

// Author fine facial features in physical bind coordinates (millimetres).
// This region is tiny at normal riding distance. Fade sub-pixel contours
// before the mobile mesh is a few pixels tall.
const portrait = `
 float softMark(vec2 p,vec2 width){
   vec2 q=p/width;
   return exp(-dot(q,q));
 }
 void portrait(inout vec3 base,vec3 point,float visibility,float blink){
   vec2 f=vec2(abs(point.x),point.y);
   if(point.z<24.||f.y<708.||f.y>937.||f.x>84.||visibility<.01)return;
   vec3 color=base;
   vec2 eye=f-vec2(35.,853.);
   float u=eye.x/15.;
   float arch=max(0.,1.-u*u);
   float lower=(-3.8+1.6*blink)*arch;
   float upper=mix(5.4*arch+.048*eye.x,lower,blink);
   float lid=softMark(vec2(eye.x,eye.y-upper),vec2(17.,1.45));
   float crease=softMark(vec2(eye.x,eye.y-upper-4.),vec2(15.,1.55));
   float lash=softMark(vec2(eye.x,eye.y-lower),vec2(17.,1.2));
   float lift=softMark(vec2(eye.x,eye.y-lower+3.7),vec2(15.,2.2));
   float pad=softMark(eye,vec2(17.,10.));
   float opening=smoothstep(lower-1.,lower+.7,eye.y)*(1.-smoothstep(upper-.8,upper+1.,eye.y))*(1.-smoothstep(12.8,15.9,abs(eye.x)));
   float r=length(eye*vec2(1.,.99));
   vec3 eyeWhite=vec3(.392,.321,.286)*(.71+.21*(1.-smoothstep(lower-1.,upper,eye.y)));
   float iris=1.-smoothstep(5.85,6.73,r);
   float pupil=1.-smoothstep(2.6,3.4,r);
   vec3 irisCol=vec3(.101,.049,.025)*(.41+.45*cos(r*.74-2.8)+.09*sin(atan(eye.y,eye.x)*31.));
   vec3 globe=mix(mix(eyeWhite,irisCol,iris),vec3(.004,.002,.002),pupil);
   float glint=softMark(eye-vec2(1.78*sign(point.x),2.1),vec2(1.23,.94));
   vec3 tissue=mix(base,vec3(.53,.276,.167),.37);
   color=mix(color,tissue,pad*(.45+.49*blink));
   color=mix(color,globe+vec3(.86,.82,.8)*glint,opening*(1.-blink*blink));
   float brow=softMark(vec2(eye.x,eye.y-13.-2.9*arch+.053*eye.x),vec2(18.,2.7));
   color*=1.-.49*brow;
   color*=1.-.68*lid-.23*lash-.26*crease+.27*lift;
   // Tear trough, nose wings, nostrils, subtle colour on cheeks.
   float blush=softMark(f-vec2(47.,817.),vec2(27.,16.));
   color*=vec3(1.)+vec3(.062,-.075,-.068)*blush;
   float wing=softMark(f-vec2(16.,805.),vec2(2.7,6.8));
   float nostril=softMark(f-vec2(9.,803.-f.x*.21),vec2(4.1,2.3));
   color*=1.-.57*nostril-.18*wing;
   color*=1.-softMark(f-vec2(0.,794.),vec2(2.,5.))*.12;
   // Cupid's bow, lower lip reflection, mouth corners and chin crease.
   float cut=775.5+.0081*f.x*f.x-1.24*sin(f.x*.27);
   float mouth=softMark(vec2(f.x,f.y-cut),vec2(17.7,1.28));
   float lip=softMark(vec2(f.x,f.y-cut+.94),vec2(19.,6.7));
   float corner=softMark(f-vec2(19.1,778.6),vec2(2.7,2.69));
   float chin=softMark(f-vec2(0.,764.),vec2(13.,2.8));
   color*=mix(vec3(1.),vec3(1.07,.68,.69),lip);
   color*=1.-.67*mouth-.31*corner-.17*chin;
   color+=vec3(.049,.022,.018)*softMark(f-vec2(4.,770.5),vec2(6.5,1.72));
   float freckle=fract(sin(dot(floor(point.xy*.71),vec2(47.23,17.21)))*1947.3);
   color*=1.-smoothstep(.962,.999,freckle)*blush*.29;
   base=mix(base,max(color,vec3(.001)),visibility*smoothstep(24.,44.,point.z));
 }
`

// Shape the shallow recesses in the shell, its lower EPS rim and the
// elastic anklets using the same height and roughness as the rest of the
// outfit. All dimensions are millimetres in the bind pose.
const ridingDetails = `
 void ridingDetails(inout vec3 base,inout float knit,inout float h,inout float rough,vec3 p){
   vec3 span=fwidth(p);
   float aa=clamp(span.y*.56,.65,12.);
   if(p.y< -725. && p.y> -932.){
     float d=-p.y-754.;
     float sock=smoothstep(-aa,aa,d)*(1.-smoothstep(137.-aa,143.+aa,d));
     float band=abs(d-17.);
     float navy=1.-smoothstep(4.-aa,4.+aa,band);
     float piping=1.-smoothstep(1.85-aa,1.85+aa,abs(d-28.));
     float ribs=cos(p.x*1.72+p.z*.92)*(1.-smoothstep(.57,2.2,span.x+span.z));
     float fold=sin(.26*d+p.z*.043+.7*sin(p.x*.09));
     vec3 yarn=vec3(.64,.68,.69)*(.94+.042*ribs+.068*fold*smoothstep(72.,117.,d));
     yarn=mix(yarn,vec3(.019,.036,.068),navy);
     yarn=mix(yarn,vec3(.028,.155,.46),piping);
     base=mix(base,yarn,sock);
     knit=mix(knit,1.,sock);
     rough=mix(rough,.96,sock);
     h+=sock*(.0016+.00017*ribs+.00063*fold*smoothstep(76.,117.,d));
   }
   // Keep the leather straps, hair, skin and the blue centre stripe.
   if(p.y<851. || max(base.b,base.g)<.12 || p.y>1003.) return;
   float a=atan(abs(p.x)*1.39,-p.z-76.);
   float rear=p.y-902.;
   float q=length(vec2((a-.245-rear*.0029)*98.,rear*.61))-11.7;
   q=min(q,length(vec2((a-.678-rear*.0026)*89.,(rear-4.)*.61))-10.);
   if(a>.91 && a<2.34){
     float side=p.z+78.;
     q=min(q,length(vec2(side*.144,p.y-921.+.088*side))-7.7);
     q=min(q,length(vec2((side-19.)*.19,p.y-944.+.033*side))-5.85);
   }
   if(p.y>943.){
     float top=length(vec2(abs(p.x)-33.+.036*(p.z+91.),(p.z+91.)*.123))-9.2;
     q=min(q,top);
   }
   float footprint=clamp(.38*length(span),.65,9.);
   float bevel=1.-smoothstep(1.8,4.+footprint,abs(q-.42));
   float cut=1.-smoothstep(-footprint,footprint,q);
   float eps=1.-smoothstep(-footprint,footprint,p.y-873.-39.*smoothstep(.85,2.81,a));
   float recess=max(cut,eps);
   vec3 liner=mix(vec3(.005,.007,.009),vec3(.043,.054,.061),.76*bevel+.31*eps);
   base=mix(base*(1.-.26*bevel),liner,recess);
   h+=.0013*bevel-.0046*recess;
   rough=mix(rough,.84,recess);
 }`

// Both LODs use the same packed thread / relief texture, with normal and
// roughness sampled by Three as usual. No second skin pass or screen buffer.
export function textile(mesh: SkinnedMesh, rides: boolean, eyelids: { value: number }) {
  const mat = mesh.material as MeshStandardMaterial
  if (!rides) mat.userData.variant = 'trail-clothing'
  const previous = mat.onBeforeCompile
  const packed = !!mat.userData.tailored && !!mat.roughnessMap
  mat.onBeforeCompile = (shader, renderer) => {
    previous.call(mat, shader, renderer)
    if (!rides) shader.uniforms.eyelids = eyelids
    const pos = 'varying vec3 tailorLocal;\n'
    shader.vertexShader =
      pos +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntailorLocal=position*1000.;',
      )
    shader.fragmentShader =
      pos +
      (rides ? ridingDetails : 'uniform float eyelids;\n') +
      portrait +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
   #include <roughnessmap_fragment>
   ${
     packed
       ? `
   // The tailored roughness separates fabric, bare skin, and rigid surfaces.
   float knit=smoothstep(.712,.855,texelRoughness.g);
   float flesh=(1.-knit)*smoothstep(.49,.58,texelRoughness.g);
   float clothHeight=(texelRoughness.b-.5)*.009;
   float dye=clamp(texelRoughness.r*2.,.13,1.53);
   vec2 thread=vRoughnessMapUv*vec2(346.,502.);
   float sharpThreads=1.-smoothstep(.19,.52,max(fwidth(thread.x),fwidth(thread.y)));
   float twill=sin(6.283*thread.x+1.4*sin(thread.y*3.142))*sin(6.283*thread.y);
   dye*=1.+.145*knit*sharpThreads*twill;
   clothHeight+=.00023*knit*sharpThreads*twill;
   diffuseColor.rgb*=dye;
   ${
     rides
       ? `
   // Matte dyed jersey and tights. Keep the bands and grip tape distinct.
   diffuseColor.rgb*=mix(vec3(1.),vec3(.89,.86,.79),knit);
   ridingDetails(diffuseColor.rgb,knit,clothHeight,roughnessFactor,tailorLocal);
   if(tailorLocal.y<832.){
     portrait(diffuseColor.rgb,tailorLocal+vec3(0.,7.,4.),1.-smoothstep(1.5,3.8,length(vViewPosition)),0.);
   }
   `
       : `
   if(tailorLocal.z<-100.&&tailorLocal.y>98.&&tailorLocal.y<716.){
     float nylon=1.-smoothstep(.19,.52,dye);
     diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.82,.85,.93),vec3(.017,.014,.012),nylon);
   }
   portrait(diffuseColor.rgb,tailorLocal-vec3(0.,0.,114.),1.-smoothstep(1.5,4.,length(vViewPosition)),eyelids);
   `
   }
   `
       : `
   float knit=.88, flesh=.085, clothHeight=0.;
   `
   }
   roughnessFactor=mix(roughnessFactor,.93,knit*.9);
   // Allow woven blacks to keep some fill in open shade.
   diffuseColor.rgb+=knit*vec3(.0046,.0055,.007);
   `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
   #include <normal_fragment_maps>
   vec3 warpX=dFdx(-vViewPosition),warpY=dFdy(-vViewPosition);
   vec3 du=cross(warpY,normal),dv=cross(normal,warpX);
   float orientation=dot(warpX,du);
   vec3 gradient=(dFdx(clothHeight)*du+dFdy(clothHeight)*dv)*sign(orientation)/max(abs(orientation),.00000001);
   normal=normalize(normal-gradient*min(1.,.53/max(.001,length(gradient))));
   `,
        )
        .replace(
          '#include <lights_physical_fragment>',
          `
   #include <lights_physical_fragment>
   material.specularColor*=mix(.92,.16,knit);
   material.specularF90*=mix(.87,.145,knit);
   `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
   // Broad soft grazing response from twisted fibres; attenuate the hard
   // punctual and environment specular terms together, even at sunset.
   float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
   outgoingLight+=totalDiffuse*(knit*.102*rim*rim+flesh*vec3(.09,.029,.013)*rim);
   #include <opaque_fragment>
   `,
        )
  }
}
