import { modelFile, verifyModel } from '../src/core/local-embeddings'
import { format } from 'prettier'
import { componentSource, components } from '../src/contracts/components'
import { build, transform } from 'esbuild'
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { registry, declaration } from '../src/contracts/catalog'
import { recovery } from '../src/contracts/errors'
mkdirSync('dist', { recursive: true })
const localModel = readFileSync('models/' + modelFile)
verifyModel(localModel)
writeFileSync('dist/' + modelFile, localModel)
for (const name of ['data', 'sharing', 'ui', 'toolkit'])
  writeFileSync('dist/' + name + '.d.ts', readFileSync('src/sdk/' + name + '.d.ts'))
// Literal SDK examples only. Never read project, profile or user input here.
const snippets = Object.fromEntries(
  await Promise.all(
    components.map(async (c) => [
      c.name,
      await format(componentSource(c), {
        parser: 'typescript',
        filepath: 'app.tsx',
        singleQuote: true,
        semi: false,
        printWidth: 75,
      }),
    ]),
  ),
)
const samples =
  'export const snippets=' +
  JSON.stringify(snippets) +
  ';\n' +
  "import {useState} from 'react'\nexport function examples(UI, LabPage){return {" +
  components.map((c) => JSON.stringify(c.name) + ':' + componentSource(c)).join(',\n') +
  '}}'
writeFileSync(
  'dist/lab.samples.jsx',
  (await transform(samples, { loader: 'tsx', jsx: 'preserve', format: 'esm' })).code,
)
const header =
  readFileSync('src/sdk/lab.d.ts', 'utf8') +
  '\n' +
  readFileSync('src/sdk/ui.d.ts', 'utf8') +
  '\n' +
  readFileSync('src/sdk/toolkit.d.ts', 'utf8') +
  '\n' +
  readFileSync('src/sdk/data.d.ts', 'utf8') +
  '\n' +
  readFileSync('src/sdk/sharing.d.ts', 'utf8')
writeFileSync(
  'dist/lab.d.ts',
  header +
    '\ntype LabErrorCode = ' +
    Object.keys(recovery)
      .map((k) => JSON.stringify(k))
      .join(' | ') +
    '\n' +
    declaration(),
)
writeFileSync('dist/catalog.json', JSON.stringify(registry, null, 2))
const modules = process.env.LAB_BUILD_WORK === '1' ? 'work/node_modules' : 'node_modules'
const files: Record<string, string> = {}
function standard(name: string) {
  const key = '/lib.' + name + '.d.ts'
  if (files[key]) return
  const text = (files[key] = readFileSync(modules + '/typescript/lib' + key, 'utf8'))
  for (const match of text.matchAll(/<reference lib="([a-z0-9.]+)"/gi)) standard(match[1].toLowerCase())
}
for (const name of ['es2023', 'dom', 'dom.iterable', 'dom.asynciterable']) standard(name)
files['/react.d.ts'] = readFileSync(modules + '/@types/react/index.d.ts', 'utf8')
files['/global.d.ts'] = readFileSync(modules + '/@types/react/global.d.ts', 'utf8')
files['/css.d.ts'] = readFileSync(modules + '/csstype/index.d.ts', 'utf8')
files['/lab.d.ts'] = readFileSync('dist/lab.d.ts', 'utf8')
writeFileSync('dist/type-libs.json', JSON.stringify(files))
await build({
  entryPoints: ['src/core/semantic-worker.ts'],
  nodePaths: [modules],
  alias: { typescript: './' + modules + '/typescript' },
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node24',
  outfile: 'dist/semantic.cjs',
  minify: true,
})
console.log('SDK v2 ·', registry.contracts.length, 'contracts validated')
