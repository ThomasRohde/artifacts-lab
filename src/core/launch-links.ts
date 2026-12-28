import { win32 } from 'node:path'
import type { Profile } from '../shared/profile'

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
    (!link.appUserModelId || link.appUserModelId === 'ArtifactsLab.' + profile) &&
    (link.args === '--lab-profile=' + profile || (!link.args && profile === 'Personal'))
  )
}
