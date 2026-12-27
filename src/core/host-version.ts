import { join } from 'node:path'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
// Called only by the owner of the profile lock. Skip writing if the profile was
// opened by a newer release, before initializing SQLite or loading providers.
export function guardVersion(storage: string, version: string) {
  const marker = join(storage, 'host-version.txt')
  const known = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : '0.0.0'
  for (const value of [version, known])
    if (!/^\d+\.\d+\.\d+$/.test(value)) throw Error('Unrecognized Lab version. Check the installed release.')
  const parts = known.split('.').map(Number),
    current = version.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if (parts[i] > current[i])
      throw Error(
        'This profile was last opened with Artifacts Lab ' +
          known +
          '. Open that version or newer. No profile data was changed.',
      )
    if (parts[i] < current[i]) break
  }
  if (known !== version) {
    const temp = marker + '.' + process.pid
    writeFileSync(temp, version)
    renameSync(temp, marker)
  }
}
