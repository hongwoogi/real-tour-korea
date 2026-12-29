import { execFileSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'
execFileSync('cargo', ['build', '--release', '--target', 'wasm32-unknown-unknown'], {
  cwd: 'engine',
  stdio: 'inherit',
})
copyFileSync('engine/target/wasm32-unknown-unknown/release/journey.wasm', 'public/journey.wasm')
