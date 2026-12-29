// Render painted window grids during asset preparation so a ride never
// retains six extra canvas backings or needs a UI thread to paint them.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import { compress } from './compress.mjs'
const channel =
  process.env.PW_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined)
const browser = await chromium.launch({ channel })
try {
  const page = await browser.newPage()
  for (const [i, name] of ['facade0', 'facade1', 'facade2', 'facade3', 'glass', 'gold'].entries()) {
    const png = await page.evaluate((kind) => {
      const gold = kind === 5
      const random = (seed) => () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return seed / 4294967296
      }
      const canvas = document.createElement('canvas')
      canvas.width = 768
      canvas.height = kind < 4 ? 768 : 1024
      const c = canvas.getContext('2d')
      if (kind < 4) {
        const seed = random(2908 + kind),
          glass = kind === 3,
          industry = kind === 2
        c.fillStyle = industry ? '#a7a297' : glass ? '#555e60' : '#c9c5b9'
        c.fillRect(0, 0, 768, 768)
        const grid = 8
        for (let j = 0; j < grid; j++) {
          const y = 96 * j
          for (let i = 0; i < grid; i++) {
            const x = 96 * i
            if (industry && j % 3 !== 1) {
              for (let k = 0; k < 96; k += 8) {
                c.fillStyle = k % 16 ? '#e2e0d9' : '#d7d5cd'
                c.fillRect(x + k, y, 7, 96)
              }
              continue
            }
            const open = seed()
            const shade = glass ? 0 : 0.25
            c.fillStyle = 'rgba(243,243,228,' + shade + ')'
            c.fillRect(x, y, 94, 96)
            const wide = kind === 1 && i % 4 < 2
            const w = wide ? 94 : glass ? 95 : 67
            const h = wide ? 75 : glass ? 87 : 57
            const u = x + (96 - w) * 0.5,
              v = y + 9
            c.fillStyle = '#353d41'
            c.fillRect(u - 2, v - 3, w + 3, h + 2)
            const gradient = c.createLinearGradient(0, v, 0, v + h)
            gradient.addColorStop(0, glass ? '#687f8c' : '#445866')
            gradient.addColorStop(1, open > 0.4 ? '#304554' : '#657787')
            c.fillStyle = gradient
            c.fillRect(u, v, w, h)
            c.fillStyle = open < 0.4 ? '#b7b1a2' : '#9a9e9b'
            c.fillRect(u, v, w, (h - 4) * Math.pow(seed(), 3.1))
            const n = wide ? 4 : glass ? 2 : 3
            for (let k = 0; k <= n; k++) {
              c.fillStyle = glass ? '#373f43' : '#b9bdb8'
              c.fillRect(u + (k * w) / n - 1, v, 2, h)
            }
            c.fillStyle = glass ? '#3d484c' : '#a9adaa'
            c.fillRect(u, v + h * 0.72, w, 3)
            c.fillRect(u, v + h - 2, w, 3)
            if (!glass) {
              c.fillStyle = '#726f69'
              c.fillRect(u - 2, v + h + 2, w + 4, 2)
              c.fillStyle = '#e7e3d9'
              c.fillRect(u - 2, v + h, w + 4, 2)
            }
            if (!glass && seed() < 0.24) {
              c.fillStyle = '#57544d'
              c.fillRect(x + 11, y + 64, 23, 19)
              c.fillStyle = '#eee9dc'
              c.fillRect(x + 9, y + 62, 23, 18)
              c.fillStyle = '#827e74'
              c.beginPath()
              c.arc(x + 21, y + 71, 7, 0, Math.PI * 2)
              c.fill()
            }
          }
          c.fillStyle = glass ? '#414d54' : '#a8a99e'
          c.fillRect(0, y + 93, 768, 3)
          c.fillStyle = '#edf0e9'
          c.fillRect(0, y + 94, 768, 1)
        }
        for (let n = 0; n < 30000; n++) {
          c.fillStyle = n % 2 ? '#ffffff0e' : '#0000000d'
          c.fillRect(seed() * 768, seed() * 768, 2, 2)
        }
      } else {
        const r = random(8823)
        c.fillStyle = gold ? '#645640' : '#4c5a63'
        c.fillRect(0, 0, 768, 1024)
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 16; j++) {
            const x = i * 48,
              y = j * 64
            c.fillStyle = gold ? '#b77423' : '#677f90'
            c.fillRect(x + 1, y + 2, 45, 60)
            c.fillStyle = gold ? '#d6a04d' : '#90aebb'
            c.fillRect(x + 2, y + 4, 43, 10)
            c.fillStyle = 'rgba(28,25,20,' + r() * 0.21 + ')'
            c.fillRect(x + 1, y + 15, 45, 47)
            if (r() < 0.21) {
              c.fillStyle = '#e3ddd653'
              c.fillRect(x + 2, y + 16, 43, r() * 38)
            }
            c.fillStyle = '#393c4077'
            c.fillRect(x + 1, y + 15, 45, 4)
            c.fillStyle = '#fafffc50'
            c.fillRect(x + 1, y + 2, 1, 60)
          }
      }
      return canvas.toDataURL().split(',')[1]
    }, i)
    const data = Buffer.from(png, 'base64')
    await compress(data, 'color', name, 768, false)
    await compress(data, 'color', name, 384, true)
  }
} finally {
  await browser.close()
}
