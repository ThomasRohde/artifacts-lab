import { backup, DatabaseSync } from 'node:sqlite'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  lstatSync,
  mkdtempSync,
  createReadStream,
} from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { guardVersion } from './host-version'
function regular(file: string) {
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
    throw Error('Unexpected link in the profile. Check the original location.')
}
async function checksum(path: string) {
  const stream = createReadStream(path)
  const sum = createHash('sha256')
  for await (const chunk of stream) sum.update(chunk)
  return sum.digest('hex')
}
export async function protectProfile(storage: string, version: string, consent: () => Promise<boolean>) {
  const marker = join(storage, 'host-version.txt')
  const source = join(storage, 'library.sqlite')
  if (existsSync(marker)) regular(marker)
  if (existsSync(source)) regular(source)
  const known = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : '0.0.0'
  if (!/^\d+\.\d+\.\d+$/.test(known) || !/^\d+\.\d+\.\d+$/.test(version))
    throw Error('Unrecognized profile version.')
  if (existsSync(source) && Number(known.split('.')[0]) < 2 && Number(version.split('.')[0]) >= 2) {
    if (!(await consent())) return false
    await snapshotProfile(storage, known, 'Before-2.0-')
  } else if (
    existsSync(source) &&
    Number(known.split('.')[0]) < 4 &&
    Number(version.split('.')[0]) >= 4
  ) {
    await snapshotProfile(storage, known, 'Before-Desktop-4-')
  }
  guardVersion(storage, version)
  return true
}

export async function snapshotProfile(storage: string, known: string, prefix: string) {
  const source = join(storage, 'library.sqlite')
  regular(source)
  const folder = join(storage, 'Recovery')
  if (!existsSync(folder)) mkdirSync(folder)
  const dir = lstatSync(folder)
  if (!dir.isDirectory() || dir.isSymbolicLink())
    throw Error('Recovery must be a local folder inside this profile.')
  const copy = mkdtempSync(join(folder, prefix))
  const file = join(copy, 'library.sqlite')
  const db = new DatabaseSync(source, { readOnly: true })
  try {
    await backup(db, file)
  } finally {
    db.close()
  }
  const test = new DatabaseSync(file, { readOnly: true })
  try {
    if (test.prepare('PRAGMA integrity_check(1)').get()?.integrity_check !== 'ok')
      throw Error('The saved library failed its integrity check. Your original is unchanged.')
    test.prepare("SELECT count(*) FROM records WHERE kind='project'").get()
  } finally {
    test.close()
  }
  if (known) writeFileSync(join(copy, 'host-version.txt'), known, { flag: 'wx' })
  writeFileSync(join(copy, 'SHA256SUMS.txt'), (await checksum(file)) + '  library.sqlite\n', {
    flag: 'wx',
  })
  return copy
}
