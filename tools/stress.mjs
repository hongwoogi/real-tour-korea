// Rebuild the same views at alternating quality. On return to the original
// viewpoint the number of live objects should settle, not grow per toggle.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || (!existsSync(chromium.executablePath()) ? 'chrome' : undefined),
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-precise-memory-info'],
})
const rows = []
try {
  const page = await browser.newPage({ viewport: { width: 1296, height: 782 } })
  const faults = []
  page.on('pageerror', (e) => faults.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') faults.push(e.text().slice(0, 260))
  })
  const cdp = await page.context().newCDPSession(page)
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype
    const info = proto.getProgramInfoLog
    window.shaderWarnings = []
    proto.getProgramInfoLog = function (program) {
      const log = info.apply(this, arguments)
      if (log && shaderWarnings.length < 4) {
        const sources = this.getAttachedShaders(program).map((s) => this.getShaderSource(s))
        shaderWarnings.push({ log, sources })
      }
      return log
    }
  })
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
  await page.waitForFunction(() => window.world?.scenery, null, { timeout: 80000 })
  await page.click('#book')
  const snapshot = async (label) => {
    await cdp.send('HeapProfiler.collectGarbage')
    const usage = await cdp.send('Runtime.getHeapUsage')
    const row = await page.evaluate(() => {
      const { renderer: r, lights, visibility, chunks } = world
      const { geometries, textures } = r.info.memory
      return {
        geometries,
        textures,
        shaders: r.info.programs.length,
        registered: lights.csm.shaders.size,
        active: visibility.active,
        all: visibility.tested,
        sections: chunks.size,
        tiles: [...route.atlas.local].length,
        glError: r.getContext().getError(),
      }
    })
    if (row.glError !== 0) throw Error('WebGL error ' + row.glError)
    const js = +(usage.usedSize / 1048576).toFixed(1),
      external = +(usage.backingStorageSize / 1048576).toFixed(1)
    rows.push({ label, ...row, js, external })
    console.log(
      label,
      row.geometries,
      'geometries',
      row.textures,
      'textures',
      row.shaders,
      'shaders',
      row.registered,
      'CSM',
      row.active + '/' + row.all,
      'instances',
      js,
      'heap',
      external,
      'external MiB',
    )
  }
  const place = async (m, high) =>
    page.evaluate(
      async ({ m, high }) => {
        world.setQuality(high)
        const p = route.pos(m)
        await route.atlas.prepare(p.x, p.z)
        render(m)
        await new Promise(requestAnimationFrame)
        render(m)
      },
      { m, high },
    )
  await snapshot('start')
  for (let i = 0; i < 4; i++) {
    await place(36500, false)
    await snapshot('low-' + i)
    await place(103630, true)
    await snapshot('town-' + i)
    for (const [m, name] of [
      [250401, 'pass'],
      [253433, 'orchard'],
      [501982.129, 'greenhouses'],
      [319815.129, 'rice'],
      [341433.129, 'junction'],
    ]) {
      await place(m, true)
      await snapshot(name + '-' + i)
    }
    await place(0, true)
    await snapshot('back-' + i)
  }
  const motion = await page.evaluate(async () => {
    const samples = []
    for (let m = 0; m < 480; m += 0.64) {
      await new Promise(requestAnimationFrame)
      const start = performance.now()
      render(m)
      samples.push({ m: Math.round(m), ms: +(performance.now() - start).toFixed(1) })
    }
    samples.sort((a, b) => b.ms - a.ms)
    return {
      p50: samples[Math.floor(samples.length * 0.5)].ms,
      p95: samples[Math.floor(samples.length * 0.05)].ms,
      p99: samples[Math.floor(samples.length * 0.01)].ms,
      longest: samples.slice(0, 10),
    }
  })
  console.log('CPU + render submission (ms)', JSON.stringify(motion))
  await snapshot('after 480 metres')
  await fs.mkdir('.cache', { recursive: true })
  const warnings = await page.evaluate(() => shaderWarnings)
  if (warnings.length) await fs.writeFile('.cache/shader-warnings.json', JSON.stringify(warnings))
  console.log('Shader log entries', warnings.length)
  await fs.writeFile(process.argv[2] ?? '.cache/stress.json', JSON.stringify({ rows, motion }, null, 2))
  if (faults.length) throw Error(faults.join('\n'))
  const warm = rows.filter((r) => r.label.startsWith('back-'))
  for (const name of ['geometries', 'textures', 'shaders', 'registered']) {
    if (warm.at(-1)[name] > warm[1][name] + 1) throw Error('Live ' + name + ' grow with quality changes')
  }
} finally {
  await browser.close()
}
