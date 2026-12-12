import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

const here = path => fileURLToPath(new URL(path, import.meta.url))
export default defineConfig({
  root: here('./src/'),
  publicDir: false,
  server: { fs: { allow: [here('./src/')] } },
  build: {
    outDir: here('./dist/'),
    emptyOutDir: false,
    lib: { entry: here('./src/replay.ts'), formats: ['es'], fileName: () => 'replay.mjs' }
  }
})
