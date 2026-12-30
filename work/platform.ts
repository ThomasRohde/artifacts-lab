import { protectWork, version } from './upgrade'
import { Exchange } from './folders'
import { localCopilot } from './local-copilot'
import { workServers } from './connectors'
import { migration } from './migration'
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
export async function platform(root: string, emit: Emit, availableTab: () => string | undefined) {
  const config = process.env.ARTIFACTS_LAB_WORK_POLICY
  const document = config ? JSON.parse(readFileSync(config, 'utf8')) : undefined
  const folders = document?.exchangeFolders
  if (document) delete document.exchangeFolders
  const mcpInput = document?.connectors
  if (document) delete document.connectors
  const codex = document?.codex
  if (document) delete document.codex
  const approved = document?.agent
  if (approved) delete document.agent
  const allowMigration = !config || document?.legacyImport === true
  if (document) delete document.legacyImport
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
    throw Error('Invalid library settings. Check the file selected by ARTIFACTS_LAB_WORK_POLICY.')
  policy.managed = !!config
  if (policy.providers.includes('copilot')) {
    const agent = z
      .object({
        path: z.string().regex(/^[A-Za-z]:\\[^\r\n"]+\\copilot\.exe$/i),
        models: z.array(z.string().min(1).max(128)).min(1),
        keychain: z.boolean().default(false),
        studioApiModel: z
          .string()
          .regex(/^gpt-[a-z0-9.-]{1,60}$/)
          .optional(),
      })
      .strict()
      .parse(approved)
    policy.copilotPath = agent.path
    policy.copilotModels = agent.models
    policy.copilotKeychain = agent.keychain
    policy.studioApiModel = agent.studioApiModel
  }
  if (codex !== undefined) {
    policy.workCodex = z
      .object({
        path: z.string().regex(/^[A-Za-z]:\\[^\r\n"]+\\codex\.exe$/i),
        models: z.array(z.string().min(1).max(128)).min(1).max(100),
        binding: z.string().regex(/^[0-9a-f]{64}$/),
        workspace: z.string().uuid(),
      })
      .strict()
      .parse(codex)
    policy.providers.push('codex')
  }
  const exchange = new Exchange(policy.storage, folders)
  const managed = workServers(mcpInput, policy)
  await protectWork(policy.storage)
  const credential = policy.studioApiModel && process.env.ARTIFACTS_LAB_WORK_OPENAI_KEY
  delete process.env.ARTIFACTS_LAB_WORK_OPENAI_KEY
  // Rotate the opaque route ID on every launch. Never resume metered queued work using a replacement key.
  const studioKey =
    policy.studioApiModel && credential
      ? { id: randomUUID(), model: policy.studioApiModel, label: 'Session key', verified: false }
      : undefined
  const db = new Registry(policy),
    agents = new Gateway(
      join(policy.storage, 'Sessions'),
      policy,
      studioKey && credential
        ? {
            record: () => studioKey,
            token: async (id: string) => {
              if (id !== studioKey.id) throw Error('Review the current session key before sending.')
              return credential
            },
            mark: (id: string) => {
              if (id === studioKey.id) studioKey.verified = true
            },
          }
        : undefined,
    )
  const mcp = new Connectors(db, agents, managed)
  const tests = new Map<string, (issue: string) => void>()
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
        ...(exchange.folders.length ? ['files.folder.pick', 'files.list'] : []),
        'files.read',
        'files.save',
        'files.release',
        'documents.extract',
        'documents.generate',
      ],
      plan: () => ({ once: true, noYolo: true }),
      execute: async ({ caller, contract, input }) => {
        const found = [...views].find(
          ([, v]) => v.ctx.windowId === caller.windowId && v.ctx.target === 'installed',
        )
        if (!found || caller.target !== 'installed' || documents.size >= 12)
          throw Error('Use an open app and choose a single file.')
        if (
          (contract.id === 'files.pick' ||
            contract.id === 'files.folder.pick' ||
            contract.id === 'files.save') &&
          (!caller.focused() || !caller.activated?.())
        )
          throw Error('Choose a file using the button in the open app.')
        const [view, { owner }] = found,
          ticket = randomUUID()
        caller.signal.throwIfAborted()
        if (contract.id === 'files.folder.pick') {
          const name = db.require('project', caller.appId).installed!.manifest.name
          const choice = await review(
            'Share a folder with ' + name + '?',
            'This app can read supported top-level documents in the chosen folder until this tab closes. It can save their contents. Only share a folder prepared for this purpose. Subfolders, linked files and files over 2.9 MB are excluded.',
            ['Cancel', ...exchange.folders],
            caller.signal,
          )
          caller.signal.throwIfAborted()
          if (!views.has(view)) return null
          return exchange.pick(view, choice - 1)
        }
        if (contract.id === 'files.list')
          return exchange.list(view, { folder: input.folder, offset: input.offset, limit: input.limit })
        if (exchange.has(view, input.handle)) {
          if (contract.id === 'files.release') {
            exchange.release(view, input.handle)
            return null
          }
          const { name, bytes } = exchange.read(view, input.handle)
          if (contract.id === 'files.read') {
            if (input.encoding === 'base64') return bytes.toString('base64')
            if (bytes.length > 1000000 || !/[.](txt|md|json|csv)$/i.test(name))
              throw Error('Use document extraction or request base64.')
            return bytes.toString('utf8')
          }
          if (contract.id !== 'documents.extract') throw Error('Unsupported request.')
          input = {
            base64: bytes.toString('base64'),
            name,
            format: name.split('.').pop()!.toLowerCase(),
            page: input.page,
          }
        }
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
      throw Error('Unavailable in the browser.')
    },
  })
  const router = broker.gateway.router
  router.reader = new Reads(policy.storage)
  router.opened = (id) =>
    [...views.values()].some((v) => v.ctx.appId === id && v.ctx.target === 'installed')
  router.changed = changed
  const reviews = new Map<string, (answer: number) => void>()
  const review: ConstructorParameters<typeof WorkGateway>[1] = async (
    title,
    detail,
    choices,
    signal,
  ) => {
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
  }
  const gateway = new WorkGateway(router, review)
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
    check: async (appId, bundle) => {
      const owner = availableTab()
      if (!owner) throw Error('Open a paired browser tab to verify the app before saving.')
      if (!bundle.js || tests.size >= 4) throw Error('Unable to start a preview check. Try again.')
      const id = randomUUID(),
        abort = new AbortController(),
        { manifest } = bundle.source
      const ctx: Caller = {
        appId,
        target: 'check',
        hash: bundle.hash,
        manifest,
        signal: abort.signal,
        windowId: ++serial,
        focused: () => false,
        delta: () => {},
      }
      views.set(id, { owner, ctx, abort, last: Date.now() })
      await new Promise<void>((ok, fail) => {
        const timer = setTimeout(() => finish('Preview timed out. Keep the paired browser open.'), 10000)
        function finish(message: string) {
          clearTimeout(timer)
          tests.delete(id)
          dispose(id)
          emit({ kind: 'checkClosed', id }, owner)
          if (message) fail(Error('Preview check failed · ' + message))
          else ok()
        }
        tests.set(id, finish)
        emit(
          {
            kind: 'check',
            id,
            js: bundle.js,
            css: bundle.source.css,
            env: { name: manifest.name, theme: theme(), preview: true, version: 0 },
            test: { checks: manifest.checks, interactions: manifest.interactions },
          },
          owner,
        )
      })
      return [
        'React mounted',
        ...manifest.checks.map((q) => 'Found ' + q),
        ...(manifest.interactions || []).map((x) => (x.click || x.fill) + ' → ' + x.expect),
      ]
    },
    refresh: async (id) => {
      invalidate(id, 'preview')
    },
  })
  let cli: ReturnType<typeof localCopilot> | undefined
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
    exchange.close(id)
    v?.abort.abort()
    tests.get(id)?.('Browser disconnected.')
  }
  function disconnect(owner: string) {
    for (const [id, v] of views) if (v.owner === owner) dispose(id)
  }
  async function install(id: string, version?: string) {
    if (!policy.installation) throw Error('Installing or replacing apps is disabled in this library.')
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
    const previous = router.services.get(id)?.fingerprint
    db.release(id, hash, version, false)
    invalidate(id)
    router.sync()
    if (previous && router.services.get(id)?.fingerprint !== previous) await gateway.forget(id, false)
    broker.reconcile(id)
    broker.reconcileSharing(id)
    changed()
  }
  async function add(input: unknown, release = false) {
    const source = sourceSchema.parse(input)
    if (source.manifest.sdkVersion !== 2) throw Error('Import an SDK 2 package.')
    const copy = release && existing(source)
    if (copy) return copy
    if (release && !policy.installation)
      throw Error('Installation disabled in this library. Choose Create in Studio.')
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
    if (target === 'preview') db.ensurePreview(appId)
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
  const legacy = migration(db, () => broker.inventory(), add, allowMigration)
  async function call(owner: string, key: string, v: any): Promise<unknown> {
    if (Object.hasOwn(commands, key)) return commands[key as keyof typeof commands](v as never)
    switch (key) {
      case 'checked': {
        if (views.get(v.id)?.owner === owner) tests.get(v.id)?.(z.string().max(800).parse(v.error))
        return
      }
      case 'legacyReview':
        return legacy.review()
      case 'legacyImport':
        return legacy.import(v)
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
      case 'browserAttention':
        return {
          issues: db.activity.current(broker.approvals()).map(({ id }) => ({ id })),
          enabled: db.settings().browserAlerts === true,
        }
      case 'snapshot':
        return {
          ...platformState({ db, studio, broker }),
          policy,
          key: studioKey,
          theme: theme(),
          localCopilot: cli?.status(),
          agents: [...agents.agents.values()].filter((a) => !cli || a.id === 'copilot'),
          credentials: [],
          servers: mcp.servers(),
          tools: mcp.tools,
          discovering: !!cli?.busy,
          login: { enabled: false, available: false },
          issues: db.activity.current(broker.approvals()),
          openIds: [...views.values()]
            .filter((x) => x.ctx.target === 'installed')
            .map((x) => x.ctx.appId),
          distribution: 'npm',
          version,
          build: 'Work',
        }
      case 'server':
        if (!managed.servers.length || v?.action === 'add')
          throw Error('Adding external connectors is unavailable in this library.')
        await managed.change(mcp, v, review)
        broker.refreshConnections()
        changed()
        return
      case 'service':
        if (!policy.serviceAccess) throw Error('Service unavailable in this library.')
        if (v?.type === 'map' && v.spec?.type === 'service') broker.services.map(v.spec)
        else if (v?.type === 'remove' && broker.services.state().mappings.some((m) => m.id === v.id))
          broker.services.remove(v.id)
        else throw Error('Only reviewed actions are available.')
        broker.hooks.accessChanged?.()
        changed()
        return
      case 'copilot': {
        if (!cli) throw Error('This library uses its own connection settings.')
        const action = z
          .union([
            z.enum(['connect', 'disconnect']),
            z.object({ plan: z.string().min(1).max(255) }).strict(),
          ])
          .parse(v)
        if (action === 'disconnect') cli.disconnect()
        else if (action === 'connect') await cli.check(action)
        else await cli.check('plan', action.plan)
        return
      }
      case 'refresh':
        if (cli) await cli.check('refresh')
        else await agents.discover()
        broker.refreshConnections()
        changed()
        return
      case 'remove': {
        const { id, erase = false } = z
          .object({ id: z.string().uuid(), erase: z.boolean().optional() })
          .strict()
          .parse(v)
        const p = db.require('project', id)
        if (p.active || broker.flows.running(id)) throw Error('Stop active work first.')
        for (const [key, view] of views)
          if (view.ctx.appId === id) {
            emit({ kind: 'closed', id: key }, view.owner)
            dispose(key)
          }
        broker.publications.reconcile(id, true)
        broker.flows.reconcile(id, true)
        broker.files.forget(id)
        broker.reconcile(id)
        for (const job of db.all('job', id)) await broker.manage(job.id, 'remove')
        await gateway.forget(id, erase)
        db.archive(id, erase)
        router.sync()
        changed()
        return
      }
      case 'recover': {
        const p = db.require('project', z.string().uuid().parse(v))
        if (!p.archived) throw Error('Select an archived app.')
        p.archived = false
        db.put('project', p)
        router.sync()
        changed()
        return
      }
      case 'settings': {
        const patch = z
          .object({
            theme: z.enum(['System', 'Light', 'Dark']),
            notifications: z.boolean(),
            browserAlerts: z.boolean(),
            developmentModels: z.partialRecord(
              z.enum(['copilot', 'codex', 'claude', 'agy']),
              z.string().max(120),
            ),
            preferred: z.enum(['copilot', 'codex', 'claude', 'agy']),
            recovery: z.enum(['stop', 'ask']),
          })
          .partial()
          .strict()
          .parse(v)
        if (patch.preferred && !policy.providers.includes(patch.preferred))
          throw Error('This agent is unavailable in this library.')
        if (patch.developmentModels) {
          const updated = { ...db.settings().developmentModels }
          for (const [row, id] of Object.entries(patch.developmentModels)) {
            const provider = z.enum(['copilot', 'codex', 'claude', 'agy']).parse(row)
            if (
              !policy.providers.includes(provider) ||
              (id && !agents.agents.get(provider)?.models.some((model) => model.id === id))
            )
              throw Error('Choose an available model.')
            if (id) updated[provider] = id
            else delete updated[provider]
          }
          patch.developmentModels = updated
        }
        db.saveSettings({ ...db.settings(), ...patch })
        if (patch.theme) emit({ kind: 'theme', theme: patch.theme })
        changed()
        return
      }
      case 'policy':
      case 'retention':
      case 'access':
      case 'key':
      case 'credential':
      case 'runtime':
        throw Error('This action is unavailable under the library policy.')
      case 'openView':
        if (v.reset === true && v.target === 'preview') {
          const id = z.string().uuid().parse(v.app)
          db.require('project', id)
          db.ensurePreview(id, true)
          invalidate(id, 'preview')
        }
        {
          const appId = z.string().uuid().parse(v.app)
          const target = z.enum(['installed', 'preview']).parse(v.target)
          const view = open(owner, appId, target)
          if (policy.background && target === 'installed' && v.opening === true)
            broker.flows.tick('open', Date.now(), appId)
          return view
        }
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
        if (
          p.archived ||
          (ctx.target !== 'check' &&
            ctx.hash !== (ctx.target === 'installed' ? p.installed?.hash : p.draftHash))
        )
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
        throw Error('This action is unavailable in the browser.')
    }
  }
  await gateway.start()
  await agents.discover(false)
  if (!config) cli = localCopilot(db, agents, studio, changed)
  broker.reconcileSharing()
  router.sync()
  if (policy.background) {
    broker.tick('startup')
    broker.tick()
  }
  const maintenance = setInterval(() => {
    router.maintenance()
    if (policy.background) broker.tick()
  }, 30000)
  return {
    call,
    disconnect,
    close: () => {
      cli?.close()
      clearInterval(maintenance)
      for (const id of views.keys()) dispose(id)
      for (const finish of reviews.values()) finish(0)
      gateway.close()
      router.reader?.close()
      broker.gateway.close()
      router.flush()
      db.close()
      return mcp.close()
    },
  }
}
