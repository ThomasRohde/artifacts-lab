import { ActivityLog } from './activity'
import type { RuntimeTask } from '../shared/credentials'
import type { Flow, Execution } from '../shared/workflow'
import { initCollections, clearCollections, dumpData, restoreData } from './collections'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  lstatSync,
  unlinkSync,
  readdirSync,
  rmdirSync,
} from 'node:fs'
import { join } from 'node:path'
import { deflateSync, inflateSync } from 'node:zlib'
import { digest, hashSource } from './build'
import { privateUpdate, type MigrationPlan } from '../shared/migration'
import { type Bundle, starter } from '../shared/project'
import type { AgentSettings, Attachment } from '../shared/agent'
import {
  emptyDraft,
  type Activity,
  type Job,
  type Grant,
  type Media,
  type Message,
  type StudioSession,
  type Project,
  type Server,
  type Settings,
  type Share,
  type Version,
} from '../shared/types'
import { switches, type Policy, type Switch } from '../shared/profile'
import { defaults, type Retention } from '../shared/types'
export const dayMs = 86400000
type Kinds = {
  project: Project
  activity: Activity
  job: Job
  task: RuntimeTask
  flow: Flow
  execution: Execution
  grant: Grant
  share: Share
  server: Server
  message: Message
  session: StudioSession
  version: Version
}
export type Scope = 'preview' | 'installed'
export class Registry {
  projectsRevision = 0
  db: DatabaseSync
  activity: ActivityLog
  constructor(public policy: Policy) {
    mkdirSync(policy.storage, { recursive: true })
    this.db = new DatabaseSync(join(policy.storage, 'library.sqlite'))
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL,id TEXT NOT NULL,app TEXT,at INTEGER NOT NULL,value TEXT NOT NULL,PRIMARY KEY(kind,id));
   CREATE INDEX IF NOT EXISTS record_order ON records(kind,app,at DESC);
   CREATE TABLE IF NOT EXISTS blobs(hash TEXT PRIMARY KEY,kind TEXT NOT NULL,created INTEGER NOT NULL,payload BLOB NOT NULL);
   CREATE TABLE IF NOT EXISTS storage(app TEXT NOT NULL,scope TEXT NOT NULL,key TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(app,scope,key));
   CREATE TABLE IF NOT EXISTS pc_history(seq INTEGER PRIMARY KEY,app TEXT,at INTEGER,entry TEXT);
   CREATE TABLE IF NOT EXISTS settings(id TEXT PRIMARY KEY,value TEXT NOT NULL);`)
    initCollections(this.db)
    this.activity = new ActivityLog(this.db)
    this.atomic(() => {
      if (!this.activity.migrate()) return
      // Only a current v2 flow with an outstanding failure is actionable.
      // Previous-generation jobs and manually paused schedules stay quiet.
      for (const f of this.all('flow')) {
        if (f.enabled || !f.issue) continue
        const app = this.get('project', f.appId)
        if (!app || app.archived || app.installed?.manifest.sdkVersion !== 2) continue
        const run = this.all('execution', f.appId).find((x) => x.flow === f.id)
        this.put('activity', {
          id: randomUUID(),
          appId: f.appId,
          at: run?.end || f.last || f.at,
          kind: 'error',
          title: 'Automation paused',
          detail: '',
          facts: { source: 'flow', flow: f.id, run: run?.id, dispatched: run?.dispatched },
        })
      }
    })
    if (policy.profile === 'Personal') {
      const limits = this.settings().limits
      for (const key of switches) if (typeof limits?.[key] === 'boolean') policy[key] = limits[key]!
    }
    for (const p of this.all('project')) {
      // v1.0 created the first message synchronously, before any source existed.
      // An import had a source checkpoint before a developer could start a turn.
      if (!p.origin) {
        const first = this.all('message', p.id).at(-1)
        const earliest = this.all('version', p.id).at(-1)
        p.origin =
          first &&
          earliest &&
          first.stage === 'complete' &&
          first.hash === earliest.hash &&
          first.request.text === p.goal &&
          first.at >= p.created &&
          first.at - p.created < 5000 &&
          first.at <= earliest.at &&
          earliest.kind === 'auto' &&
          earliest.label === (p.goal || 'Visual edit').slice(0, 140)
            ? 'studio'
            : 'import'
        this.put('project', p)
      }
      if (p.active) {
        const m = this.get('message', p.active)
        if (m) {
          m.stage = 'stopped'
          m.response = 'Interrupted before completion. Reuse this prompt when ready.'
          m.finished = Date.now()
          this.put('message', m)
        }
        delete p.active
        p.paused = true
        this.put('project', p)
      }
      if (p.queue.length && !p.paused) {
        p.paused = true
        this.put('project', p)
      }
    }
    for (const project of this.all('project')) this.protectLegacy(project.id)
    for (const job of this.all('job'))
      if (job.busy) {
        job.busy = false
        job.enabled = false
        job.error = 'Execution interrupted. Review before retrying.'
        this.put('job', job)
      }
    for (const row of this.db.prepare("SELECT id FROM timeline WHERE outcome='Running'").all()) {
      const item = this.require('activity', String(row.id))
      item.kind = 'error'
      item.detail = 'Interrupted. Review before retrying.'
      item.facts = { source: item.turn ? 'studio' : 'host', ...item.facts, code: 'INTERRUPTED' }
      this.put('activity', item)
    }
    this.purge()
  }
  close() {
    this.db.close()
  }
  atomic<T>(op: () => T) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = op()
      this.db.exec('COMMIT')
      return value
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  get<K extends keyof Kinds>(kind: K, id: string): Kinds[K] | undefined {
    const row = this.db.prepare('SELECT value FROM records WHERE kind=? AND id=?').get(kind, id)
    return row ? JSON.parse(String(row.value)) : undefined
  }
  require<K extends keyof Kinds>(kind: K, id: string): Kinds[K] {
    const result = this.get(kind, id)
    if (!result) throw Error('No matching ' + kind + ' in this profile.')
    return result
  }
  put<K extends keyof Kinds>(kind: K, record: Kinds[K]): Kinds[K] {
    if (kind === 'project') this.projectsRevision++
    if (kind === 'activity' && !this.db.isTransaction) return this.atomic(() => this.put(kind, record))
    const app = 'appId' in record ? record.appId : kind === 'project' ? record.id : null
    this.db
      .prepare('INSERT OR REPLACE INTO records(kind,id,app,at,value) VALUES(?,?,?,?,?)')
      .run(kind, record.id, app || null, 'at' in record ? record.at : Date.now(), JSON.stringify(record))
    if (kind === 'activity') this.activity.record(record as Activity)
    return record
  }
  delete(kind: keyof Kinds, id: string) {
    if (kind === 'project') this.projectsRevision++
    this.db.prepare('DELETE FROM records WHERE kind=? AND id=?').run(kind, id)
  }
  all<K extends keyof Kinds>(kind: K, app?: string, limit = 100000): Kinds[K][] {
    const rows = this.db
      .prepare(
        'SELECT value FROM records WHERE kind=?' +
          (app ? ' AND app=?' : '') +
          ' ORDER BY at DESC,rowid DESC LIMIT ?',
      )
      .all(kind, ...(app ? [app] : []), limit)
    return rows.map((r) => JSON.parse(String(r.value)))
  }
  // Filter before limiting. A busy second session must never displace or
  // accidentally contribute context to an earlier one.
  conversation(app: string, session: string, limit: number) {
    return this.db
      .prepare(
        "SELECT value FROM records WHERE kind='message' AND app=? AND coalesce(json_extract(value,'$.sessionId'),app)=? ORDER BY at DESC,rowid DESC LIMIT ?",
      )
      .all(app, session, limit)
      .map((r) => JSON.parse(String(r.value)) as Message)
  }
  conversationCount(app: string, session: string) {
    return Number(
      this.db
        .prepare(
          "SELECT count(*) AS n FROM records WHERE kind='message' AND app=? AND coalesce(json_extract(value,'$.sessionId'),app)=?",
        )
        .get(app, session)?.n,
    )
  }
  count(kind: keyof Kinds, app: string) {
    return Number(
      this.db.prepare('SELECT count(*) AS n FROM records WHERE kind=? AND app=?').get(kind, app)?.n,
    )
  }
  windowState(id: string): unknown {
    const row = this.db.prepare('SELECT value FROM settings WHERE id=?').get('window:' + id)
    if (!row) return
    try {
      return JSON.parse(String(row.value))
    } catch {
      return undefined
    }
  }
  saveWindowState(id: string, value: unknown) {
    const key = 'window:' + id
    if (value === undefined) this.db.prepare('DELETE FROM settings WHERE id=?').run(key)
    else
      this.db
        .prepare('INSERT OR REPLACE INTO settings(id,value) VALUES(?,?)')
        .run(key, JSON.stringify(value))
  }
  settings(): Settings {
    const row = this.db.prepare("SELECT value FROM settings WHERE id='user'").get()
    return row
      ? JSON.parse(String(row.value))
      : {
          theme: 'System',
          runtime: this.policy.profile === 'Personal' ? { provider: 'codex' } : undefined,
          preferred: this.policy.profile === 'Personal' ? 'codex' : 'copilot',
          notifications: true,
          desktop: false,
        }
  }
  private trimPc() {
    const days = this.policy.profile === 'Work' ? this.policy.pc?.retentionDays || 7 : 30
    this.db
      .prepare(
        'DELETE FROM pc_history WHERE at<? OR seq NOT IN (SELECT seq FROM pc_history ORDER BY seq DESC LIMIT 500)',
      )
      .run(Date.now() - days * 86400000)
  }
  recordPc(value: import('../shared/types').PcRecord) {
    if (this.policy.profile === 'Work' && this.policy.pc?.audit === 'minimal')
      value = { ...value, operation: 'Native operation', runtime: 'Windows' }
    this.db
      .prepare('INSERT INTO pc_history(app,at,entry) VALUES(?,?,?)')
      .run(value.app, value.at, JSON.stringify(value))
    this.trimPc()
  }
  pcAudit(): import('../shared/types').PcRecord[] {
    const days = this.policy.profile === 'Work' ? this.policy.pc?.retentionDays || 7 : 30
    return this.db
      .prepare('SELECT entry FROM pc_history WHERE at>=? ORDER BY seq DESC LIMIT 500')
      .all(Date.now() - days * 86400000)
      .map((r) => JSON.parse(r.entry as string))
  }
  saveSettings(settings: Settings) {
    this.db.prepare("INSERT OR REPLACE INTO settings VALUES('user',?)").run(JSON.stringify(settings))
  }
  setPolicy(key: Switch, enabled: boolean) {
    if (this.policy.profile !== 'Personal' || !switches.includes(key) || typeof enabled !== 'boolean')
      throw Error('Only Personal settings can be changed here.')
    const settings = this.settings()
    this.saveSettings({ ...settings, limits: { ...settings.limits, [key]: enabled } })
    this.policy[key] = enabled
  }
  retention(): Retention {
    return this.policy.profile === 'Personal'
      ? (this.settings().retention ?? defaults)
      : (this.policy.retention ?? defaults)
  }
  add(goal: string, settings: AgentSettings, origin: Project['origin'] = 'import') {
    const at = Date.now(),
      title = goal.trim().split(/\s+/).slice(0, 5).join(' ').slice(0, 48)
    const p: Project = {
      id: randomUUID(),
      goal,
      origin,
      settings,
      created: at,
      modified: at,
      pinned: false,
      queue: [],
      paused: false,
      input: emptyDraft(),
      manifest: { ...starter.manifest, name: title || 'Untitled app', description: 'Draft' },
    }
    return this.put('project', p)
  }
  log(
    kind: Activity['kind'],
    title: string,
    detail = '',
    appId?: string,
    ref?: Pick<Activity, 'job' | 'turn' | 'facts'>,
  ) {
    return this.put('activity', { id: randomUUID(), kind, at: Date.now(), appId, title, detail, ...ref })
  }
  private writeBlob(hash: string, kind: string, raw: string) {
    this.db
      .prepare('INSERT OR IGNORE INTO blobs VALUES (?,?,?,?)')
      .run(hash, kind, Date.now(), deflateSync(raw))
    return hash
  }
  private readBlob(hash: string, kind: string) {
    const row = this.db.prepare('SELECT payload FROM blobs WHERE hash=? AND kind=?').get(hash, kind)
    if (!row) throw Error('The saved ' + kind + ' is no longer available.')
    return inflateSync(row.payload as Uint8Array).toString('utf8')
  }
  attach(item: Attachment): Media {
    const hash = digest(item.mime + ':' + item.data)
    this.writeBlob(hash, 'media', JSON.stringify(item))
    return { hash, name: item.name, mime: item.mime }
  }
  media(hash: string): Attachment {
    return JSON.parse(this.readBlob(hash, 'media'))
  }
  bundle(hash: string) {
    const b: Bundle = JSON.parse(this.readBlob(hash, 'bundle'))
    if (b.hash !== hash || hashSource(b.source) !== hash)
      throw Error('The saved version could not be verified.')
    return b
  }
  publishDraft(id: string, b: Bundle, label: string) {
    this.materialize(id, b)
    return this.atomic(() => this.saveDraft(id, b, label))
  }
  private saveDraft(id: string, b: Bundle, label: string) {
    this.writeBlob(b.hash, 'bundle', JSON.stringify(b))
    const p = this.require('project', id)
    p.draftHash = b.hash
    p.manifest = b.source.manifest
    p.modified = Date.now()
    delete p.failed
    this.put('project', p)
    this.checkpoint(p, label)
    return p
  }
  private sourceFiles(b: Bundle) {
    return {
      'manifest.json': JSON.stringify(b.source.manifest, null, 2),
      'app.tsx': b.source.tsx,
      'styles.css': b.source.css,
      ...b.source.native,
    }
  }
  private sourcePath(id: string, hash: string) {
    if (!/^[a-f0-9-]{36}$/.test(id) || !/^[a-f0-9]{64}$/.test(hash))
      throw Error('Invalid source directory.')
    let dir = this.policy.storage
    for (const name of ['Source', id, hash]) {
      dir = join(dir, name)
      if (existsSync(dir) && (!lstatSync(dir).isDirectory() || lstatSync(dir).isSymbolicLink()))
        throw Error('Unexpected link in project directory.')
    }
    return dir
  }
  private pruneSource(id: string, retained: Set<string>) {
    const root = join(this.policy.storage, 'Source', id)
    try {
      if (
        !existsSync(root) ||
        lstatSync(join(this.policy.storage, 'Source')).isSymbolicLink() ||
        lstatSync(root).isSymbolicLink()
      )
        return
      for (const hash of readdirSync(root)) {
        if (retained.has(hash) || !/^[a-f0-9]{64}$/.test(hash)) continue
        try {
          const path = this.sourcePath(id, hash),
            files = Object.entries(this.sourceFiles(this.bundle(hash)))
          // A modified source folder belongs to the user. Leave the entire folder in place.
          if (
            readdirSync(path).length !== files.length ||
            !files.every(([name, value]) => {
              const file = join(path, name)
              return lstatSync(file).isFile() && readFileSync(file, 'utf8') === value
            })
          )
            continue
          for (const [name] of files) unlinkSync(join(path, name))
          rmdirSync(path)
        } catch {
          /* Missing or in-use copies can stay on disk. */
        }
      }
      if (!readdirSync(root).length) rmdirSync(root)
    } catch {
      /* Never block opening the registry on source cleanup. */
    }
  }
  materialize(id: string, b: Bundle) {
    this.require('project', id)
    const folder = this.sourcePath(id, b.hash)
    mkdirSync(folder, { recursive: true })
    for (const [name, value] of Object.entries(this.sourceFiles(b))) {
      const file = join(folder, name)
      if (!existsSync(file)) writeFileSync(file, value, { flag: 'wx' })
    }
    return folder
  }
  checkpoint(p: Project, label: string, manual = false) {
    if (!p.draftHash) throw Error('Build a draft first.')
    return this.put('version', {
      id: randomUUID(),
      appId: p.id,
      hash: p.draftHash,
      at: Date.now(),
      label: label.slice(0, 140),
      kind: manual ? 'manual' : 'auto',
      schema: p.manifest.dataVersion,
    })
  }
  // Back up before retiring any 1.x privileges. No source from a legacy bundle is evaluated.
  protectLegacy(id: string) {
    const p = this.require('project', id)
    const source = p.draftHash || p.installed?.hash
    if (
      p.upgrade ||
      !source ||
      (p.manifest.sdkVersion === 2 && (!p.installed || p.installed.manifest.sdkVersion === 2))
    )
      return
    const saved = this.bundle(source)
    if (p.installed) this.bundle(p.installed.hash)
    this.atomic(() => {
      const keys = this.keys(id, 'installed').length
      const prior = this.db
        .prepare("SELECT key,value FROM storage WHERE app=? AND scope='preview' ORDER BY rowid")
        .all(id)
      const grants = this.all('grant', id),
        jobs = this.all('job', id)
      const shares = this.all('share').filter((s) => s.target === id || s.owner === id)
      const backup = (raw: string) => this.writeBlob(digest('data:' + raw), 'data', raw)
      p.upgrade = {
        at: Date.now(),
        source,
        draft: p.draftHash,
        installed: p.installed,
        data: backup(dumpData(this.db, id)),
        keys,
        preview: backup(JSON.stringify(prior)),
        previewKeys: prior.length,
        grants: grants.length,
        shares: shares.length,
        jobs: jobs.length,
      }
      for (const g of grants) this.delete('grant', g.id)
      for (const g of shares) this.delete('share', g.id)
      for (const j of jobs)
        this.put('job', {
          ...j,
          busy: false,
          enabled: false,
          error: 'From SDK v1. Recreate in Automations after review.',
        })
      this.clearData(id, 'preview')
      delete p.previewAt
      p.access = 'ask'
      delete p.askFor
      if (p.queue.length) p.paused = true
      p.manifest = saved.source.manifest
      p.draftHash = source
      this.put('project', p)
      this.log(
        'done',
        'Original preserved · ' + p.manifest.name,
        keys + ' installed values. Review the SDK v2 upgrade in Studio.',
        id,
      )
    })
  }
  checkOriginal(id: string) {
    const p = this.require('project', id)
    const u = p.upgrade
    if (!u) throw Error('No matching SDK v1 backup.')
    if (u.installed) this.bundle(u.installed.hash)
    for (const k of [u.data, u.preview]) {
      const raw = this.readBlob(k, 'data')
      if (digest('data:' + raw) !== k)
        throw Error('Backup integrity check failed. The current version was kept.')
    }
    return this.bundle(u.source).source
  }
  rollbackUpgrade(id: string) {
    const p = this.require('project', id),
      u = p.upgrade
    if (!u || p.active || p.archived) throw Error('Finish current tasks before recovery.')
    const old = this.checkOriginal(id)
    return this.atomic(() => {
      if (p.installed?.manifest.sdkVersion === 2) {
        this.saveData(id, 'Before SDK v1 recovery')
      }
      if (p.draftHash && p.manifest.sdkVersion === 2)
        this.checkpoint(p, 'Draft before SDK v1 recovery', true)
      this.restoreSnapshot(id, u.data)
      this.clearData(id, 'preview')
      for (const grant of this.all('grant', id)) this.delete('grant', grant.id)
      for (const flow of this.all('flow', id)) this.delete('flow', flow.id)
      this.activity.resolve(id, ['flow', 'capability', 'report', 'app', 'launch', 'runtime', 'overflow'])
      p.draftHash = u.source
      p.installed = u.installed
      p.manifest = old.manifest
      p.access = 'ask'
      delete p.askFor
      delete p.failed
      delete p.previewAt
      delete u.accepted
      delete u.reviewed
      u.restored = true
      if (p.queue.length) p.paused = true
      p.modified = Date.now()
      this.put('project', p)
      this.log(
        'done',
        'Restored original · ' + p.manifest.name,
        'SDK v1 source and private data restored for review. No access restored.',
        id,
      )
      return p
    })
  }

  restoreDraft(id: string, version: string) {
    const v = this.require('version', version),
      p = this.require('project', id)
    if (v.appId !== id || p.active || v.kind === 'release')
      throw Error('Finish the running request before restoring this draft.')
    if (this.bundle(v.hash).source.manifest.sdkVersion !== 2)
      throw Error('This checkpoint uses SDK v1. Use the original recovery controls in Version history.')
    return this.publishDraft(id, this.bundle(v.hash), 'Restored · ' + v.label)
  }
  ensurePreview(id: string, reset = false) {
    const p = this.require('project', id)
    if (reset || !p.previewAt || p.previewAt < Date.now() - this.retention().previewDays * dayMs) {
      this.atomic(() => {
        this.clearData(id, 'preview')
      })
    }
    p.previewAt = Date.now()
    this.put('project', p)
  }
  saveData(id: string, label: string) {
    const p = this.require('project', id)
    if (!p.installed) throw Error('Install this app first.')
    const list = this.all('version', id).filter((v) => v.kind === 'manual' && v.data)
    if (list.length >= 12)
      throw Error('Manage this app’s data checkpoints in History before making another.')
    const raw = dumpData(this.db, id)
    const data = this.writeBlob(digest('data:' + raw), 'data', raw)
    return this.put('version', {
      id: randomUUID(),
      appId: id,
      hash: p.installed.hash,
      label,
      at: Date.now(),
      kind: 'manual',
      schema: p.installed.manifest.dataVersion,
      data,
    }).id
  }
  restoreSnapshot(id: string, hash: string) {
    const snapshot = this.readBlob(hash, 'data')
    if (digest('data:' + snapshot) !== hash) throw Error('Data checkpoint could not be verified.')
    this.clearData(id, 'installed')
    restoreData(this.db, id, snapshot)
  }
  recoverData(id: string, version: string) {
    const p = this.require('project', id),
      v = this.require('version', version)
    if (!v.data || v.appId !== id || v.schema !== p.installed?.manifest.dataVersion)
      throw Error('Choose a matching data checkpoint in this profile.')
    this.atomic(() => {
      this.saveData(id, 'Before data recovery')
      this.restoreSnapshot(id, v.data!)
    })
  }
  clearData(id: string, scope: Scope) {
    clearCollections(this.db, id, scope)
    this.db.prepare('DELETE FROM storage WHERE app=? AND scope=?').run(id, scope)
  }
  read(id: string, scope: Scope, key: string) {
    const row = this.db
      .prepare('SELECT value FROM storage WHERE app=? AND scope=? AND key=?')
      .get(id, scope, key)
    return row ? JSON.parse(String(row.value)) : null
  }
  keys(id: string, scope: Scope) {
    return this.db
      .prepare('SELECT key FROM storage WHERE app=? AND scope=? ORDER BY key')
      .all(id, scope)
      .map((x) => String(x.key))
  }
  write(id: string, scope: Scope, key: string, value: unknown) {
    if (value === undefined) {
      this.db.prepare('DELETE FROM storage WHERE app=? AND scope=? AND key=?').run(id, scope, key)
      return
    }
    const text = JSON.stringify(value)
    if (!text || text.length > 1000000) throw Error('Keep each saved value under 1 MB.')
    const usage = this.db
      .prepare(
        'SELECT count(*) AS n,coalesce(sum(length(value)),0) AS size FROM storage WHERE app=? AND scope=? AND key!=?',
      )
      .get(id, scope, key)!
    if (Number(usage.n) >= 5000 || Number(usage.size) + text.length > 25000000)
      throw Error('This app has reached its local storage limit.')
    this.db.prepare('INSERT OR REPLACE INTO storage VALUES(?,?,?,?)').run(id, scope, key, text)
  }
  release(
    id: string,
    hash: string,
    restoreId?: string,
    replace = false,
    finalize?: (p: Project) => void,
    reviewed?: string,
  ) {
    return this.atomic(() => this.commitRelease(id, hash, restoreId, replace, finalize, reviewed))
  }
  installPrivateUpdate(
    request: { id: string; original: string; version: number },
    plan: MigrationPlan,
    bundle: Bundle,
  ) {
    const { id, original, version } = request
    // The smoke test ran asynchronously. A new draft, rollback, queue, or another
    // install must invalidate the result before we touch either project pointer.
    return this.atomic(() => {
      const current = this.require('project', id)
      if (
        current.draftHash !== original ||
        current.installed?.version !== version ||
        !privateUpdate(current, plan, this.policy.profile) ||
        hashSource(plan.source) !== bundle.hash ||
        hashSource(bundle.source) !== bundle.hash
      )
        throw Error('This app changed. Open it again to review the update.')
      this.materialize(id, bundle)
      this.saveDraft(id, bundle, 'Local update')
      // App ID, name and existing shortcuts stay the same.
      return this.commitRelease(id, bundle.hash, undefined, false, undefined, bundle.hash)
    })
  }
  private commitRelease(
    id: string,
    hash: string,
    restoreId?: string,
    replace = false,
    finalize?: (p: Project) => void,
    reviewed?: string,
  ) {
    const p = this.require('project', id)
    if (p.active || p.archived || (!restoreId && (hash !== p.draftHash || p.failed)))
      throw Error('Finish a successful build before installing.')
    const next = this.bundle(hash),
      prev = p.installed
    const dest = restoreId ? this.require('version', restoreId) : null
    if (dest && (!prev || dest.appId !== id || dest.kind !== 'release' || dest.hash !== hash))
      throw Error('Invalid rollback version.')
    if (next.source.manifest.sdkVersion !== 2)
      throw Error('Review the upgrade in Studio. SDK v1 cannot run in this host.')
    if (p.upgrade && !p.upgrade.accepted) {
      if (restoreId || reviewed !== hash)
        throw Error('Preview and explicitly accept this converted draft before installing it.')
      this.checkOriginal(id)
      if (prev && prev.manifest.dataVersion !== next.source.manifest.dataVersion)
        throw Error('Keep the original data version during the upgrade to preserve stored values.')
      p.upgrade.accepted = Date.now()
      p.upgrade.reviewed = hash
      p.access = 'ask'
      for (const grant of this.all('grant', id)) this.delete('grant', grant.id)
    }
    const incompatible = prev && prev.manifest.dataVersion !== next.source.manifest.dataVersion
    if (incompatible && !replace)
      throw Error('Storage versions differ. Confirm a data backup and replacement first.')
    if (prev) {
      const snapshot = dumpData(this.db, id)
      const data = this.writeBlob(digest('data:' + snapshot), 'data', snapshot)
      this.put('version', {
        id: randomUUID(),
        appId: id,
        at: Date.now(),
        kind: 'release',
        version: prev.version,
        hash: prev.hash,
        label: prev.manifest.name,
        schema: prev.manifest.dataVersion,
        data,
      })
    }
    if (prev && prev.hash !== hash)
      for (const grant of this.all('grant', id))
        if (grant.capability?.startsWith('pc.')) this.delete('grant', grant.id)
    if (incompatible) {
      if (dest) this.restoreSnapshot(id, dest.data!)
      else this.clearData(id, 'installed')
    }
    p.installed = {
      hash,
      manifest: next.source.manifest,
      version: (prev?.version || 0) + 1,
      at: Date.now(),
    }
    p.modified = Date.now()
    this.put('project', p)
    this.log(
      'done',
      (dest ? 'Rolled back ' : prev ? 'Updated ' : 'Installed ') + p.installed.manifest.name,
      'Version ' + p.installed.version,
      id,
    )
    finalize?.(p)
    return p
  }
  archive(id: string, erase: boolean) {
    const p = this.require('project', id)
    if (p.active) throw Error('Stop the running request first.')
    this.atomic(() => {
      for (const kind of ['job', 'grant'] as const)
        for (const obj of this.all(kind, id)) this.delete(kind, obj.id)
      for (const share of this.all('share'))
        if (share.owner === id || share.target === id) this.delete('share', share.id)
      this.activity.forget(id)
      this.db.prepare('DELETE FROM pc_history WHERE app=?').run(id)
      if (erase) {
        this.projectsRevision++
        this.saveWindowState(id, undefined)
        this.clearData(id, 'installed')
        this.clearData(id, 'preview')
        this.db.prepare('DELETE FROM records WHERE app=?').run(id)
        this.db.prepare('DELETE FROM storage WHERE app=?').run(id)
      } else {
        p.archived = true
        p.pinned = false
        p.paused = true
        this.put('project', p)
      }
    })
    if (erase) {
      this.pruneSource(id, new Set())
      this.collect(true)
    }
  }
  purge(now = Date.now()) {
    this.trimPc()
    this.activity.prune(now)
    const { historyDays, previewDays } = this.retention()
    for (const p of this.all('project')) {
      let newest = true
      for (const v of this.all('version', p.id)) {
        if (v.kind === 'manual') continue
        if (v.kind === 'release' && newest) {
          newest = false
          continue
        }
        if (v.at < now - historyDays * dayMs) this.delete('version', v.id)
      }
      if (p.previewAt && p.previewAt < now - previewDays * dayMs) {
        this.clearData(p.id, 'preview')
        delete p.previewAt
        this.put('project', p)
      }
    }
    this.collect()
  }
  collect(immediate = false) {
    const used = new Set<string>()
    const keep = (m?: Media) => {
      if (m) used.add(m.hash)
    }
    for (const p of this.all('project')) {
      const sources = new Set<string>()
      if (p.draftHash) sources.add(p.draftHash)
      if (p.installed) sources.add(p.installed.hash)
      if (p.upgrade) {
        sources.add(p.upgrade.source)
        if (p.upgrade.installed) sources.add(p.upgrade.installed.hash)
        used.add(p.upgrade.data)
        used.add(p.upgrade.preview)
      }
      for (const v of this.all('version', p.id)) {
        sources.add(v.hash)
        if (v.data) used.add(v.data)
      }
      for (const hash of sources) used.add(hash)
      this.pruneSource(p.id, sources)
      p.input.media.forEach(keep)
      for (const item of p.queue) item.media.forEach(keep)
    }
    for (const session of this.all('session')) {
      session.input.media.forEach(keep)
      for (const item of session.queue) item.media.forEach(keep)
    }
    for (const row of this.db.prepare("SELECT value FROM records WHERE kind='message'").iterate()) {
      const m = JSON.parse(String(row.value)) as Message
      m.request.media.forEach(keep)
      keep(m.before)
      keep(m.after)
    }
    for (const b of this.db.prepare('SELECT hash,kind,created FROM blobs').all()) {
      if (!immediate && b.kind === 'media' && Number(b.created) > Date.now() - dayMs) continue
      if (!used.has(String(b.hash))) this.db.prepare('DELETE FROM blobs WHERE hash=?').run(b.hash)
    }
  }
}
