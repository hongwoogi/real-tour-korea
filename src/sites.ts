// [easting, southward distance, tolerance] in local metres. A hand-built
// landmark can span several footprints in the online address layer. Use an
// interior point for each wing so neighbouring buildings are still drawn.
export const special: [number, number, number][] = [
  [23115, -365, 4],
  [23758, 214, 4],
  [200.75, -75.75, 3], // Ara terminal, OSM 456917546
  [330.54, -104.61, 2], // Ara Tower east wing
  [27198, 2720.5, 3], // Seoul Marina, OSM 628566353
  [29721, 4394, 17],
  [27427, 3048, 40],
  [28452, 3811, 12],
  [28575, 3630, 12],
  [28631, 3587, 12],
  [40802.75, 3259.325, 4], // J-Bug, OSM 275617366
  [44070, 5278, 22],
  [61181, 4100, 6],
  [61172.18, 4109.5, 1.68], // Neungnae west platform
  [77762.5, 7072.75, 2], // Yangpyeong museum (1042815926)
  [83055.75, 17239.92, 3], // Ipo
  [88424.5, 25921, 4], // Yeoju office inside the culture centre
  [95142.73, 31388.07, 3], // Culture hall (625717428)
  [106690.5, 49889.1, 2.36], // Binae
  [122814.72, 78899.61, 3], // Multang open roof (1493317539)
  [126626.77, 89648.76, 3], // Ihwaryeong lodge
  [136480.84, 100257.62, 2], // Buljeong station, two adjoining footprints
  [136477.72, 100250.26, 2],
  [166611, 190581.5, 3], // The ARC, OSM 609715811
  [174593.75, 241715.75, 3], // Changnyeong–Haman office, OSM 1341208988
  [215391, 260093, 15],
  [211098, 271080, 14],
  [211183, 271012, 13],
  [211180, 271069, 9],
]
export const replaced = (x: number, z: number) =>
  special.some(([cx, cz, r]) => Math.abs(cx - x) < r && Math.abs(cz - z) < r)
// Two OSM 쉼터 outlines also arrive in the generic building export.
// They are riverside decks. Do not attach a predicted building height.
export function deckFor(outline: number[]) {
  const x = outline[0] * 0.5,
    z = outline[1] * 0.5
  if (Math.min(Math.abs(x - 23115), Math.abs(x - 23758)) > 40 || Math.abs(z) > 400) return
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity
  for (let i = 0; i < outline.length; i += 2) {
    x0 = Math.min(x0, outline[i])
    x1 = Math.max(x1, outline[i])
    z0 = Math.min(z0, outline[i + 1])
    z1 = Math.max(z1, outline[i + 1])
  }
  const u = (x0 + x1) * 0.25,
    v = (z0 + z1) * 0.25
  for (let i = 0; i < 2; i++) {
    const [cx, cz, r] = special[i]
    if (Math.abs(cx - u) < r && Math.abs(cz - v) < r) return i === 0 ? '염강' : '염창'
  }
}
// Stable half-metre vertices of the two register-identified station outlines.
export function metroName(p: number[]) {
  if (p.length === 8 && p[0] === 434373 && p[1] === 506466) return '금곡역'
  if (p.length === 18 && p[0] === 433610 && p[1] === 508452) return '동원역'
}
