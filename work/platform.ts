import { Reads } from '../src/gateway/reads'
import { WorkGateway } from './gateway'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { Registry } from '../src/core/registry'
import { policyFor } from '../src/core/policy'
import { Broker, type Caller } from '../src/core/broker'
import { Gateway } from '../src/agents'
import { Connectors } from '../src/core/connectors'
import { StudioService } from '../src/core/studio'
import { platformCommands, platformState } from '../src/core/shell-commands'
import { developmentRoute } from '../src/shared/agent'
import { redact } from '../src/agents/process'
import { archive, hashSource, sourceSchema, unpack } from '../src/core/build'
import { errorOf } from '../src/contracts/errors'
import { Explorer } from '../src/core/explore'
import { starter, type Source } from '../src/shared/project'
import { checkCompatibility } from '../src/shared/compatibility'

type Emit = (event: unknown, session?: string) => void
type View = { owner: string; abort: AbortController; ctx: Caller; last: number }
export async function platform(root: string, emit: Emit) {
  const config = process.env.ARTIFACTS_LAB_WORK_POLICY
  const document = config ? JSON.parse(readFileSync(config, 'utf8')) : undefined
  const approved = document?.agent
  if (approved) delete document.agent
  const policy = policyFor(
    'Work',
    root,
    config
      ? JSON.stringify(document)
      : JSON.stringify({
          localPackages: true,
          sharing: true,
          attachments: true,
          background: true,
          gateway: {
            clients: ['artifact'],
            capabilities: [
              'development.summary',
              'development.toolStatistics',
              'development.activity',
              'development.repositories',
            ],
          },
        }),
  )
  if (!policy.managed || policy.pc || policy.gateway?.http || policy.tools.length)
    throw Error('Invalid or unsupported Work policy. Review the policy file.')
  policy.managed = !!config
  if (policy.providers.includes('copilot')) {
    const agent = z
      .object({
        path: z.string().regex(/^[A-Za-z]:\\[^\r\n"]+\\copilot\.exe$/i),
        models: z.array(z.string().min(1).max(128)).min(1),
      })
      .strict()
      .parse(approved)
    policy.copilotPath = agent.path
    policy.copilotModels = agent.models
  }
  const db = new Registry(policy),
    agents = new Gateway(join(policy.storage, 'Sessions'), policy)
  const mcp = new Connectors(db, agents)
  const views = new Map<string, View>()
  let serial = 0,
    dirty = false
  const changed = () => {
    if (!dirty) {
      dirty = true
      setTimeout(() => {
        dirty = false
        emit({ kind: 'change' })
      }, 30)
    }
  }
  const theme = () => (db.settings().theme === 'Dark' ? 'dark' : 'light')
  function broadcast(
    app: string | undefined,
    target: string | undefined,
    watch: string,
    value?: string,
  ) {
    for (const [id, { owner, ctx }] of views)
      if ((!app || ctx.appId === app) && (!target || target === ctx.target))
        emit({ kind: 'guest', id, watch, value }, owner)
  }
  const documents = new Map<string, { owner: string; answer: (result: unknown, err?: string) => void }>()
  const broker: Broker = new Broker(db, mcp, agents, {
    changed,
    theme,
    devices: [],
    documents: {
      name: 'Browser documents',
      ids: [
        'files.pick',
        'files.read',
        'files.save',
        'files.release',
        'documents.extract',
        'documents.generate',
      ],
      plan: () => ({ once: true, noYolo: true }),
      execute: ({ caller, contract, input }) => {
        const found = [...views].find(
          ([, v]) => v.ctx.windowId === caller.windowId && v.ctx.target === 'installed',
        )
        if (!found || caller.target !== 'installed' || input.folder || documents.size >= 12)
          throw Error('Use an open Work app and choose a single file.')
        if (
          (contract.id === 'files.pick' || contract.id === 'files.save') &&
          (!caller.focused() || !caller.activated?.())
        )
          throw Error('Choose a file using the button in the open app.')
        const [view, { owner }] = found,
          ticket = randomUUID()
        caller.signal.throwIfAborted()
        return new Promise((ok, fail) => {
          const cancel = () => {
            documents.delete(ticket)
            fail(Error('Document request cancelled'))
          }
          caller.signal.addEventListener('abort', cancel, { once: true })
          documents.set(ticket, {
            owner,
            answer: (value, error) => {
              documents.delete(ticket)
              caller.signal.removeEventListener('abort', cancel)
              if (error) fail(Error(error))
              else ok(value)
            },
          })
          emit({ kind: 'document', action: contract.id, input, ticket, view }, owner)
        })
      },
    },
    approvals: () => {
      changed()
      emit({ kind: 'navigate', page: 'Connections', panel: 'approval' })
    },
    event: (app, target, event) => broadcast(app, target, 'event', event),
    storage: (app, target, key) => broadcast(app, target, 'storage', key),
    accessChanged: (id) => broadcast(id, undefined, 'connection-access'),
    native: async (c, method, args) => {
      if (method === 'gateway.info') return gateway.info(c.appId)
      if (method === 'gateway' && c.target === 'installed')
        return gateway.configure(c.appId, args[0], c.signal)
      throw Error('Unavailable in Work.')
    },
  })
  const router = broker.gateway.router
  router.reader = new Reads(policy.storage)
  router.opened = (id) =>
    [...views.values()].some((v) => v.ctx.appId === id && v.ctx.target === 'installed')
  router.changed = changed
  const reviews = new Map<string, (answer: number) => void>()
  const gateway = new WorkGateway(router, async (title, detail, choices, signal) => {
    if (signal?.aborted || reviews.size >= 4) return 0
    const id = randomUUID()
    return new Promise<number>((resolve) => {
      const abort = () => finish(0)
      function finish(n: number) {
        if (!reviews.delete(id)) return
        signal?.removeEventListener('abort', abort)
        clearTimeout(timer)
        emit({ kind: 'dismissReview', id })
        resolve(n)
      }
      const timer = setTimeout(abort, 55000)
      signal?.addEventListener('abort', abort, { once: true })
      reviews.set(id, (n) => finish(Number.isInteger(n) && n >= 0 && n < choices.length ? n : 0))
      emit({ kind: 'workReview', id, title, detail, choices })
    })
  })
  const explorer = new Explorer(broker)
  const studio = new StudioService(db, agents, {
    compiler: ':typescript:',
    cwd: policy.storage,
    dir: __dirname,
    changed,
    stream: (message) => emit({ kind: 'message', message }),
    capture: async () => undefined,
    inventory: () =>
      broker.inventory().map(({ id, blocked, available }) => ({ id, blocked, available })),
    check: async (_, bundle) => {
      if (!bundle.js) throw Error('Compilation produced no JavaScript.')
      return ['TypeScript and manifest validated']
    },
    refresh: async (id) => {
      invalidate(id, 'preview')
    },
  })
  const commands = platformCommands({ db, policy, studio, broker, changed })
  const samples = JSON.parse(readFileSync(join(__dirname, 'examples.json'), 'utf8'))
  const existing = (source: Source) =>
    db.all('project').find((p) => !p.archived && p.installed?.hash === hashSource(source))?.id
  function invalidate(app: string, target?: string) {
    for (const [key, v] of views)
      if (v.ctx.appId === app && (!target || v.ctx.target === target)) {
        dispose(key)
        emit({ kind: 'replace', id: key }, v.owner)
      }
  }
  function dispose(id: string) {
    const v = views.get(id)
    views.delete(id)
    v?.abort.abort()
  }
  function disconnect(owner: string) {
    for (const [id, v] of views) if (v.owner === owner) dispose(id)
  }
  async function install(id: string, version?: string) {
    const p = db.require('project', id)
    const older = version ? db.require('version', version) : null
    if (older && older.appId !== id) throw Error('Unknown release')
    const hash = older?.hash || p.draftHash
    if (!hash || p.active || p.archived) throw Error('Review the current draft first.')
    const bundle = db.bundle(hash),
      man = bundle.source.manifest
    if (man.sdkVersion !== 2 || !bundle.js || hashSource(bundle.source) !== hash)
      throw Error('Rebuild this source using SDK 2.')
    checkCompatibility(man, broker.inventory())
    if (p.installed && p.installed.manifest.dataVersion !== man.dataVersion)
      throw Error('Changing the storage format requires a separate data migration.')
    db.release(id, hash, version, false)
    invalidate(id)
    router.sync()
    broker.reconcile(id)
    broker.reconcileSharing(id)
    changed()
  }
  async function add(input: unknown, release = false) {
    const source = sourceSchema.parse(input)
    if (source.manifest.sdkVersion !== 2) throw Error('Import an SDK 2 package.')
    const copy = release && existing(source)
    if (copy) return copy
    const p = db.add(source.manifest.description, developmentRoute(db.settings()), 'import')
    try {
      await studio.manual(p.id, source)
    } catch (e) {
      db.archive(p.id, true)
      throw e
    }
    if (release) await install(p.id)
    return p.id
  }
  function open(owner: string, appId: string, target: 'installed' | 'preview') {
    if (views.size >= 80) throw Error('Close an unused tab before opening another app.')
    const p = db.require('project', appId),
      hash = target === 'installed' ? p.installed?.hash : p.draftHash
    if (!hash || p.archived) throw Error('This app has no available build.')
    const b = db.bundle(hash)
    if (!b.js || b.source.manifest.sdkVersion !== 2) throw Error('Build this source in Studio.')
    const id = randomUUID(),
      abort = new AbortController()
    const ctx: Caller = {
      appId,
      target,
      hash,
      signal: abort.signal,
      windowId: ++serial,
      focused: () => false,
      delta: (key, delta) => emit({ kind: 'guest', id, key, delta }, owner),
    }
    views.set(id, { owner, abort, ctx, last: Date.now() })
    return {
      id,
      js: b.js,
      css: b.source.css,
      env: {
        name: b.source.manifest.name,
        preview: target === 'preview',
        theme: theme(),
        version: p.installed?.version || 0,
      },
    }
  }
  async function call(owner: string, key: string, v: any): Promise<unknown> {
    if (Object.hasOwn(commands, key)) return commands[key as keyof typeof commands](v as never)
    switch (key) {
      case 'documentResult': {
        const pending = documents.get(v.ticket)
        if (pending?.owner === owner) pending.answer(v.value, v.error)
        return
      }
      case 'gatewayStatus':
        return gateway.status()
      case 'gatewayManage':
        return gateway.manage(v)
      case 'answerReview':
        return reviews.get(v.id)?.(v.answer)
      case 'snapshot':
        return {
          ...platformState({ db, studio, broker }),
          policy,
          theme: theme(),
          agents: [...agents.agents.values()],
          credentials: [],
          servers: mcp.servers(),
          tools: mcp.tools,
          discovering: false,
          login: { enabled: false, available: false },
          issues: db.activity.current(broker.approvals()),
          openIds: [...views.values()]
            .filter((x) => x.ctx.target === 'installed')
            .map((x) => x.ctx.appId),
          distribution: 'npm',
          version: '4.0.0',
          build: 'Work',
        }
      case 'refresh':
        await agents.discover()
        broker.refreshConnections()
        changed()
        return
      case 'settings': {
        const patch = z
          .object({
            theme: z.enum(['System', 'Light', 'Dark']),
            notifications: z.boolean(),
            preferred: z.enum(['copilot', 'codex', 'claude', 'agy']),
            recovery: z.enum(['stop', 'ask']),
          })
          .partial()
          .strict()
          .parse(v)
        if (patch.preferred && !policy.providers.includes(patch.preferred))
          throw Error('Agent unavailable under Work policy.')
        db.saveSettings({ ...db.settings(), ...patch })
        changed()
        return
      }
      case 'openView':
        return open(
          owner,
          z.string().uuid().parse(v.app),
          z.enum(['installed', 'preview']).parse(v.target),
        )
      case 'closeView':
        if (views.get(v)?.owner === owner) dispose(v)
        return
      case 'guest': {
        const view = views.get(v.id)
        if (
          !view ||
          view.owner !== owner ||
          !Array.isArray(v.args) ||
          v.args.length > 5 ||
          !['cancel', 'invoke'].includes(v.method) ||
          JSON.stringify(v.args).length > 1100000
        )
          throw Error('Request denied')
        view.last = Date.now()
        const ctx = {
          ...view.ctx,
          focused: () => v.focused === true,
          activated: () => v.gesture === true,
        }
        const p = db.require('project', ctx.appId)
        if (p.archived || ctx.hash !== (ctx.target === 'installed' ? p.installed?.hash : p.draftHash))
          throw Error('This view has changed.')
        try {
          return { value: await broker.call(ctx, v.method, v.args) }
        } catch (e) {
          const fault = errorOf(e, redact(e))
          return { error: redact(fault), code: fault.code }
        }
      }
      case 'exampleCopies':
        return Object.fromEntries(
          Object.entries(samples).map(([name, s]) => [name, existing(sourceSchema.parse(s))]),
        )
      case 'example':
        if (!Object.hasOwn(samples, v.name)) throw Error('This example requires Desktop.')
        return add(samples[v.name], v.install === true)
      case 'blank':
        return add(starter)
      case 'importApp':
        if (!policy.localPackages) throw Error('Import blocked')
        return add(unpack(z.string().max(4000000).parse(v)))
      case 'exportApp': {
        if (!policy.localPackages) throw Error('Export blocked')
        const p = db.require('project', v.id),
          hash = v.installed ? p.installed?.hash : p.draftHash
        if (!hash) throw Error('Build first')
        return archive(db.bundle(hash).source)
      }
      case 'install':
        return install(v.id)
      case 'restore':
        if (db.require('version', v.version).kind === 'release') return install(v.id, v.version)
        db.restoreDraft(v.id, v.version)
        invalidate(v.id, 'preview')
        changed()
        return
      case 'trial':
        return explorer.run(v, () => true)
      case 'cancelTrial':
        return explorer.cancel(v)
      case 'exploreDraft':
        return explorer.draft(v)
      case 'gatewayTrial':
        return broker.gateway.trial(v.id, v.input, v.denied)
      case 'cancelTask':
        return broker.ai.cancel(v)
      case 'scenario':
        return broker.setScenario(v.id, v.name)
      case 'stopOperation':
        return broker.stopOperation(v)
      default:
        throw Error('This action is unavailable in Work.')
    }
  }
  await gateway.start()
  await agents.discover(false)
  broker.reconcileSharing()
  router.sync()
  const maintenance = setInterval(() => {
    router.maintenance()
    if (policy.background) broker.tick()
  }, 30000)
  return {
    call,
    disconnect,
    close: () => {
      clearInterval(maintenance)
      for (const id of views.keys()) dispose(id)
      for (const finish of reviews.values()) finish(0)
      gateway.close()
      router.reader?.close()
      broker.gateway.close()
      router.flush()
      db.close()
    },
  }
}
