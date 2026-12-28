import { synthetic, excerpt, documents } from './practice'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { archive, compile, sourceSchema } from '../src/core/build'
const dir = resolve('release', 'Applications')
mkdirSync(dir, { recursive: true })
for (const name of readdirSync('apps')) {
  const root = join('apps', name)
  if (!existsSync(join(root, 'manifest.json'))) continue
  const file = (f: string) => readFileSync(join(root, f), 'utf8').replaceAll('\r\n', '\n')
  const source = sourceSchema.parse({
    manifest: JSON.parse(file('manifest.json')),
    tsx: file('app.tsx'),
    css: file('styles.css'),
  })
  const { hash } = await compile(source, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), dir)
  const path = join(dir, source.manifest.name + '.artifact.json')
  writeFileSync(path, archive(source))
  console.log(source.manifest.name, hash.slice(0, 12))
}
const practice = join(dir, 'Practice')
mkdirSync(join(practice, 'Documents'), { recursive: true })
writeFileSync(join(practice, 'Editorial room.json'), JSON.stringify(synthetic, null, 2))
writeFileSync(join(practice, 'Print schedule.md'), excerpt)
for (const [file, text] of Object.entries(documents))
  writeFileSync(join(practice, 'Documents', file), text)
console.log(
  'Practice files created in release/Applications/Practice. Fictional data for today, in local time.',
)
