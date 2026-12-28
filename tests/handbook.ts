import { readFileSync } from 'node:fs'
import { sourceSchema } from '../src/core/build'
export const handbook = readFileSync('docs/sdk.md', 'utf8')
function samples(kind: string) {
  return [...handbook.matchAll(new RegExp('\\x60{3}' + kind + '\\r?\\n([\\s\\S]*?)\\x60{3}', 'g'))].map(
    (m) => m[1].trim(),
  )
}
export const example = sourceSchema.parse({
  manifest: JSON.parse(samples('json')[0]),
  tsx: samples('tsx')[0],
  css: samples('css')[0],
})
export const calendarExample = samples('tsx')[1]
