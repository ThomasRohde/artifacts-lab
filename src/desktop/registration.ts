import { app, shell } from 'electron'
import { dirname, join } from 'node:path'
import { existsSync, lstatSync } from 'node:fs'
import { ownedLabLink } from '../core/launch-links'

function programs(testRoot?: string) {
  return testRoot
    ? join(testRoot, 'Start Menu')
    : join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
}

function versions(testRoot?: string) {
  return join(testRoot || process.env.LOCALAPPDATA!, 'Programs', 'Artifacts Lab', 'Versions')
}

function installedLink(path: string, testRoot?: string) {
  if (lstatSync(dirname(path)).isSymbolicLink() || !lstatSync(path).isFile()) return false
  const link = shell.readShortcutLink(path)
  if (!ownedLabLink(link, versions(testRoot), 'Personal')) return false
  return link.target.toLowerCase() === process.execPath.toLowerCase() ? link : false
}

export function registered(testRoot?: string) {
  if (!app.isPackaged) return false
  try {
    const link = installedLink(join(programs(testRoot), 'Artifacts Lab', 'Artifacts Lab.lnk'), testRoot)
    return !!link && link.args === '--lab-profile=Personal'
  } catch {
    return false
  }
}

// Electron's Windows toast activator also writes a link at the Programs root.
// Never let it replace another installation's or another profile's registration.
export function ownsToastRegistration() {
  if (!registered()) return false
  const path = join(programs(), 'Artifacts Lab.lnk')
  try {
    return !existsSync(path) || !!installedLink(path)
  } catch {
    return false
  }
}
