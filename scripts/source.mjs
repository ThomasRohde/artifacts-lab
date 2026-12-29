import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// One normalized source tree for bundled copies, import archives and testing.
export function applicationSource(root) {
  const file = (name) => readFileSync(join(root, name), 'utf8').replaceAll('\r\n', '\n')
  const scripts = join(root, 'pc')
  return {
    manifest: JSON.parse(file('manifest.json')),
    tsx: file('app.tsx'),
    css: file('styles.css'),
    ...(existsSync(scripts)
      ? {
          native: Object.fromEntries(
            readdirSync(scripts)
              .sort()
              .map((f) => [f, file(join('pc', f))]),
          ),
        }
      : {}),
  }
}
