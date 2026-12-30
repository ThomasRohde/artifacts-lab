import { DatabaseSync } from 'node:sqlite'
import { existsSync, lstatSync, readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { z } from 'zod'
import { checkProfilePaths } from '../src/core/launch'
import { archive, hashSource, sourceSchema, unpack } from '../src/core/build'
import { migrationPlan } from '../src/core/semantic'
import { compatibility } from '../src/shared/compatibility'
import type { Registry } from '../src/core/registry'
import type { Source } from '../src/shared/project'
import type { LegacyRow } from '../src/shared/types'

type Inventory = Parameters<typeof compatibility>[1]
const selection = z.object({ id: z.string().uuid(), hash: z.string().regex(/^[a-f0-9]{64}$/) }).strict()
function oldLibrary<T>(fn: (old: DatabaseSync) => T): T {
  if (!process.env.LOCALAPPDATA) throw Error('Use an exported .artifact.json package on this computer.')
  const base = join(process.env.LOCALAPPDATA, 'Artifacts Lab')
  checkProfilePaths(base, 'Work')
  const file = join(base, 'Profiles', 'Work', 'library.sqlite')
  if (!existsSync(file)) throw Error('No earlier library found on this computer.')
  if (existsSync(file + '-wal') || existsSync(file + '-journal'))
    throw Error(
      'Finish closing the earlier version first. Reopen and quit the original version if it stopped unexpectedly.',
    )
  const old = new DatabaseSync(file, { readOnly: true, allowExtension: false })
  try {
    old.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN')
    for (const table of ['records', 'blobs']) {
      if (
        !old
          .prepare(
            "SELECT 1 FROM sqlite_schema WHERE name=? AND type='table' AND sql LIKE 'CREATE TABLE %'",
          )
          .get(table)
      )
        throw Error('Use the original version to export this library.')
    }
    return fn(old)
  } finally {
    old.close()
  }
}
function read(old: DatabaseSync, hash: string) {
  const row = old
    .prepare("SELECT payload FROM blobs WHERE kind='bundle' AND hash=? AND length(payload)<=4000000")
    .get(hash)
  if (!row) throw Error('Missing build')
  const bundle = JSON.parse(
    inflateSync(row.payload as Uint8Array, { maxOutputLength: 12000000 }).toString('utf8'),
  )
  const source = sourceSchema.parse(bundle.source)
  if (hash !== bundle.hash || hashSource(source) !== hash) throw Error('Source changed or damaged.')
  return source
}
const query =
  "SELECT id,json_extract(value,'$.installed.hash') installed,json_extract(value,'$.draftHash') draft FROM records WHERE kind='project' AND json_valid(value) AND coalesce(json_extract(value,'$.archived'),0)=0"
export function migration(
  db: Registry,
  inventory: () => Inventory,
  add: (source: Source) => Promise<string>,
  enabled: boolean,
) {
  let importing = false
  const allowed = () => {
    if (!enabled || !db.policy.localPackages)
      throw Error('Importing an earlier library is disabled here.')
  }
  return {
    review() {
      allowed()
      return oldLibrary((old) => {
        const rows: LegacyRow[] = []
        const caps = inventory()
        for (const row of old.prepare(query + ' ORDER BY at DESC LIMIT 101').iterate()) {
          if (rows.length >= 200) throw Error('Use package export for large libraries.')
          for (const hash of new Set([row.installed, row.draft])) {
            if (!hash) continue
            const entry = {
              id: String(row.id),
              hash: String(hash),
              build: hash === row.installed ? 'Installed' : 'Draft',
            }
            try {
              selection.parse({ id: entry.id, hash: entry.hash })
              const source = read(old, entry.hash)
              archive(source)
              const { missing } = compatibility(source.manifest, caps)
              rows.push({
                ...entry,
                name: source.manifest.name,
                issue: missing.length ? 'Requires ' + missing.join(', ') : '',
                convert: source.manifest.sdkVersion !== 2,
              })
            } catch {
              rows.push({
                ...entry,
                name: 'Unavailable build',
                issue: 'Open the original version to review or export this source.',
              })
            }
          }
        }
        return rows
      })
    },
    async import(input: unknown) {
      allowed()
      if (importing) throw Error('Wait for the current import to finish.')
      const { id, hash } = selection.parse(input)
      importing = true
      try {
        const original = oldLibrary((old) => {
          const project = old.prepare(query + ' AND id=?').get(id)
          if (!project || ![project.installed, project.draft].includes(hash))
            throw Error('The previous library changed. Review it again.')
          return read(old, hash)
        })
        const dir = join(db.policy.storage, 'Recovery')
        mkdirSync(dir, { recursive: true, mode: 0o700 })
        if (lstatSync(dir).isSymbolicLink()) throw Error('Recovery cannot be a directory link.')
        const path = join(dir, 'Legacy-Work-' + hash + '.artifact.json')
        if (!existsSync(path)) {
          const temporary = path + '.' + randomUUID()
          writeFileSync(temporary, archive(original), { flag: 'wx', mode: 0o600, flush: true })
          renameSync(temporary, path)
        }
        if (lstatSync(path).isSymbolicLink() || hashSource(unpack(readFileSync(path, 'utf8'))) !== hash)
          throw Error('Recovery copy failed verification.')
        const plan = original.manifest.sdkVersion === 2 ? null : await migrationPlan(original)
        if (plan && (plan.review.length || plan.checks.length))
          throw Error(
            'Conversion needs manual edits. Use the original SDK upgrade review first. A source backup is in Recovery.',
          )
        const next = plan?.source || original
        if (!compatibility(next.manifest, inventory()).installable)
          throw Error('This app needs a capability unavailable in the browser.')
        const target = hashSource(next)
        const found = db.all('project').find((p) => !p.archived && p.draftHash === target)
        if (found) return found.id
        const key = await add(next)
        if (db.require('project', key).draftHash !== target)
          throw Error('Imported draft verification failed. Recovery contains the original package.')
        return key
      } finally {
        importing = false
      }
    },
  }
}
