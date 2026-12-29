import * as T from 'three'

// Keep each four-vertex leaf cluster centred on its branch. In the
// near models many metre-wide clusters are almost parallel; a varied
// inclination and a drooping tip keep them legible from a rider's height.
// Reuse the quantized attributes for both the colour and depth passes.
function orientLeaves(mesh: T.Mesh) {
  if (
    Array.isArray(mesh.material) ||
    !/^leaves_lod1/.test(mesh.name) ||
    !/^(maple|plane|ginkgo|hazel)_/.test(mesh.material.name)
  )
    return
  const g = mesh.geometry,
    idx = g.index
  const { position, normal, color } = g.attributes
  if (!idx || idx.count * 2 !== position.count * 3 || idx.count % 6 !== 0) return
  const p = new T.Vector3(),
    pivot = new T.Vector3(),
    axis = new T.Vector3()
  const corners: number[] = [],
    rot = new T.Quaternion(),
    hint = new T.Vector3()
  let state = position.count
  const rand = () => ((state = (Math.imul(1664525, state) + 1013904223) | 0) >>> 0) / 4294967296
  for (let i = 0; i < idx.count; i += 6) {
    corners.length = 0
    for (let k = i; k < i + 6; k++) {
      const j = idx.getX(k)
      if (!corners.includes(j)) corners.push(j)
    }
    if (corners.length !== 4) continue
    pivot.set(0, 0, 0)
    for (const j of corners) pivot.add(p.fromBufferAttribute(position, j))
    pivot.multiplyScalar(0.25)
    const azimuth = rand() * 2 * Math.PI
    axis.set(Math.sin(azimuth), 0, Math.cos(azimuth))
    const angle = (rand() - 0.5) * 1.61
    rot.setFromAxisAngle(axis, angle)
    const fold = 0.088 + 0.24 * rand(),
      age = rand()
    const width = 0.78 + rand() * 0.27
    for (let v = 0; v < 4; v++) {
      const j = corners[v]
      p.fromBufferAttribute(position, j).sub(pivot).multiplyScalar(width).applyQuaternion(rot)
      p.y += (v % 2 ? -1 : 1) * fold * p.length()
      p.add(pivot).clampScalar(-1, 1)
      position.setXYZ(j, p.x, p.y, p.z)
      hint
        .fromBufferAttribute(normal, j)
        .applyAxisAngle(axis, 0.65 * angle)
        .normalize()
      normal.setXYZ(j, hint.x, hint.y, hint.z)
      if (color)
        color.setXYZ(
          j,
          color.getX(j) * (0.83 + 0.17 * age),
          color.getY(j) * (0.94 + 0.06 * age),
          color.getZ(j) * (1 - 0.23 * age),
        )
    }
  }
  g.computeBoundingBox()
  g.computeBoundingSphere()
}

// GLTFLoader exposes tevy's _WIND as four floats. Its first three
// channels describe sway, branch phase and flutter. Store those as
// normalized bytes and use the remaining byte for the model's height.
export function preparePlant(mesh: T.Mesh, height: number) {
  const g = mesh.geometry,
    a = g.attributes._wind
  if (!a || a.array instanceof Uint8Array) return
  orientLeaves(mesh)
  const data = new Uint8Array(a.count * 4)
  const gauge = Math.min(255, Math.max(1, Math.round(height * 8)))
  for (let i = 0; i < a.count; i++) {
    data[4 * i] = Math.round(255 * a.getX(i))
    data[4 * i + 1] = Math.round(255 * a.getY(i))
    data[4 * i + 2] = Math.round(255 * a.getZ(i))
    data[4 * i + 3] = gauge
  }
  g.setAttribute('_wind', new T.Uint8BufferAttribute(data, 4, true))
}

