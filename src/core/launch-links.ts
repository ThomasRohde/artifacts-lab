import { createHash } from 'node:crypto'
import { win32 } from 'node:path'
import type { Profile } from '../shared/profile'

// The installed process, host window and shortcuts share this stable ID.
// Isolated sessions must never be able to claim the installed taskbar group.
export function hostAppId(profile: Profile, isolatedRoot?: string) {
  if (!isolatedRoot) return 'ArtifactsLab.' + profile
  const path = win32.resolve(isolatedRoot).toLowerCase()
  const key = createHash('sha256').update(path).digest('hex').slice(0, 16)
  return 'ArtifactsLab.Sandbox.' + key + '.' + profile
}

// A familiar file name alone does not establish ownership. Accept only the
// fixed host entry point in a versioned per-user Lab installation.
export function ownedLabLink(
  link: { target: string; args?: string; appUserModelId?: string },
  versions: string,
  profile: Profile,
) {
  const parent = win32.dirname(link.target)
  return (
    win32.isAbsolute(link.target) &&
    win32.basename(link.target).toLowerCase() === 'artifacts lab.exe' &&
    win32.dirname(parent).toLowerCase() === versions.toLowerCase() &&
    /^\d+\.\d+\.\d+-[a-f0-9]{12}$/i.test(win32.basename(parent)) &&
    (!link.appUserModelId || link.appUserModelId === hostAppId(profile)) &&
    (link.args === '--lab-profile=' + profile || (!link.args && profile === 'Personal'))
  )
}
