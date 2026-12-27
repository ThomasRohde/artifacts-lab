import { build } from 'esbuild'
import { copyFileSync, mkdirSync, existsSync } from 'node:fs'
import { build as render } from 'vite'
mkdirSync('dist', { recursive: true })
const host = {
  bundle: true,
  format: 'cjs',
  platform: 'node',
  external: ['electron', 'koffi'],
  target: 'node24',
  logLevel: 'warning',
}
for (const [source, dest] of [
  ['sdk/preload', 'guest-preload'],
  ['desktop/guest', 'guest-test'],
  ['desktop/preload', 'preload'],
  ['desktop/main', 'main'],
]) {
  if (existsSync('src/' + source + '.ts'))
    await build({ ...host, entryPoints: ['src/' + source + '.ts'], outfile: 'dist/' + dest + '.cjs' })
}
await build({
  bundle: true,
  entryPoints: ['src/sdk/runtime.tsx'],
  outfile: 'dist/runtime.js',
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
})
for (const file of ['design.css', 'lab.d.ts']) copyFileSync('src/sdk/' + file, 'dist/' + file)
if (existsSync('index.html'))
  await render({ base: './', build: { outDir: 'dist/ui', emptyOutDir: true, chunkSizeWarningLimit: 1500 } })
