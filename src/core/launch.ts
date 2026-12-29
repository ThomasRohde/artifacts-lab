import type { Profile } from '../shared/profile'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { lstatSync, writeFileSync } from 'node:fs'

export function entryPoint(argv: string[]) {
  let profile: Profile | undefined
  let npm = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (/^--lab-source/i.test(arg)) {
      if (arg !== '--lab-source=npm' || npm) throw Error('Invalid Lab launch source.')
      npm = true
    } else if (/^--?(?:lab-)?profile/i.test(arg)) {
      const value =
        arg === '--profile' ? argv[++i] : /^--(?:lab-)?profile=(work|personal)$/i.exec(arg)?.[1]
      if (profile || !value || !/^(work|personal)$/i.test(value))
        throw Error('Choose one profile with --profile work or --profile personal.')
      profile = value.toLowerCase() === 'work' ? 'Work' : 'Personal'
    }
  }
  return { profile: profile ?? 'Personal', npm }
}

export function hostArgs(profile: Profile, npm: boolean) {
  return ['--lab-profile=' + profile, ...(npm ? ['--lab-source=npm'] : [])]
}

// A one-time, non-secret receipt lets npx tell a successful activation from a
// conflicting running host. Never accept a path or free-form content from argv.
export function launchReceipt(id: unknown, status: 'ready' | 'conflict' | 'failed' | 'cancelled') {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return
  const dir = join(tmpdir(), 'ArtifactsLab-launch-' + id)
  try {
    const stat = lstatSync(dir)
    if (stat.isDirectory() && !stat.isSymbolicLink())
      writeFileSync(join(dir, 'result'), status, { flag: 'wx' })
  } catch {
    // The calling terminal may have been closed.
  }
}

export function checkProfilePaths(base: string, profile: Profile) {
  let dir = base
  for (const component of ['', 'Profiles', profile, 'Shell']) {
    dir = join(dir, component)
    const stat = lstatSync(dir, { throwIfNoEntry: false })
    if (!stat) break
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw Error('Check the local ' + profile + ' profile folder. Directory links are not supported.')
  }
  for (const file of [
    'library.sqlite',
    'library.sqlite-shm',
    'library.sqlite-wal',
    'host-version.txt',
  ]) {
    const stat = lstatSync(join(base, 'Profiles', profile, file), { throwIfNoEntry: false })
    if (stat && (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1))
      throw Error('Check the ' + profile + ' library. Linked files are not supported.')
  }
}
