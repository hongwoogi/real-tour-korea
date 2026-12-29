// Depth-gated disk filter folded into the existing resolve. Reject nearer
// samples, particularly at the edges of the rider, canopy and railings.
// No secondary scene render, colour pyramid or history buffer.
export function distanceFilter(compact = false) {
  const taps = compact
    ? [
        [0.41, 0.62],
        [-0.62, 0.41],
        [-0.41, -0.62],
        [0.62, -0.41],
      ]
    : [
        [0.33, 0.12],
        [-0.31, 0.23],
        [0.02, -0.44],
        [0.74, -0.51],
        [0.75, 0.49],
        [-0.26, 0.88],
        [-0.94, -0.03],
        [-0.53, -0.72],
      ]
  return `
  uniform float distanceSoftness;
  vec4 softSample(vec2 xy, float cutoff){
    float z=-getViewZ(readDepth(xy));
    float weight=smoothstep(cutoff*.52,cutoff,z);
    return vec4(texture2D(inputBuffer,xy).rgb*weight,weight);
  }
  vec3 softenDistance(vec3 base,vec2 xy,float metre){
    float limit=smoothstep(29.,193.,metre);
    float radius=distanceSoftness*(1.63*limit+.98*smoothstep(135.,595.,metre));
    // The sky is already filtered by the HDR sampler. Keep the solar disk.
    radius*=1.-.80*smoothstep(2490.,2675.,metre);
    if(radius<.04)return base;
    vec2 extent=texelSize*radius*clamp(1./(texelSize.y*882.),.78,1.86);
    float cutoff=min(112.,metre*.71);
    vec4 colourSum=vec4(base,${compact ? '1.81' : '1.32'});
    colourSum.rgb*=colourSum.a;
    ${taps.map(([x, y]) => 'colourSum+=softSample(xy+vec2(' + x + ',' + y + ')*extent,cutoff);').join('\n')}
    return mix(base,colourSum.rgb/colourSum.a,smoothstep(.04,.76,radius));
  }`
}
