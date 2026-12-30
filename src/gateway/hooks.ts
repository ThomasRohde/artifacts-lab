import { basename, join, resolve } from 'node:path'
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { events } from '../contracts/surface'
import type { Registration } from './router'
import { fail, fingerprint } from './store'
import { localFolder, replace, uid } from './session'
import type { PipeHost } from './pipe'
type LinkHost = Pick<
  PipeHost,
  'router' | 'root' | 'exe' | 'provision' | 'refresh' | 'revoke' | 'cipher'
> & { nodePath?: string }

function plain(v: unknown) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
export function repository(dir: string) {
  const root = resolve(dir)
  if (
    !/^[a-zA-Z]:[\\/]/.test(root) ||
    realpathSync.native(root).toLowerCase() !== root.toLowerCase() ||
    !lstatSync(root).isDirectory()
  )
    fail('DENIED', 'Select a local Git checkout without directory links.')
  const marker = lstatSync(join(root, '.git'), { throwIfNoEntry: false })
  if (!marker || marker.isSymbolicLink() || (!marker.isFile() && !marker.isDirectory()))
    fail('INVALID', 'Select the root of a Git repository or linked worktree.')
  return root
}
export const hookPath = {
  Codex: '.codex/hooks.json',
  'Claude Code': '.claude/settings.local.json',
  Copilot: '.github/copilot/settings.local.json',
  Antigravity: '.agents/hooks.json',
}
type Agent = keyof typeof hookPath
const agentOf = (r: Registration): Agent =>
  r.agent && Object.hasOwn(hookPath, r.agent) ? (r.agent as Agent) : 'Codex'
