// Build-time dependencies only. The consumer gets prebuilt JS and static assets.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import { applicationSource } from '../scripts/source.mjs'
const out = resolve('out/work'),
  web = out + '/public'
mkdirSync(web, { recursive: true })
process.env.LAB_BUILD_WORK = '1'
await build({
  entryPoints: ['scripts/reference.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node24',
  bundle: true,
  packages: 'external',
  outfile: 'work/node_modules/.lab-reference.mjs',
})
await import('./node_modules/.lab-reference.mjs')
const graph = {}
const dev = JSON.parse(readFileSync('work/package.json', 'utf8'))

async function bundle(name, entry, server = false, options = {}) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    nodePaths: [resolve('work/node_modules')],
    ...options,
    plugins: [
      ...(options.plugins || []),
      {
        name: 'work-dependencies',
        setup(b) {
          b.onResolve({ filter: /^[a-z@]/ }, (a) => {
            if (!a.importer || a.pluginData?.resolved || a.importer.includes('node_modules')) return
            return b.resolve(a.path, {
              kind: a.kind,
              resolveDir: resolve('work'),
              pluginData: { resolved: true },
            })
          })
        },
      },
    ],
    format: server ? 'cjs' : 'iife',
    platform: server ? 'node' : 'browser',
    target: server ? 'node24' : 'chrome130',
    jsx: 'automatic',
    outfile: (server ? out : web) + '/' + name,
    minify: true,
    legalComments: 'eof',
    metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  graph[name] = Object.keys(result.metafile.inputs)
}
const adapter = {
  name: 'edition',
  setup(b) {
    b.onResolve({ filter: /^\.\/pc$/ }, (a) =>
      a.importer.endsWith('broker.ts') ? { path: resolve('work/no-pc.ts') } : undefined,
    )
    b.onResolve({ filter: /\/(?:ffiRuntimeHost|runtimeArtifacts)\.js$/ }, (a) =>
      a.importer.includes('copilot-sdk') ? { path: resolve('work/copilot.ts') } : undefined,
    )
  },
}
await bundle('host.cjs', 'work/server.ts', true, {
  plugins: [adapter],
  banner: { js: '#!/usr/bin/env node' },
})
await bundle('gateway-reader.cjs', 'src/gateway/read-worker.ts', true)
await bundle('shell.js', 'work/browser.ts')
await bundle('guide.js', 'guide/work.jsx')
for (const id of [0, 5, 9]) copyFileSync('guide/' + id + '.ogg', web + '/' + id + '.ogg')
// The guide and recovery page are the only offline pages. Bump the worker
// on every release and on source edits to the public content in a dev build.
const offline = ['manifest.webmanifest', 'offline.html', 'offline.css', 'offline.js']
const icons = ['lab-192.png', 'lab-512.png', 'lab-maskable.png']
for (const name of ['examples.png', 'studio.png', 'pulse.png'])
  copyFileSync('work/previews/' + name, web + '/' + name)
for (const name of offline) copyFileSync('work/' + name, web + '/' + name)
for (const name of icons) copyFileSync('work/icons/' + name, web + '/' + name)
const publicHash = createHash('sha256')
for (const file of [...offline, ...icons, 'guide.js', 'guide.css', '0.ogg', '5.ogg', '9.ogg'])
  publicHash.update(readFileSync(web + '/' + file))
publicHash.update(readFileSync('work/server.ts'))
publicHash.update(readFileSync('work/lab-worker.js'))
writeFileSync(
  web + '/lab-worker.js',
  readFileSync('work/lab-worker.js', 'utf8').replace(
    '__LAB_PUBLIC_REVISION__',
    dev.version + '-' + publicHash.digest('hex').slice(0, 16),
  ),
)
await bundle('runtime.js', 'src/sdk/runtime.tsx')
await bundle('channel.js', 'work/channel.ts')
for (const name of ['pdf', 'pdf.worker'])
  copyFileSync('work/node_modules/pdfjs-dist/build/' + name + '.min.mjs', web + '/' + name + '.mjs')
for (const f of [
  'type-libs.json',
  'lab.d.ts',
  'semantic.cjs',
  'catalog.json',
  'toolkit.d.ts',
  'sharing.d.ts',
  'data.d.ts',
  'ui.d.ts',
])
  copyFileSync('dist/' + f, out + '/' + f)
writeFileSync(
  web + '/design.css',
  ['design', 'toolkit'].map((x) => readFileSync('src/sdk/' + x + '.css', 'utf8')).join('\n'),
)
const examples = Object.fromEntries(
  ['pulse', 'journal', 'documents', 'brief', 'dashboard', 'quota'].map((n) => [
    n,
    applicationSource('apps/' + n),
  ]),
)
writeFileSync(out + '/examples.json', JSON.stringify(examples))
writeFileSync('out/work-inputs.json', JSON.stringify(graph, null, 2))
for (const path of Object.values(graph).flat())
  if (
    /(?:ffiRuntimeHost|runtimeArtifacts)\.js$|src\/gateway\/pipe\.ts/.test(path) ||
    /(?:src\/(?:desktop|devices)\/|node_modules\/(?:electron|koffi|@microsoft\/copilot-sdk-[^/]+)\/|pc-process\.ts)/.test(
      path,
    )
  )
    throw Error('Desktop input ' + path)
copyFileSync('work/client.cjs', out + '/lab-work-client.cjs')
copyFileSync('models/potion8.q8', out + '/potion8.q8')
copyFileSync('models/NOTICE.md', out + '/MODEL.md')
const { packageWork } = await import('./package.mjs')
packageWork(out, graph, dev.version)
console.log('Built the browser version in', out)
