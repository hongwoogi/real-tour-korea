// Repeatable foreground test. Sample the JS heap after GC, count native WebGL
// buffers and report submitted triangles (including shadow and reflection passes).
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
// Chromium can report private process memory independently from V8 and
// WebGL. Mark the page to distinguish its renderer from browser spare tabs.
async function processMemory(browser, page) {
  const cdp = await browser.newBrowserCDPSession()
  const events = []
  const tag = 'leaffish-memory'
  try {
    cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value))
    await cdp.send('Tracing.start', {
      traceConfig: {
        includedCategories: ['disabled-by-default-memory-infra', 'blink.user_timing'],
        excludedCategories: ['*'],
        memoryDumpConfig: { triggers: [] },
      },
      transferMode: 'ReportEvents',
    })
    try {
      await page.evaluate((name) => {
        performance.mark(name)
        performance.clearMarks(name)
      }, tag)
      await cdp.send('Tracing.requestMemoryDump', { deterministic: true, levelOfDetail: 'light' })
    } finally {
      const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve))
      await cdp.send('Tracing.end')
      await done
    }
    const renderer = events.find((e) => e.name === tag)?.pid
    const gpu = events.find((e) => e.name === 'process_name' && e.args.name === 'GPU Process')?.pid
    function memory(pid) {
      const event = events.findLast(
        (e) => e.pid === pid && e.args?.dumps?.process_totals?.private_footprint_bytes,
      )
      return event
        ? +(parseInt(event.args.dumps.process_totals.private_footprint_bytes, 16) / 1048576).toFixed(1)
        : null
    }
    return { rendererPrivateMiB: memory(renderer), gpuProcessPrivateMiB: memory(gpu) }
  } finally {
    await cdp.detach()
  }
}

