import { createServer } from 'vite'
import { spawn } from 'node:child_process'
const port = Number(process.env.VERIFY_PORT || 5197)
const host = await createServer({
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null },
  cacheDir: '.cache/map-vite',
})
const cases = [
  ['walking', 'walk-check.mjs'],
  ['routing', 'clearance.mjs'],
  ['junctions', 'joins.mjs'],
  ['shoulders', 'joins.mjs', '--shoulders'],
  ['grade', 'grade.mjs'],
  ['bridges', 'obstacles.mjs'],
  ['decks', 'ride-decks.mjs'],
  ['ramps', 'obstacles.mjs', '--ramps'],
  ['scenery', 'joins.mjs', '--scenery'],
  ['frontage', 'frontage.mjs'],
  ['lamps', 'lamps.mjs'],
  ['stops', 'stops-check.mjs'],
  ['tunnels', 'tunnels.mjs'],
  ['ponds', 'ponds-check.mjs'],
  ['railways', 'rail-check.mjs'],
  ['transmission', 'wire-check.mjs'],
]
const tasks = process.argv.slice(2)
if (tasks.some((k) => !cases.some(([name]) => name === k)))
  throw Error('Checks available: ' + cases.map((x) => x[0]).join(', '))
const failed = []
try {
  await host.listen()
  for (const [name, script, ...args] of cases) {
    if (tasks.length && !tasks.includes(name)) continue
    console.log('[map]', name)
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['tools/' + script, '0', '0', ...args], {
        windowsHide: true,
        stdio: 'inherit',
        env: { ...process.env, PORT: port.toString() },
      })
      child.once('error', reject)
      child.once('exit', resolve)
    })
    if (code !== 0) failed.push(name)
  }
} finally {
  await host.close()
}
if (failed.length) throw Error('Map checks failed: ' + failed.join(', '))
