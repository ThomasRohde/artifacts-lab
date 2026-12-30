import { mkdirSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { snapshotProfile } from '../src/core/profile-upgrade'

export const version: string = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8')).version
function parts(raw: string) {
  const match = /^([4-9]\d*|[1-9]\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?$/.exec(raw)
  if (!match) throw Error('Check the Work version and data folder before starting.')
  return [...match.slice(1, 4).map(Number), Number(match[4] ?? Infinity)]
}
// Executed by the sole owner of the workspace lock before any schema change.
export async function protectWork(storage: string) {
  const current = parts(version)
  mkdirSync(storage, { recursive: true, mode: 0o700 })
  const marker = join(storage, 'host-version.txt')
  const known = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : undefined
  if (known === version) return
  if (known) {
    const prior = parts(known)
    const i = prior.findIndex((v, i) => v !== current[i])
    if (i < 0 || prior[i] > current[i])
      throw Error(
        'This Work library requires ' +
          known +
          ' or newer. Use the matching version or restore a backup to a separate Work folder.',
      )
  }
  if (existsSync(join(storage, 'library.sqlite'))) {
    const path = await snapshotProfile(storage, known || '', 'Before-Work-' + version + '-')
    console.log('Verified local recovery copy in Recovery/' + path.split(/[\\/]/).pop())
  }
  const temp = marker + '.' + randomUUID()
  writeFileSync(temp, version, { flag: 'wx', flush: true, mode: 0o600 })
  renameSync(temp, marker)
}
