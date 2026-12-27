import { Resvg } from '@resvg/resvg-js'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { icons, tones } from '../src/shared/project'
import { artwork, logo } from '../src/shared/art'
const key = createHash('sha256')
  .update(readFileSync('src/shared/art.ts'))
  .update(readFileSync('src/shared/project.ts'))
  .digest('hex')
const dir = 'dist/icons/'
mkdirSync(dir, { recursive: true })
function render(svg: string, name: string) {
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const chunks = sizes.map((value) =>
    new Resvg(svg, { fitTo: { mode: 'width', value }, font: { loadSystemFonts: false } }).render().asPng(),
  )
  const header = Buffer.alloc(6 + sizes.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  chunks.forEach((b, i) => {
    const pos = 6 + 16 * i
    header[pos] = header[pos + 1] = sizes[i] % 256
    header.writeUInt16LE(1, pos + 4)
    header.writeUInt16LE(32, pos + 6)
    header.writeUInt32LE(b.length, pos + 8)
    header.writeUInt32LE(offset, pos + 12)
    offset += b.length
  })
  writeFileSync(dir + name + '.ico', Buffer.concat([header, ...chunks]))
}
if (!existsSync(dir + 'cache') || readFileSync(dir + 'cache', 'utf8') !== key) {
  render(logo, 'lab')
  for (const icon of icons) for (const tone of tones) render(artwork(icon, tone), icon + '-' + tone)
  writeFileSync(dir + 'cache', key)
}
