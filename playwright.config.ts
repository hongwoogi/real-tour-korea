import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const baseURL = 'http://127.0.0.1:5195'
const channel =
  process.env.PW_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined)
export default defineConfig({
  testDir: 'tests',
  timeout: 120000,
  workers: 1,
  expect: { timeout: 15000 },
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1240, height: 766 },
    channel,
    launchOptions: { args: ['--enable-webgl', '--ignore-gpu-blocklist'] },
    screenshot: 'only-on-failure',
    actionTimeout: 20000,
  },
  webServer: {
    url: baseURL,
    command: 'npm run dev -- --host 127.0.0.1 --port 5195 --strictPort',
    env: { TOUR_TEST: '1' },
    reuseExistingServer: false,
    timeout: 45000,
  },
})
