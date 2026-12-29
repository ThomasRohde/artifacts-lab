import { buildNative } from './native.mjs'
import { build } from 'esbuild'
import { copyFileSync, mkdirSync, existsSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs'
import { build as render } from 'vite'
mkdirSync('dist', { recursive: true })
buildNative()
const examples = {}
for (const name of ['pulse', 'journal']) {
  const read = (f) => readFileSync('apps/' + name + '/' + f, 'utf8').replaceAll('\r\n', '\n')
  examples[name] = {
    manifest: JSON.parse(read('manifest.json')),
    tsx: read('app.tsx'),
    css: read('styles.css'),
  }
}
writeFileSync('dist/examples.json', JSON.stringify(examples))
mkdirSync('dist/reader', { recursive: true })
for (const file of ['pdf.mjs', 'pdf.worker.mjs'])
  copyFileSync('node_modules/pdfjs-dist/build/' + file, 'dist/reader/' + file)
await build({
  bundle: true,
  entryPoints: ['src/documents/reader.ts'],
  outfile: 'dist/reader/reader.js',
  format: 'iife',
  target: 'chrome140',
  minify: true,
})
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
  ['gateway/read-worker', 'gateway-reader'],
]) {
  if (existsSync('src/' + source + '.ts'))
    await build({ ...host, entryPoints: ['src/' + source + '.ts'], outfile: 'dist/' + dest + '.cjs' })
}
const runtime = await build({
  bundle: true,
  entryPoints: ['src/sdk/runtime.tsx'],
  outdir: 'dist',
  format: 'esm',
  target: 'chrome140',
  splitting: true,
  chunkNames: 'part-[name]-[hash]',
  metafile: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
})
const parts = Object.keys(runtime.metafile.outputs)
  .map((file) => file.split('/').pop())
  .filter((name) => name.startsWith('part-') && name.endsWith('.js'))
if (existsSync('dist/parts.json')) {
  const prev = JSON.parse(readFileSync('dist/parts.json', 'utf8'))
  for (const name of prev)
    if (/^part-[\w-]+\.js$/.test(name) && !parts.includes(name) && existsSync('dist/' + name))
      unlinkSync('dist/' + name)
}
writeFileSync('dist/parts.json', JSON.stringify(parts))
writeFileSync(
  'dist/design.css',
  ['design', 'toolkit'].map((f) => readFileSync('src/sdk/' + f + '.css', 'utf8')).join('\n'),
)
if (existsSync('index.html'))
  await render({
    base: './',
    build: { outDir: 'dist/ui', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  })

// This local-only window has its own origin and no preload bridge.
await build({
  bundle: true,
  entryPoints: ['guide/main.jsx'],
  outfile: 'dist/ui/guide/guide.js',
  jsx: 'automatic',
  loader: { '.ogg': 'dataurl' },
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"',
    APP_VERSION: JSON.stringify(
      (await import('../package.json', { with: { type: 'json' } })).default.version,
    ),
  },
})
copyFileSync('guide/index.html', 'dist/ui/guide/index.html')
