// One full cycle of the hiker animation covers 1.53 metres. Heel contacts
// occur at 10% and 60% of the clip. Start with both feet near the middle
// so the first impact follows a half step of real travel.
export const stepLength = 1.53 / 2
export const walkPhase = (metres: number) => (0.85 + metres / (2 * stepLength)) % 1
export const footfalls = (metres: number) => Math.floor(metres / stepLength + 0.5)
