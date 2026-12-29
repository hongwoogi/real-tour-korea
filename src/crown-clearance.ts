import * as T from 'three'

// A short survey tree scaled uniformly from a mature specimen can hang
// into the path. Use a higher branching point on the verge only. Both
// variants retain the location and total tree height. The bulk of a tree
// (indices, colours, normals, wind, texture) stays shared with the source.
const variants = new WeakMap<T.BufferGeometry, Map<number, T.BufferGeometry>>()
export function clearBranches(model: T.Mesh, yMin: number, height: number, branch: number) {
  const g = model.geometry
  if (!branch || !g.hasAttribute('_wind')) return g
  let bank = variants.get(g)
  if (!bank) variants.set(g, (bank = new Map()))
  const found = bank.get(branch)
  if (found) return found
  // These models are upright with a separate translation/scale per node.
  const m = model.matrixWorld.elements,
    scale = m[5],
    base = m[13] - yMin
  if (Math.abs(m[1]) + Math.abs(m[9]) > 1e-6 || scale <= 0) return g
  const trimmed = new T.BufferGeometry()
  for (const [k, a] of Object.entries(g.attributes)) trimmed.setAttribute(k, a)
  trimmed.index = g.index
  trimmed.groups = g.groups
  const p = g.attributes.position,
    out = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const t = (base + p.getY(i) * scale) / height
    const altered = t < 0.18 ? (t * branch) / 0.18 : branch + ((t - 0.18) * (1 - branch)) / 0.82
    out[3 * i] = p.getX(i)
    out[3 * i + 1] = (height * altered - base) / scale
    out[3 * i + 2] = p.getZ(i)
  }
  trimmed.setAttribute('position', new T.BufferAttribute(out, 3))
  bank.set(branch, trimmed)
  return trimmed
}

// Account for a trunk rooted on a bank below the riding surface. Extremely
// short crowns also become narrower, so their branches stay behind the kerb.
export function vergeCrown(h: number, width: number, gap: number, above: number) {
  if (gap > h * width * 0.62 + 1.1) return { width, branch: 0 }
  const amount = (3.04 + above) / h
  const branch = amount <= 0.18 ? 0 : amount <= 0.435 ? 0.45 : 0.64
  const spread = width * (branch === 0.64 ? 0.72 : branch ? 0.88 : 1)
  return {
    width: amount > 0.627 ? Math.max(0.36, Math.min(spread, (gap - 0.13) / (0.57 * h))) : spread,
    branch,
  }
}
