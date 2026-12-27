import { z } from 'zod'
import type { Bounds } from '../shared/types'

type Display = { id: number; workArea: Bounds }
const coordinate = z.number().int().min(-1000000).max(1000000)
const dimension = coordinate.min(1)
const rectangle = z.object({ x: coordinate, y: coordinate, width: dimension, height: dimension })
const schema = z.object({
  display: z.number().int(),
  area: rectangle,
  bounds: rectangle,
  maximized: z.boolean(),
})
export type WindowLayout = z.infer<typeof schema>
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

// Electron reports both window bounds and display work areas in logical pixels.
export function restoreLayout(raw: unknown, screens: Display[], primary: Display, lab = false) {
  const saved = schema.safeParse(raw).data
  const screen = screens.find((s) => s.id === saved?.display)
  const area = (screen || primary).workArea
  const minWidth = Math.min(area.width, lab ? 930 : 360)
  const minHeight = Math.min(area.height, lab ? 660 : 320)
  const width = clamp(saved?.bounds.width ?? (lab ? 1350 : 980), minWidth, area.width)
  const height = clamp(saved?.bounds.height ?? (lab ? 910 : 740), minHeight, area.height)
  const options = { width, height, minWidth, minHeight }
  if (!saved) return { options, maximized: false }
  const dx = screen ? saved.bounds.x - saved.area.x : Math.round((area.width - width) / 2)
  const dy = screen ? saved.bounds.y - saved.area.y : Math.round((area.height - height) / 2)
  return {
    options: {
      ...options,
      x: area.x + clamp(dx, 0, area.width - width),
      y: area.y + clamp(dy, 0, area.height - height),
    },
    maximized: saved.maximized,
  }
}
