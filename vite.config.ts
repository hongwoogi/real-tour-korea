import { defineConfig } from 'vite'
import { stampDirectory } from './tools/stamp-directory'
import { localHall } from './server/hall-local.js'

export default defineConfig(({ mode }) => {
  // The comparison map only needs vector arithmetic from Three. Compile
  // separately so that sharing a module never pulls in the WebGL renderer.
  const reference = mode === 'reference'
  return {
    base: './',
    plugins: [
      { name: 'stamp-directory', transformIndexHtml: stampDirectory },
      { name: 'hall-local', configureServer: localHall, configurePreviewServer: localHall },
    ],
    server: process.env.TOUR_TEST
      ? { watch: null, hmr: false }
      : { watch: { ignored: ['**/.cache/**', '**/.venv/**', '**/engine/target/**'] } },
    build: {
      emptyOutDir: !reference,
      copyPublicDir: !reference,
      rollupOptions: reference
        ? { input: { accuracy: 'accuracy.html', sources: 'sources.html', stamps: 'stamps.html' } }
        : {
            input: { main: 'index.html' },
            output: {
              onlyExplicitManualChunks: true,
              manualChunks(id: string) {
                if (id.endsWith('/three/build/three.module.js')) return 'webgl'
                if (id.endsWith('/three/build/three.core.js')) return 'three-core'
                if (id.includes('/three/examples/')) return 'formats'
              },
            },
          },
    },
  }
})
