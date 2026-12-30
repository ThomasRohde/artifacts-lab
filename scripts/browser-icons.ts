// Regenerate the checked-in browser icons after changing the shared Lab mark.
// This uses the Desktop art toolchain once. npm start and the package use the PNGs as-is.
import { Resvg } from '@resvg/resvg-js'
import { mkdirSync, writeFileSync } from 'node:fs'
import { logo } from '../src/shared/art'
mkdirSync('work/icons', { recursive: true })
const mark = logo.slice(logo.indexOf('<path'), -6)
for (const [file, size, mask] of [
  ['lab-192', 192, false],
  ['lab-512', 512, false],
  ['lab-maskable', 512, true],
] as const) {
  const scale = mask ? 1.55 : 1.87
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
    <rect width="100" height="100" rx="${mask ? 0 : 22}" fill="#ffffff"/>
    <g transform="translate(50 50) scale(${scale}) translate(-20 -18)">${mark}</g>
  </svg>`
  const pixels = new Resvg(svg, { font: { loadSystemFonts: false } }).render()
  writeFileSync('work/icons/' + file + '.png', pixels.asPng())
}
