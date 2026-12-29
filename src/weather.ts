import { Uniform, Color, type Material, type WebGLProgramParametersWithUniforms } from 'three'

export const conditions = ['fair', 'cloudy', 'rain', 'mist', 'snow'] as const
export type Condition = (typeof conditions)[number]
export const conditionsKo: Record<Condition, string> = {
  fair: '맑음',
  cloudy: '흐림',
  rain: '비',
  mist: '안개',
  snow: '눈',
}

// Intensities relative to each time of day's existing exposure. A single
// overcast panorama serves all four diffuse skies, with direct sun, diffuse
// irradiance, droplet scattering and extinction controlled separately.
export const weatherProfiles = {
  fair: { sun: 1, sky: 1, tint: 0xffffff, horizon: 0xffffff, mist: 0, air: 0, fill: 1 },
  cloudy: { sun: 0.16, sky: 0.81, tint: 0xc4d3e1, horizon: 0xbac8d3, mist: 0.18, air: 0.00158, fill: 1.76 },
  rain: { sun: 0.038, sky: 0.53, tint: 0x9eafc6, horizon: 0x909fb1, mist: 0.33, air: 0.00415, fill: 1.32 },
  mist: { sun: 0.1, sky: 1.13, tint: 0xdfebef, horizon: 0xcdd5d4, mist: 0.95, air: 0.0248, fill: 1.73 },
  snow: { sun: 0.09, sky: 1.28, tint: 0xd0dfec, horizon: 0xc9d6e0, mist: 0.65, air: 0.0086, fill: 1.82 },
}
export const atmosphere = {
  airDensity: new Uniform(0.00074),
  skyTint: new Uniform(new Color(0xffffff)),
  skyVeil: new Uniform(0),
  skyMist: new Uniform(new Color(0xb5c8dc)),
  rainAmount: new Uniform(0),
  snowAmount: new Uniform(0),
  travelTime: new Uniform(0),
  distanceSoftness: new Uniform(0.85),
}

// Reuse sampled albedo/porosity on scanned surfaces. For inexpensive roofs
// and vegetation use normal, slope and a broad spatial breakup instead.
export function deposition(shader: WebGLProgramParametersWithUniforms, material: Material, plant: boolean) {
  const tag: string = material.userData.variant ?? ''
  const road = !!material.userData.puddle
  const grass = plant || tag === 'ground-litter' || tag === 'grass-blades' || tag === 'river-reeds'
  const land = tag === 'surveyed-ground'
  if (
    !road &&
    !land &&
    !grass &&
    ![
      'street',
      'street-lit',
      'ballast',
      'outdoor-surfaces',
      'roof',
      'wear-grass',
      'wear-verge',
      'wear-stone',
    ].includes(tag)
  )
    return
  const worn = tag.startsWith('wear-')
  const patches = land
    ? '(.35*big+.27*fine+.38*micro)'
    : worn
      ? '(.34*patches+.34*fine+.32*broad)'
      : '(.52+.22*sin(layerPoint.x*1.718+layerPoint.y*.7)+.14*cos(layerPoint.z*2.957))'
  shader.uniforms.snowCover = atmosphere.snowAmount
  shader.uniforms.slick = atmosphere.rainAmount
  shader.fragmentShader =
    'uniform float snowCover,slick;\n' +
    shader.fragmentShader.replace(
      '#include <lights_physical_fragment>',
      `
    if(snowCover>.01){
      vec3 layerPoint=cameraPosition-vViewPosition*mat3(viewMatrix);
      float facingUp=clamp((nonPerturbedNormal*mat3(viewMatrix)).y,0.,1.);
      float clumpsUnderfoot=${patches};
      float lay=snowCover*(.55+.66*clumpsUnderfoot)*smoothstep(.16,.94,facingUp);
      ${
        grass
          ? `
      lay=max(lay*.82,snowCover*.53*smoothstep(.36,.68,clumpsUnderfoot));
      `
          : ''
      }
      ${
        road
          ? `
      lay*=rain;
      // The exposed strip between sparse edges stays passable.
      lay*=.15+.52*smoothstep(.38,.612,clumpsUnderfoot);
      `
          : ''
      }
      ${land ? 'lay*=1.-.70*saturated;' : ''}
      float snowMix=smoothstep(.055,.71,lay);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.741,.81)*(.74+.29*clumpsUnderfoot),snowMix*.91);
      roughnessFactor=mix(roughnessFactor,.94,snowMix);
    }
    ${
      !road
        ? `
    if(slick>.01){
      diffuseColor.rgb*=1.-slick*.178;
      roughnessFactor=mix(roughnessFactor,.49,slick*.45);
    }
    `
        : ''
    }
    #include <lights_physical_fragment>
 `,
    )
}

// 0.5% residual contrast is below the visibility of these small objects.
// Use forward depth for solid geometry (as in fog_fragment), not sphere
// distance. Billboards use radial extinction and have their own cutoff.
export function fogLimit(density: number) {
  if (density < 0.002) return Infinity
  let lo = 160,
    hi = 2700
  for (let i = 0; i < 13; i++) {
    const d = 0.5 * (lo + hi)
    const k = Math.max(0, Math.min(1, (d - 60) / 880))
    const optical = density * (d - 12) * (0.49 + 0.61 * k * k * (3 - 2 * k))
    if (optical > 5.3) hi = d
    else lo = d
  }
  return hi
}
