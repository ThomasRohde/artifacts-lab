// Build-time dependencies only. The consumer gets prebuilt JS and static assets.
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import { applicationSource } from '../scripts/source.mjs'
const out = resolve('out/work'),
  web = out + '/public'
mkdirSync(web, { recursive: true })
const graph = {}
async function bundle(name, entry, server = false, options = {}) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: server ? 'cjs' : 'iife',
    platform: server ? 'node' : 'browser',
    target: server ? 'node24' : 'chrome130',
    jsx: 'automatic',
    outfile: (server ? out : web) + '/' + name,
    minify: true,
    legalComments: 'eof',
    metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    ...options,
  })
  graph[name] = Object.keys(result.metafile.inputs)
}
const adapter = {
  name: 'edition',
  setup(b) {
    b.onResolve({ filter: /^\.\/pc$/ }, (a) =>
      a.importer.endsWith('broker.ts') ? { path: resolve('work/no-pc.ts') } : undefined,
    )
    b.onResolve({ filter: /^\.\/copilot$/ }, (a) =>
      a.importer.endsWith('index.ts') ? { path: resolve('work/copilot.ts') } : undefined,
    )
  },
}
await bundle('host.cjs', 'work/server.ts', true, { plugins: [adapter] })
await bundle('shell.js', 'work/browser.ts')
await bundle('runtime.js', 'src/sdk/runtime.tsx')
await bundle('channel.js', 'work/channel.ts')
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
const examples = Object.fromEntries(['pulse', 'journal'].map((n) => [n, applicationSource('apps/' + n)]))
writeFileSync(out + '/examples.json', JSON.stringify(examples))
writeFileSync('out/work-inputs.json', JSON.stringify(graph, null, 2))
for (const path of Object.values(graph).flat())
  if (
    /(?:src\/desktop\/|node_modules\/(?:electron|koffi|@microsoft\/copilot-sdk)\/|pc-process\.ts)/.test(
      path,
    )
  )
    throw Error('Desktop input ' + path)
console.log('Built Work in', out)
