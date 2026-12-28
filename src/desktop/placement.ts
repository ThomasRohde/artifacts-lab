import { screen, type BrowserWindow } from 'electron'
import type { Registry } from '../core/registry'
import { restoreLayout, type WindowLayout } from '../core/window-layout'

export function windowPlacement(db: Registry, id: string) {
  const enabled = () => id === 'lab' || db.get('project', id)?.rememberWindow !== false
  const saved = enabled() ? db.windowState(id) : undefined
  const layout = restoreLayout(saved, screen.getAllDisplays(), screen.getPrimaryDisplay(), id === 'lab')
  return {
    options: {
      ...layout.options,
      // Automated test windows can be visible without joining the user's taskbar.
      skipTaskbar: !!process.env.ARTIFACTS_LAB_TEST_ROOT && process.env.ARTIFACTS_LAB_AUTOMATED === '1',
    },
    show(owner: BrowserWindow) {
      // Hidden Windows frames can round up repeatedly at fractional scaling.
      // Apply the target to the finished frame, then measure the native rounding.
      const options = layout.options
      const target =
        'x' in options
          ? { x: options.x, y: options.y, width: options.width, height: options.height }
          : undefined
      if (target) {
        owner.setBounds(target)
        const actual = owner.getBounds()
        if (actual.width !== target.width || actual.height !== target.height)
          owner.setBounds({
            ...target,
            width: Math.max(options.minWidth, 2 * target.width - actual.width),
            height: Math.max(options.minHeight, 2 * target.height - actual.height),
          })
      }
      let maximized = layout.maximized
      let timer: ReturnType<typeof setTimeout> | undefined
      const save = () => {
        clearTimeout(timer)
        if (owner.isDestroyed()) return
        try {
          if (!enabled()) return
          if (!owner.isMinimized() && !owner.isFullScreen()) maximized = owner.isMaximized()
          const bounds = owner.getNormalBounds()
          if (bounds.width <= 0 || bounds.height <= 0 || bounds.x <= -32000 || bounds.y <= -32000) return
          // Do not feed an unavoidable single-pixel rounding error into the next launch.
          if (target)
            for (const key of ['x', 'y', 'width', 'height'] as const)
              if (Math.abs(bounds[key] - target[key]) <= 1) bounds[key] = target[key]
          const display = screen.getDisplayMatching(bounds)
          const state: WindowLayout = { bounds, display: display.id, area: display.workArea, maximized }
          db.saveWindowState(id, state)
        } catch {
          // A display or database may already be gone during Windows sign-out.
        }
      }
      const schedule = () => {
        clearTimeout(timer)
        timer = setTimeout(save, 300)
      }
      owner.on('move', schedule)
      owner.on('resize', schedule)
      owner.on('maximize', () => {
        maximized = true
        schedule()
      })
      owner.on('unmaximize', () => {
        maximized = false
        schedule()
      })
      owner.on('close', save)
      owner.on('closed', () => clearTimeout(timer))
      if (maximized) owner.maximize()
      owner.show()
    },
  }
}