function current(dir: string, agent: Agent, create = false) {
  let folder = repository(dir)
  const parts = hookPath[agent].split('/'),
    name = parts.pop()!
  for (const segment of parts) {
    folder = join(folder, segment)
    if (create) localFolder(folder)
    const info = lstatSync(folder, { throwIfNoEntry: false })
    if (info && (!info.isDirectory() || info.isSymbolicLink()))
      fail('DENIED', 'The configuration folder is redirected.')
  }
  const file = join(folder, name)
  const f = lstatSync(file, { throwIfNoEntry: false })
  if (f && (!f.isFile() || f.nlink !== 1 || f.isSymbolicLink() || f.size > 512000))
    fail('DENIED', 'The hook configuration is linked or too large.')
  const raw = f ? readFileSync(file, 'utf8') : undefined
  let doc
  try {
    doc = raw == null ? {} : JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch {
    fail('INVALID', 'Existing hooks are not valid JSON. Nothing was changed.')
  }
  if (!plain(doc) || (doc.hooks !== undefined && !plain(doc.hooks)))
    fail('INVALID', 'Review the existing hooks format first.')
  return { file, raw, doc }
}
// Keep the initial pre-install state, plus the last three encrypted recovery points.
// Only our own regular files qualify. Rotating a backup must never block revocation.
function rotateBackups(folder: string, r: Registration) {
  try {
    const backups = readdirSync(folder)
      .filter(
        (n) =>
          n !== r.backup && n.startsWith(r.id + '-') && /^[a-f0-9]{32}-[a-f0-9]{32}\.dpapi$/.test(n),
      )
      .map((n) => ({ file: join(folder, n), info: lstatSync(join(folder, n)) }))
      .filter((b) => b.info.isFile() && b.info.nlink === 1 && !b.info.isSymbolicLink())
      .sort((a, b) => b.info.mtimeMs - a.info.mtimeMs)
    for (const b of backups.slice(3)) unlinkSync(b.file)
  } catch {
    /* Leave the encrypted originals alone on failure. */
  }
}
export class RepositoryLinks {
  constructor(readonly host: LinkHost) {}
  private entry(id: string, event: string, agent: Agent) {
    const path = this.host.exe
    if (/["%!\r\n]/.test(path)) fail('DENIED', 'Choose a helper path without shell substitutions.')
    if (this.host.nodePath && (agent !== 'Codex' || /["%!\r\n]/.test(this.host.nodePath)))
      fail('DENIED', 'Use the approved Node executable and Codex.')
    const args = ['hook', '--profile', this.host.router.policy.profile.toLowerCase(), '--client', id]
    if (agent === 'Copilot') return { type: 'command', exec: path, args, timeoutSec: 3 }
    if (agent === 'Claude Code')
      return {
        hooks: [
          {
            type: 'command',
            shell: 'powershell',
            command: "& '" + path.replaceAll("'", "''") + "' " + args.join(' '),
            timeout: 3,
          },
        ],
      }
    if (agent === 'Antigravity') {
      if (/[&$<>^|]/.test(path)) fail('DENIED', 'This preview requires a simple install path.')
      const command = { type: 'command', command: '"' + path + '" ' + args.join(' '), timeout: 3 }
      return event.endsWith('ToolUse') ? { matcher: '.*', hooks: [command] } : command
    }
    return {
      hooks: [
        {
          type: 'command',
          command:
            (this.host.nodePath ? "& '" + this.host.nodePath.replaceAll("'", "''") + "' '" : "& '") +
            path.replaceAll("'", "''") +
            "' hook --profile " +
            this.host.router.policy.profile.toLowerCase() +
            ' --client ' +
            id,
          timeout: 3,
          async: !['Stop', 'SessionEnd', 'Interrupt'].includes(event),
        },
      ],
    }
  }
  private events(r: Registration): readonly string[] {
    const common = ['SessionStart', 'PreToolUse', 'PostToolUse', 'Stop']
    switch (agentOf(r)) {
      case 'Antigravity':
        return common
      case 'Claude Code':
        return [
          ...common,
          'SessionEnd',
          'UserPromptSubmit',
          'PostToolUseFailure',
          'SubagentStart',
          'SubagentStop',
          'PermissionRequest',
        ]
      case 'Copilot':
        return [...common, 'SessionEnd', 'UserPromptSubmit', 'PostToolUseFailure']
      default:
        return events
    }
  }
  private block(r: Registration) {
    return r.agent === 'Antigravity' ? 'artifacts-lab-' + r.id : 'hooks'
  }
  private check(r: Registration) {
    if (r.type !== 'repository' || !r.directory || !r.repository)
      fail('INVALID', 'Select a connected repository.')
    const p = this.host.router.policy
    if (
      !this.host.router.allowed('repository') ||
      !p.background ||
      (p.profile === 'Work' &&
        (agentOf(r) !== 'Codex' ||
          !p.gateway?.repositories.some((path) => path.toLowerCase() === r.directory!.toLowerCase()) ||
          r.files))
    )
      fail('DENIED', 'Collection is unavailable under this profile policy.')
    return r.directory
  }
  inspect(r: Registration) {
    try {
      const { doc } = current(this.check(r), agentOf(r)),
        hooks = doc[this.block(r)]
      return (
        hooks?.enabled !== false &&
        this.events(r).every(
          (name) =>
            Array.isArray(hooks?.[name]) &&
            hooks[name].filter((g: any) => isDeepStrictEqual(g, this.entry(r.id, name, agentOf(r))))
              .length === 1,
        )
      )
    } catch {
      return false
    }
  }
  async install(app: string, name: string, dir: string, files = false, agent: Agent = 'Codex') {
    const router = this.host.router,
      s = router.service(app)
    const cap = s.spec.capabilities.find((c) => c.name === name)
    if (!s.spec.background || cap?.preset !== 'development' || cap.version !== 1)
      fail('INVALID', 'Declare a background development event at version 1.')
    dir = repository(dir)
    if (
      [...router.clients.values()].some(
        (r) => r.type === 'repository' && !r.revoked && r.directory?.toLowerCase() === dir.toLowerCase(),
      )
    )
      fail('CONFLICT', 'This profile is already connected to this repository.')
    const r: Registration = {
      id: uid(),
      label: basename(dir).slice(0, 100),
      type: 'repository',
      created: Date.now(),
      grants: [router.grant(app, name)],
      enabled: true,
      repository: uid(),
      directory: dir,
      agent,
      files: files && agent === 'Codex',
    }
    this.check(r)
    const { raw } = current(dir, agent)
    if (raw && /(?:LabGateway\.exe|lab-work-client\.cjs)/i.test(raw))
      fail(
        'CONFLICT',
        'A Lab integration already exists here. Remove it in its original profile before reconnecting.',
      )
    await this.host.provision(r)
    try {
      await this.patch(r)
      return r
    } catch (e) {
      this.host.revoke(r.id)
      router.clients.delete(r.id)
      router.save()
      throw e
    }
  }
  // Moving a checkout preserves its opaque identity only with the user's explicit
  // folder selection and the original hook entry. Never search the disk for projects.
  relocate(r: Registration, path: string) {
    const old = r.directory,
      router = this.host.router
    if (!old || existsSync(old) || r.revoked || router.clients.get(r.id) !== r)
      fail('CHANGED', 'Only a missing checkout can be moved.')
    const directory = repository(path)
    const candidate = { ...r, directory }
    this.check(candidate)
    if (
      [...router.clients.values()].some(
        (other) => other !== r && other.directory?.toLowerCase() === directory.toLowerCase(),
      )
    )
      fail('CONFLICT', 'This folder already has an integration.')
    const { doc } = current(directory, agentOf(r))
    const hooks = doc[this.block(r)]
    if (
      !this.events(r).some(
        (event) =>
          Array.isArray(hooks?.[event]) &&
          hooks[event].some((item: unknown) =>
            isDeepStrictEqual(item, this.entry(r.id, event, agentOf(r))),
          ),
      )
    )
      fail(
        'DENIED',
        'This folder does not contain the original hooks. Select the moved checkout or connect a new repository.',
      )
    const previous = r.label
    r.directory = directory
    r.label = basename(directory).slice(0, 100)
    try {
      this.host.refresh(r)
      router.save()
      router.invalidate(r.id)
    } catch (error) {
      r.directory = old
      r.label = previous
      this.host.refresh(r)
      router.save()
      throw error
    }
  }
  async patch(r: Registration) {
    const dir = this.check(r),
      agent = agentOf(r),
      { file, raw, doc } = current(dir, agent, true)
    const keyName = this.block(r)
    const hooks = (doc[keyName] ??= {})
    if (!plain(hooks) || hooks.enabled === false)
      fail('INVALID', 'Check the existing hook configuration. Disabled groups stay disabled.')
    if (raw && /(?:LabGateway\.exe|lab-work-client\.cjs)/i.test(raw) && !raw.includes(r.id))
      fail('CONFLICT', 'Another Lab integration is present.')
    let edits = 0
    for (const name of this.events(r)) {
      const expected = this.entry(r.id, name, agentOf(r))
      const groups = (hooks[name] ??= [])
      if (!Array.isArray(groups)) fail('INVALID', 'Review existing hook groups first.')
      if (groups.filter((g) => isDeepStrictEqual(g, expected)).length === 1) continue
      if (groups.some((g) => JSON.stringify(g).includes(r.id)))
        fail('CONFLICT', 'An existing Lab hook was edited. Review it before repair.')
      groups.push(expected)
      edits++
    }
    if (!edits) return
    const body = JSON.stringify(doc, null, 2) + '\n'
    if (Buffer.byteLength(body) > 512000)
      fail('LIMIT', 'This configuration is too large to update safely.')
    const old = raw ?? null
    const sealed = await this.host.cipher.seal(JSON.stringify({ old }))
    const backup = join(this.host.root, 'backups')
    localFolder(backup)
    const key = r.id + '-' + uid() + '.dpapi'
    writeFileSync(join(backup, key), sealed, { flag: 'wx' })
    if (this.host.router.clients.get(r.id) !== r || r.revoked || current(dir, agent).raw !== raw)
      fail('CHANGED', 'Configuration changed. Review it and try again.')
    if (!r.backup) {
      r.backup = key
      r.installedHash = fingerprint(body)
    }
    this.host.router.save()
    if (raw === undefined) writeFileSync(file, body, { flag: 'wx' })
    else replace(file, body)
    rotateBackups(backup, r)
  }
  async remove(r: Registration) {
    if (r.type !== 'repository' || !r.directory) fail('INVALID', 'Choose a connected repository.')
    // Always withdraw credentials, even when the checkout moved or policy now forbids collection.
    this.host.revoke(r.id)
    const dir = r.directory
    const agent = agentOf(r)
    const { file, raw, doc } = current(dir, agent)
    const hooks = doc[this.block(r)]
    if (raw !== undefined) {
      const folder = join(this.host.root, 'backups')
      localFolder(folder)
      const saved = await this.host.cipher.seal(JSON.stringify({ old: raw }))
      writeFileSync(join(folder, r.id + '-' + uid() + '.dpapi'), saved, { flag: 'wx' })
      let next: string | null = raw
      if (r.backup && r.installedHash === fingerprint(raw)) {
        const cipher = readFileSync(join(folder, r.backup), 'utf8')
        next = JSON.parse(await this.host.cipher.open(cipher)).old
      } else if (plain(hooks) && raw.includes(r.id)) {
        for (const name of this.events(r)) {
          const expected = this.entry(r.id, name, agentOf(r))
          const items = hooks[name]
          if (!Array.isArray(items)) continue
          const keep = items.filter((g) => !isDeepStrictEqual(g, expected))
          if (keep.length === items.length) continue
          if (keep.length) hooks[name] = keep
          else delete hooks[name]
        }
        if (!Object.keys(hooks).length) delete doc[this.block(r)]
        next = Object.keys(doc).length ? JSON.stringify(doc, null, 2) + '\n' : null
      }
      if (current(dir, agent).raw !== raw)
        fail('CHANGED', 'Access has stopped. The hook file changed during removal. Try again.')
      if (next === null) unlinkSync(file)
      else if (next !== raw) replace(file, next)
      rotateBackups(folder, r)
      if (next?.includes(r.id))
        fail('CHANGED', 'Access stopped. Review the edited Lab hooks in this checkout.')
    }
    const router = this.host.router,
      s = router.services.get(r.grants[0]?.app)
    if (s && !router.settings.paused.includes(s.id))
      for (const topic of s.spec.capabilities.filter((c) => c.on === 'repository.removed')) {
        try {
          router.owner(s.id, { op: 'publish', name: topic.name, input: { repository: r.repository } })
        } catch {
          /* A notification never prevents removal. */
        }
      }
    // Disconnect can happen in Connections while the owning app is closed.
    // Retain only the display name for as long as that app has observations.
    if (r.repository && r.grants[0])
      router.store.rememberRepository(r.grants[0].app, r.repository, basename(dir).slice(0, 100))
    delete r.directory
    delete r.backup
    delete r.installedHash
    this.host.router.clients.delete(r.id)
    this.host.router.save()
  }
}