const browser = await chromium.launch({
  channel:
    process.env.PW_CHANNEL ||
    (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined),
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-precise-memory-info'],
})
const out = []
try {
  for (const small of [false, true]) {
    const page = await browser.newPage({
      isMobile: small,
      hasTouch: small,
      deviceScaleFactor: small ? 2 : 1,
      viewport: small ? { width: 390, height: 844 } : { width: 1296, height: 782 },
    })
    const faults = []
    page.on('pageerror', (err) => faults.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') faults.push(msg.text().slice(0, 500))
    })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable')
    await page.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype,
        bytes = new WeakMap()
      // Approximate uncompressed storage for texStorage2D + renderbuffers.
      // This is a logical lower bound on allocations, not total GPU/RSS.
      const textures = new WeakMap(),
        renderbuffers = new WeakMap()
      const targets = {},
        objects = {}
      let active = 33984
      const texUnit = proto.activeTexture
      proto.activeTexture = function (unit) {
        active = unit
        return texUnit.apply(this, arguments)
      }
      const texBind = proto.bindTexture,
        texDelete = proto.deleteTexture,
        texStorage = proto.texStorage2D
      const rbBind = proto.bindRenderbuffer,
        rbDelete = proto.deleteRenderbuffer
      window.gpuBytes = window.rbBytes = window.texBytes = 0
      const pixel = (format) =>
        ({ 33321: 1, 33323: 2, 33325: 2, 33326: 4, 34842: 8, 34836: 16, 32849: 3, 33189: 2, 36168: 1 })[
          format
        ] ?? 4
      proto.bindTexture = function (target, obj) {
        targets[active * 65536 + target] = obj
        return texBind.apply(this, arguments)
      }
      // Three.js allocates render targets with texImage2D and inputs with
      // texStorage2D. Track live mutable faces separately for comparability.
      const mutable = new WeakMap(),
        upload = proto.texImage2D
      window.targetBytes = 0
      proto.texImage2D = function (target, level, format, width, height) {
        const face = target >= 34069 && target <= 34074
        const obj = targets[active * 65536 + (face ? 34067 : target)]
        if (obj && arguments.length >= 9) {
          let sizes = mutable.get(obj)
          if (!sizes) {
            sizes = new Map()
            mutable.set(obj, sizes)
          }
          const k = target * 1024 + level
          const n = width * height * pixel(format)
          window.targetBytes += n - (sizes.get(k) || 0)
          sizes.set(k, n)
        }
        return upload.apply(this, arguments)
      }
      proto.deleteTexture = function (obj) {
        if (mutable.has(obj)) {
          for (const n of mutable.get(obj).values()) window.targetBytes -= n
          mutable.delete(obj)
        }
        window.texBytes -= textures.get(obj) || 0
        textures.delete(obj)
        return texDelete.apply(this, arguments)
      }
      proto.texStorage2D = function (target, levels, format, width, height) {
        const obj = targets[active * 65536 + target]
        if (obj) {
          let n = 0
          const compressed = [33776, 33777, 35916, 35917].includes(format)
            ? 8
            : [33778, 33779, 35918, 35919, 36492, 36493].includes(format)
              ? 16
              : 0
          for (let i = 0; i < levels; i++) {
            const a = Math.max(1, width >> i),
              b = Math.max(1, height >> i)
            n += compressed ? Math.ceil(a / 4) * Math.ceil(b / 4) * compressed : a * b * pixel(format)
          }
          if (target === 34067) n *= 6
          window.texBytes += n - (textures.get(obj) || 0)
          textures.set(obj, n)
        }
        return texStorage.apply(this, arguments)
      }
      proto.bindRenderbuffer = function (t, b) {
        objects[t] = b
        return rbBind.apply(this, arguments)
      }
      proto.deleteRenderbuffer = function (b) {
        window.rbBytes -= renderbuffers.get(b) || 0
        renderbuffers.delete(b)
        return rbDelete.apply(this, arguments)
      }
      for (const method of ['renderbufferStorage', 'renderbufferStorageMultisample']) {
        const backup = proto[method]
        proto[method] = function (t, ...args) {
          const b = objects[t]
          if (b) {
            const [format, w, h] = args.slice(-3)
            const n = w * h * pixel(format) * (args.length === 4 ? Math.max(1, args[0]) : 1)
            window.rbBytes += n - (renderbuffers.get(b) || 0)
            renderbuffers.set(b, n)
          }
          return backup.apply(this, arguments)
        }
      }
      const bind = proto.bindBuffer,
        alloc = proto.bufferData,
        remove = proto.deleteBuffer
      const current = {}
      proto.bindBuffer = function (target, object) {
        current[target] = object
        return bind.apply(this, arguments)
      }
      proto.bufferData = function (target, data) {
        const b = current[target]
        if (b) {
          const n = typeof data === 'number' ? data : data.byteLength
          window.gpuBytes += n - (bytes.get(b) || 0)
          bytes.set(b, n)
        }
        return alloc.apply(this, arguments)
      }
      proto.deleteBuffer = function (b) {
        window.gpuBytes -= bytes.get(b) || 0
        bytes.delete(b)
        return remove.apply(this, arguments)
      }
    })
    await page.goto(
      'http://127.0.0.1:' +
        (process.env.PORT || 5173) +
        '/?inspect' +
        (process.env.OFFLINE ? '&offline' : ''),
    )
    await page.waitForFunction(() => window.world?.scenery, null, { timeout: 100000 })
    const row = {
      device: small ? 'touch' : 'desktop',
      resolution: await page.evaluate(() => [
        world.renderer.domElement.width,
        world.renderer.domElement.height,
      ]),
    }
    await page.evaluate(() => {
      world.renderer.info.autoReset = false
      window.profileFrame = async (at, seconds) => {
        trip.browse(at)
        const deadline = performance.now() + 35000
        while (
          Math.abs(world.prev - at) > 0.3 ||
          route.atlas.online.state === 'loading' ||
          world.scenery.revision !== route.atlas.online.revision
        ) {
          if (performance.now() > deadline) throw Error('Scene did not settle near ' + at)
          await new Promise(requestAnimationFrame)
        }
        trip.mode(true, true)
        const start = performance.now(),
          times = [],
          calls = [],
          tris = []
        const info = world.renderer.info
        let prev = start
        while (performance.now() - start < 1000 * (seconds + 0.6)) {
          const time = await new Promise(requestAnimationFrame)
          if (time > start + 600) {
            times.push(time - prev)
            calls.push(info.render.calls)
            tris.push(info.render.triangles)
          }
          prev = time
          info.reset()
        }
        trip.mode(true, false)
        const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
        times.sort((x, y) => x - y)
        return {
          at,
          layer: route.atlas.online.state,
          buildings: route.atlas.online.count,
          shadowPixels: world.lights.csm.lights.map((l) => l.shadow.mapSize.x),
          fps: +(1000 / mean(times)).toFixed(1),
          p95ms: +times[Math.floor(0.95 * times.length)].toFixed(1),
          calls: Math.round(mean(calls)),
          triangles: Math.round(mean(tris)),
          ...info.memory,
          loadedTiles: Array.from(world.route.atlas.local).length,
          materials: world.lights.csm.shaders.size,
          targetMiB: +(targetBytes / 1048576).toFixed(1),
          textureMiB: +(texBytes / 1048576).toFixed(1),
          renderbufferMiB: +(rbBytes / 1048576).toFixed(1),
          glBufferMiB: +(gpuBytes / 1048576).toFixed(1),
          ms: +performance.now().toFixed(0),
        }
      }
    })
    const samples = []
    const locations = process.argv.includes('--rural')
      ? [36500, 248600, 250401, 253433, 319815.129, 341433.129, 495561.129, 501982.129, 551816.129, 36500]
      : [0, 4500, 6680, 36500, 141000, 590805.031, 4500]
    for (const m of locations) {
      const sample = await page.evaluate((at) => window.profileFrame(at, at === 4500 ? 4 : 2.7), m)
      await cdp.send('HeapProfiler.collectGarbage')
      const metrics = await cdp.send('Performance.getMetrics')
      const usage = await cdp.send('Runtime.getHeapUsage')
      sample.backingMiB = +(usage.backingStorageSize / 1048576).toFixed(1)
      sample.jsHeapMiB = +(metrics.metrics.find((a) => a.name === 'JSHeapUsedSize').value / 1048576).toFixed(
        1,
      )
      Object.assign(sample, await processMemory(browser, page))
      samples.push(sample)
      console.log(
        row.device,
        sample.at,
        'm',
        sample.fps,
        'fps',
        sample.rendererPrivateMiB,
        'MiB renderer private',
        sample.jsHeapMiB,
        'MiB heap',
        sample.backingMiB,
        'MiB external',
        sample.glBufferMiB,
        'MiB buffers',
        sample.textureMiB,
        'MiB tex',
        sample.targetMiB,
        'MiB mutable',
        sample.renderbufferMiB,
        'MiB rb',
        sample.materials,
        'registered',
        sample.calls,
        'draws',
        sample.triangles,
        'triangles',
      )
    }
    row.samples = samples
    out.push(row)
    await page.close()
    if (faults.length) throw new Error(faults.join('\n'))
  }
  await fs.mkdir('.cache', { recursive: true })
  await fs.writeFile(process.argv[2] || '.cache/profile.json', JSON.stringify(out, null, 2))
} finally {
  await browser.close()
}
