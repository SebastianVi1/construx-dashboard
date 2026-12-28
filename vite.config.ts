import { createReadStream, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** pdf.js fetches character maps, standard fonts and image decoders while drawing: publish them under /pdfjs/. */
function pdfJsAssets(): Plugin {
  const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
  const files = new Map<string, string>(
    ['cmaps', 'standard_fonts', 'wasm'].flatMap((folder) =>
      readdirSync(path.join(root, folder)).map(
        (name) => [`pdfjs/${folder}/${name}`, path.join(root, folder, name)] as [string, string],
      ),
    ),
  )
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = files.get((request.url ?? '').split('?')[0].slice(1))
        if (!file) return next()
        if (file.endsWith('.wasm')) response.setHeader('Content-Type', 'application/wasm')
        if (file.endsWith('.js')) response.setHeader('Content-Type', 'text/javascript')
        createReadStream(file).pipe(response)
      })
    },
    generateBundle() {
      for (const [fileName, file] of files) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(file) })
      }
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_API_')

  return {
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      pdfJsAssets(),
    ],
    // Dev reverse proxy. This is NOT a CORS config: CORS headers are a backend
    // responsibility and a frontend change alone cannot produce them. Proxying
    // keeps the browser on one origin (Vite) and forwards /api server-to-server,
    // so the cross-origin check never happens. Defaults to the local backend.
    server: {
      // Polling because the Docker bind mount on macOS delivers no file events.
      watch: { usePolling: true, interval: 100 },
      proxy: {
        '/api': {
          target: env.VITE_API_PROXY_TARGET || 'http://backend:8080',
          changeOrigin: true,
        },
      },
    },
  }
})
