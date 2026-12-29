export type LampPacket = [labels: string[], values: number[]]
export type SurveyLamp = { x: number; z: number; id: string }
export class LampSurvey {
  private packed: Uint16Array
  private labels: string[]
  constructor(
    private ox: number,
    private oz: number,
    [labels, values]: LampPacket,
  ) {
    this.packed = new Uint16Array(values)
    this.labels = labels
  }
  *near(cx: number, cz: number, range: number): Generator<SurveyLamp> {
    const p = this.packed
    for (let i = 0; i < p.length; i += 4) {
      const x = this.ox + p[i] * 0.1,
        z = this.oz + p[i + 1] * 0.1
      if ((cx - x) ** 2 + (cz - z) ** 2 > range * range) continue
      yield { x, z, id: this.labels[p[i + 2]] + p[i + 3] }
    }
  }
}

export type PlacedLamp = SurveyLamp & { y: number; osm: number; shift: number; deck: boolean; height: number }
export const lampPower = { value: 0 }