// Clear the main camera's view of the rider. A low orbit passes behind
// roadside trunks, so fade each obstructing plant as a unit. In bird view
// only cut through the canopy above the rider. Keep shadows and reflections.
const sightline = new T.Uniform(new T.Vector4(0, 0, 0, 0))
const mainEye = new T.Uniform(new T.Vector3())
const eyeToFoot = new T.Uniform(new T.Vector3())
const eyePoint = new T.Vector3()
export function lookThroughCrowns(
  camera: T.Camera,
  foot: T.Vector3,
  offset: T.Vector3,
  view: number,
  landmark = false,
) {
  if (view === 0) {
    sightline.value.w = 0
    return
  }
  mainEye.value.copy(camera.position)
  eyePoint.copy(foot).add(offset)
  const h = camera.position.y - eyePoint.y
  if (view === 1 || h < 3.3) {
    const dx = eyePoint.x - camera.position.x,
      dz = eyePoint.z - camera.position.z
    eyeToFoot.value.set(dx, dz, 1 / Math.max(0.001, dx * dx + dz * dz))
    // In a narrow portrait frame the orbit can back into an entire crown.
    // Scale the clear space next to the lens with the orbit, not the tree.
    if (landmark) sightline.value.x = T.MathUtils.clamp(Math.hypot(dx, dz) * 0.26, 1.36, 9)
    sightline.value.w = landmark ? -2 : -1
    return
  }
  eyePoint.y += 0.88
  eyePoint.applyMatrix4(camera.matrixWorldInverse).negate()
  sightline.value.set(eyePoint.x, eyePoint.y, eyePoint.z, T.MathUtils.smoothstep(h, 3.3, 8.5))
}
export function trimForeground(s: T.WebGLProgramParametersWithUniforms) {
  s.uniforms.plantFocus = sightline
  s.uniforms.mainEye = mainEye
  s.uniforms.eyeToFoot = eyeToFoot
  const header = 'uniform vec4 plantFocus; uniform vec3 mainEye; varying float hidePlant;\n'
  s.vertexShader =
    header +
    'uniform vec3 eyeToFoot;\n' +
    s.vertexShader.replace(
      '#include <project_vertex>',
      `
    #include <project_vertex>
    hidePlant=0.;
    #ifdef USE_INSTANCING
      if(plantFocus.w<0.&&distance(cameraPosition,mainEye)<.05){
        vec2 anchor=trunk[3].xz-mainEye.xz;
        float t=clamp(dot(anchor,eyeToFoot.xy)*eyeToFoot.z,0.,.9);
        float d=length(anchor-t*eyeToFoot.xy);
        float width=mix(1.55,.74,t);
        hidePlant=1.-smoothstep(width,width+.58,d);
        // Keep low hedges solid in the landmark view. The camera looks
        // directly at the subject, so eye-space y measures clearance.
        if(plantFocus.w < -1.5) {
          float above=smoothstep(-.84,-.37,mvPosition.y);
          float beyond=smoothstep(plantFocus.x,plantFocus.x+1.,-mvPosition.z);
          hidePlant=mix(1.,hidePlant*above,beyond);
        }
      }
    #endif`,
    )
  s.fragmentShader =
    header +
    s.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `
    #include <clipping_planes_fragment>
    if(hidePlant>0.){
      float dith=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
      if(hidePlant>dith)discard;
    }
    if(plantFocus.w>0. && vViewPosition.z<plantFocus.z && distance(cameraPosition,mainEye)<.05){
      float t=vViewPosition.z/plantFocus.z;
      vec2 aim=mix(.41,.93,t)*plantFocus.xy*t;
      vec2 q=(vViewPosition.xy-aim)*vec2(1.,.706);
      float r=2.45+1.37*t;
      float cut=(1.-smoothstep(r,1.48*r,length(q)))*(1.-smoothstep(.84,1.,t))*plantFocus.w;
      float dither=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
      if(cut>dither)discard;
    }`,
    )
}

export const plantClock = new T.Uniform(0)
const wind = `
  #include <begin_vertex>
  #ifdef USE_INSTANCING
    // Use a 512 m period so gusts survive rebasing of the world origin.
    mat4 trunk=modelMatrix*instanceMatrix;
    float at=dot(trunk[3].xz,vec2(.22089323,.85902924));
    float gust=sin(at+plantTime*1.83)+.36*sin(at*.5+plantTime*.91);
    float branch=sin(plantTime*2.33+at+6.28318531*_wind.y);
    float leaf=sin(plantTime*6.27+12.56637*_wind.y+dot(position,vec3(.91,.61,.39)));
    vec3 windDirection=normalize(vec3(1.,.072,.42));
    vec3 tangent=windDirection*mat3(trunk);
    vec3 scale=vec3(dot(trunk[0].xyz,trunk[0].xyz),dot(trunk[1].xyz,trunk[1].xyz),dot(trunk[2].xyz,trunk[2].xyz));
    float h=clamp(_wind.w*31.875*sqrt(scale.y),.27,17.);
    float bend=_wind.x*_wind.x*(.0058*gust+.0027*branch)*h;
    bend+=min(.009,h*.014)*_wind.z*leaf;
    transformed+=tangent*(bend/max(scale,vec3(.000001)));
  #endif
`

export function animatePlant(s: T.WebGLProgramParametersWithUniforms) {
  s.uniforms.plantTime = plantClock
  s.vertexShader =
    'attribute vec4 _wind;uniform float plantTime;\n' +
    s.vertexShader.replace('#include <begin_vertex>', wind)
}
const depths = new WeakMap<T.Material, T.MeshDepthMaterial>()
export function plantDepth(m: T.Material, animate: (s: T.WebGLProgramParametersWithUniforms) => void) {
  let depth = depths.get(m)
  if (!depth) {
    depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
    depth.onBeforeCompile = animate
    depth.customProgramCacheKey = () => (animate === animatePlant ? 'woody-depth' : 'reed-depth')
    depths.set(m, depth)
  }
  return depth
}

// The CSM chunk calls RE_Direct with the already shadowed radiance and
// blends the reflected light at split boundaries. Use that same path for
// transmission, including when baking the far canopy in a clear sky.
const passLight = `
  #include <lights_physical_pars_fragment>
  void thinLeafLight(const in IncidentLight light,const in vec3 p,const in vec3 n,const in vec3 eye,
    const in vec3 clearNormal,const in PhysicalMaterial material,inout ReflectedLight total){
    RE_Direct_Physical(light,p,n,eye,clearNormal,material,total);
    float cosine=dot(n,light.direction);
    float forward=pow(max(0.,dot(eye,-light.direction)),4.);
    float thin=.044*(1.-abs(cosine))+(.062+.093*forward)*max(0.,-cosine);
    total.directDiffuse+=material.diffuseColor*light.color*thin*vec3(1.04,1.17,.63);
  }
  #undef RE_Direct
  #define RE_Direct thinLeafLight
`
export function leafLight(s: T.WebGLProgramParametersWithUniforms) {
  s.fragmentShader = s.fragmentShader
    .replace('#include <lights_physical_pars_fragment>', passLight)
    .replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      // A cluster of needles intercepts some sky even when the polygon
      // representing it faces away from the sun.
      normal=normalize(normal+mat3(viewMatrix)*vec3(0.,.215,0.));
    `,
    )
    .replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      diffuseColor.rgb*=vec3(1.085,1.183,1.024);
    `,
    )
}
