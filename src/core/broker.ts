import { randomUUID } from 'node:crypto'
import { publicEndpoint, readPublic } from './public-data'
import { z } from 'zod'
import type { Approval, Job, Share, Choice } from '../shared/types'
import type { Target } from '../shared/project'
import type { Registry, Scope } from './registry'
import type { Connectors } from './connectors'
import type { Gateway } from '../agents'
import { forReview, redact, serviceData } from '../agents/process'
import { billingLine } from '../shared/agent'
import {
  builtin,
  toolAction,
  usageServer,
  usageTool,
  activityTool,
  everyday,
  refreshAction,
} from '../shared/capabilities'
import { canUseTool, requireOption, requireTool } from './policy'
export type Caller = {
  appId: string
  target: Target
  hash: string
  windowId: number
  signal: AbortSignal
  activated?: () => boolean
  focused: () => boolean
  delta: (key: number, s: string) => void
}
type Hooks = {
  simulated?: (method: string) => void
  changed: () => void
  attention: (title: string, body: string) => void
  approvals: () => void
  storage: (appId: string, scope: Scope, key: string) => void
  shares: (target: string, revoke: boolean) => void
  accessChanged?: (appId?: string) => void
  native: (c: Caller, method: string, args: unknown[]) => Promise<unknown>
}
const keySchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[^\p{Cc}]+$/u)
const name = z.string().regex(/^[\w.-]{1,128}$/)
const argsSchema = z.record(z.string(), z.unknown())
const planSchema = z
  .object({
    name: keySchema,
    trigger: z.enum(['interval', 'resume', 'unlock', 'startup']),
    minutes: z.number().int().min(1).max(43200).optional(),
    server: name,
    tool: name,
    args: argsSchema,
    key: keySchema,
  })
  .strict()
type Pending = { caller?: Caller; record: Approval; finish?: (allow: boolean) => void }
export class Broker {
  private pending = new Map<string, Pending>()
  private recent = new WeakMap<AbortSignal, { action: string; at: number }>()
  private temporary = new Map<number, string>()
  private running = new Map<string, AbortController>()
  private ai = new Set<number>()
  private websiteReads = new Map<AbortController, { appId: string; action: string }>()
  private websiteTimes = new WeakMap<AbortSignal, number[]>()
  private nativeCopy = new WeakMap<
    AbortSignal,
    { clipboard: string; file?: { name: string; text: string } }
  >()
  private reviewing?: { id: string; signal: AbortSignal }
  get busy() {
    return !!(this.ai.size || this.running.size || this.websiteReads.size || this.pending.size)
  }
  get realPreview() {
    return this.reviewing?.id
  }
  reviewNative(c: Caller, enabled: boolean) {
    if (c.target !== 'preview' || c.signal.aborted) throw Error('Open the preview first.')
    this.reviewing = enabled ? { id: c.appId, signal: c.signal } : undefined
    if (enabled)
      c.signal.addEventListener(
        'abort',
        () => {
          if (this.reviewing?.signal === c.signal) {
            this.reviewing = undefined
            this.hooks.changed()
          }
        },
        { once: true },
      )
    this.hooks.changed()
  }
  private simulate(c: Caller, method: string, a: string, b: string) {
    const state = this.nativeCopy.get(c.signal) || { clipboard: '' }
    this.nativeCopy.set(c.signal, state)
    if (method === 'copy') state.clipboard = a
    if (method === 'save') state.file = { name: a, text: b }
    this.db.log('info', 'Simulated · ' + method, 'Preview only. No Windows action ran.', c.appId)
    this.hooks.simulated?.(method)
    this.hooks.changed()
    if (method === 'paste') return state.clipboard
    if (method === 'open') return state.file || null
    if (method === 'save') return true
  }
  constructor(
    public db: Registry,
    private mcp: Connectors,
    private gateway: Gateway,
    private hooks: Hooks,
  ) {
    // Narrow the old profile's app-wide scheduling permission to the
    // service actions its owner had already scheduled.
    for (const g of db.all('grant').filter((g) => g.action === 'schedule')) {
      db.atomic(() => {
        for (const j of db.all('job', g.appId)) {
          const action = refreshAction(j.server, j.tool)
          if (!this.allowed(g.appId, action)) this.grant(g.appId, action)
        }
        db.delete('grant', g.id)
      })
    }
    for (const job of db.all('job'))
      if (job.blocked)
        this.jobApproval(
          job,
          job.blocked === 'schedule' ? refreshAction(job.server, job.tool) : job.blocked,
          false,
        )
  }
  approvals() {
    return [...this.pending.values()].map((p) => p.record)
  }
  yolo() {
    return [...this.temporary.values()]
  }
  temporaryGrant(c: Caller, on: boolean) {
    requireOption(this.db.policy, 'yolo')
    if (c.target !== 'installed' || c.signal.aborted)
      throw Error('Only open installed windows can use YOLO.')
    if (on) {
      this.temporary.set(c.windowId, c.appId)
      c.signal.addEventListener(
        'abort',
        () => {
          this.temporary.delete(c.windowId)
          this.hooks.changed()
        },
        { once: true },
      )
    } else this.temporary.delete(c.windowId)
    this.hooks.changed()
  }
  allowed(id: string, action: string) {
    const grant = this.db.get('grant', id + ':' + action)
    return !!grant && (!grant.automatic || everyday(this.db.require('project', id), this.db.policy))
  }
  private grant(appId: string, action: string, automatic = false, service?: string) {
    this.db.put('grant', {
      id: appId + ':' + action,
      appId,
      action,
      at: Date.now(),
      automatic,
      service: service ? redact(service) : undefined,
    })
    if (action.startsWith('tool/')) this.hooks.accessChanged?.(appId)
  }
  private bind(id: string, action: string) {
    const key = id + ':' + action
    const saved = this.db.get('grant', key)
    return (binding: string) => {
      // A dashboard can combine these readings only for the same account.
      if (
        action === toolAction(usageServer, activityTool) ||
        action === toolAction(usageServer, usageTool)
      ) {
        const sibling = action === toolAction(usageServer, activityTool) ? usageTool : activityTool
        const other = this.db.get('grant', id + ':' + toolAction(usageServer, sibling))
        if (other?.binding && other.binding !== binding)
          throw Error('This app’s Codex connection has changed. Check its permissions and reconnect.')
      }
      if (!saved) return
      const current = this.db.get('grant', key)
      if (!current || current.at !== saved.at || !this.allowed(id, action))
        throw Error('Permission changed. Try again.')
      if (current.binding && current.binding !== binding)
        throw Error('This account or connection changed. Revoke its permission and connect again.')
      if (!current.binding) this.db.put('grant', { ...current, binding })
    }
  }
  private direct(c: Caller, action: string) {
    const project = this.db.require('project', c.appId)
    if (
      c.target !== 'installed' ||
      !everyday(project, this.db.policy) ||
      project.askFor?.includes(action)
    )
      return false
    const [kind, server, tool] = action.split('/')
    // An ordinary click on Connect authorizes current limits only. Neither
    // account-wide history nor a schedule for it can inherit that choice.
    if (server === usageServer && tool === activityTool) return false
    const recent = this.recent.get(c.signal)
    if (kind === 'refresh')
      return (
        !!builtin(server, tool) &&
        !!recent &&
        recent.action === toolAction(server, tool) &&
        Date.now() - recent.at < 8000 &&
        this.allowed(c.appId, recent.action) &&
        c.focused()
      )
    if (!c.focused()) return false
    if (action === 'notify' || action === 'tool/lab-device/vitals') return true
    if (!c.activated?.()) return false
    return ['open', 'save', 'copy'].includes(action) || (kind === 'tool' && !!builtin(server, tool))
  }
  reconcile(id?: string) {
    const policy = this.db.policy
    if (!policy.yolo) this.temporary.clear()
    if (!policy.publicData) for (const ctrl of this.websiteReads.keys()) ctrl.abort()
    // Never let an earlier confirmation authorize an action after a policy change.
    for (const [key, item] of this.pending) {
      if (id && id !== item.record.appId) continue
      this.pending.delete(key)
      item.finish?.(false)
    }
    for (const g of this.db.all('grant', id)) {
      if (g.automatic && !everyday(this.db.require('project', g.appId), policy)) {
        this.db.delete('grant', g.id)
        this.pauseRelated(g.appId, g.action)
      }
    }
    for (const j of this.db.all('job', id)) {
      if (!policy.background || !canUseTool(policy, j.server, j.tool)) {
        this.running.get(j.id)?.abort()
        j.enabled = false
        j.error = 'Paused by profile settings'
        delete j.blocked
        this.db.put('job', j)
      } else if (j.blocked) this.jobApproval(j, j.blocked, false)
    }
    this.hooks.accessChanged?.(id)
    this.hooks.changed()
  }
  revoke(id: string) {
    const g = this.db.require('grant', id)
    this.db.delete('grant', id)
    const p = this.db.require('project', g.appId)
    if (!p.askFor?.includes(g.action)) {
      p.askFor = [...(p.askFor || []), g.action]
      this.db.put('project', p)
    }
    for (const [ctrl, r] of this.websiteReads)
      if (r.appId === g.appId && r.action === g.action) ctrl.abort()
    this.pauseRelated(g.appId, g.action)
    if (g.action.startsWith('tool/')) this.hooks.accessChanged?.(g.appId)
    this.hooks.changed()
  }
  private pauseRelated(appId: string, action: string) {
    for (const j of this.db.all('job', appId)) {
      if (action !== toolAction(j.server, j.tool) && action !== refreshAction(j.server, j.tool)) continue
      this.running.get(j.id)?.abort()
      j.enabled = false
      j.error = 'Paused because the permission changed'
      delete j.blocked
      this.db.put('job', j)
      for (const [key, pending] of this.pending)
        if (pending.record.job === j.id) this.pending.delete(key)
    }
  }
  private async permit(
    c: Caller,
    action: string,
    detail: string,
    metered = false,
    summary?: string,
    service?: string,
    mayWrite = false,
  ) {
    c.signal.throwIfAborted()
    const { appId, windowId } = c,
      preview = c.target === 'preview'
    if (c.target !== 'installed' && !preview) throw Error('Action not available in this context.')
    const yolo =
      !preview &&
      !metered &&
      this.db.policy.yolo &&
      !action.startsWith('refresh/') &&
      action !== 'schedule'
    const saved = this.db.get('grant', appId + ':' + action)
    if (
      !preview &&
      this.allowed(appId, action) &&
      (!metered || c.focused()) &&
      (!saved?.automatic || this.direct(c, action) || action.startsWith('tool/'))
    )
      return
    if (yolo && this.temporary.get(windowId) === appId && c.focused()) return
    if (!preview && !metered && this.direct(c, action)) {
      this.grant(appId, action, true)
      this.hooks.changed()
      return
    }
    if (this.approvals().filter((a) => a.appId === appId).length >= 4)
      throw Error('Too many pending permission requests.')
    const id = randomUUID()
    const ok = await new Promise<boolean>((resolve) => {
      const cancel = () => {
        this.pending.delete(id)
        resolve(false)
        this.hooks.changed()
      }
      this.pending.set(id, {
        caller: c,
        record: {
          windowId,
          yolo,
          metered,
          summary,
          mayWrite,
          service,
          id,
          appId,
          action,
          detail: forReview(detail),
          preview,
          time: Date.now(),
          onceOnly: preview,
        },
        finish: (allow) => {
          c.signal.removeEventListener('abort', cancel)
          resolve(allow)
        },
      })
      c.signal.addEventListener('abort', cancel, { once: true })
      this.hooks.changed()
      this.hooks.approvals()
    })
    if (!ok || c.signal.aborted)
      throw Error(preview ? 'Preview only. No external action was performed.' : 'Permission denied.')
  }
  respond(id: string, choice: Choice) {
    const pending = this.pending.get(id)
    if (!pending) throw Error('This request has expired.')
    const a = pending.record
    if (
      !['deny', 'once', 'allow', 'allowMetered', 'yolo'].includes(choice) ||
      (a.onceOnly && choice !== 'once' && choice !== 'deny') ||
      (a.job && choice === 'once') ||
      (choice === 'allow' && a.metered) ||
      (choice === 'allowMetered' && !a.metered) ||
      (choice === 'yolo' && (!a.yolo || !pending.caller || a.job || a.preview || a.metered))
    )
      throw Error('This approval is not available.')
    if (choice === 'yolo') this.temporaryGrant(pending.caller!, true)
    this.pending.delete(id)
    if (choice === 'allow' || choice === 'allowMetered') this.grant(a.appId, a.action, false, a.service)
    pending.finish?.(choice !== 'deny')
    this.db.log(
      'info',
      choice === 'deny'
        ? 'Denied'
        : choice === 'once'
          ? 'Allowed once'
          : choice === 'yolo'
            ? 'YOLO enabled for this window'
            : 'Permission saved',
      a.action,
      a.appId,
    )
    if (a.job) {
      const j = this.db.get('job', a.job)
      if (j) {
        delete j.blocked
        j.enabled = choice === 'allow'
        this.db.put('job', j)
        if (j.enabled) void this.run(j.id)
      }
    }
    this.hooks.changed()
  }
  share(s: Omit<Share, 'id'>) {
    requireOption(this.db.policy, 'sharing')
    if (
      s.owner === s.target ||
      ![s.owner, s.target].every((id) => {
        const p = this.db.require('project', id)
        return p.installed && !p.archived
      }) ||
      !this.db.keys(s.owner, 'installed').includes(s.key)
    )
      throw Error('Choose a saved key and a different installed app.')
    const existing = this.db
      .all('share')
      .find((x) => x.target === s.target && x.owner === s.owner && x.key === s.key)
    this.db.put('share', { ...s, id: existing?.id || randomUUID() })
    this.hooks.shares(s.target, false)
    this.hooks.changed()
  }
  unshare(id: string) {
    const s = this.db.require('share', id)
    this.db.delete('share', id)
    this.hooks.shares(s.target, true)
    this.hooks.changed()
  }
  private store(app: string, scope: Scope, key: string, value: unknown) {
    this.db.write(app, scope, key, value)
    this.hooks.storage(app, scope, key)
    if (scope === 'installed')
      for (const s of this.db.all('share'))
        if (s.owner === app && s.key === key) this.hooks.shares(s.target, false)
  }
  async call(c: Caller, method: string, args: unknown[]) {
    c.signal.throwIfAborted()
    const id = c.appId,
      scope = c.target
    const [a, b, d] = args
    if (scope === 'check') {
      if (method === 'get') return null
      if (['keys', 'shares', 'tools', 'jobs'].includes(method)) return []
      if (['log', 'set', 'remove'].includes(method)) return
      throw Error('External action blocked during validation.')
    }
    if (scope !== 'installed' && scope !== 'preview') throw Error('Unsupported request.')
    const p = this.db.require('project', id)
    if (p.archived || c.hash !== (scope === 'installed' ? p.installed?.hash : p.draftHash))
      throw Error('This view is out of date. Reopen it.')
    const policy = this.db.policy
    switch (method) {
      case 'keys':
        return this.db.keys(id, scope)
      case 'get':
        return this.db.read(id, scope, keySchema.parse(a))
      case 'set':
      case 'remove':
        return this.store(id, scope, keySchema.parse(a), method === 'set' ? b : undefined)
      case 'web': {
        requireOption(policy, 'publicData')
        const url = publicEndpoint(a)
        const action = 'web/' + url.hostname
        await this.permit(c, action, url.href)
        c.signal.throwIfAborted()
        requireOption(policy, 'publicData')
        const now = Date.now(),
          times = (this.websiteTimes.get(c.signal) || []).filter((t) => t > now - 60000)
        if (
          times.length >= 30 ||
          [...this.websiteReads.values()].filter((r) => r.appId === id).length >= 4
        )
          throw Error('Wait a moment before requesting more data.')
        this.websiteTimes.set(c.signal, [...times, now])
        const controller = new AbortController()
        this.websiteReads.set(controller, { appId: id, action })
        try {
          const text = await readPublic(
            url,
            AbortSignal.any([controller.signal, c.signal, AbortSignal.timeout(15000)]),
          )
          requireOption(policy, 'publicData')
          this.db.log('done', 'Read public data', url.hostname, id)
          this.hooks.changed()
          return text
        } finally {
          this.websiteReads.delete(controller)
        }
      }
      case 'tools':
        return this.mcp.tools
          .filter((t) => canUseTool(policy, t.server, t.tool))
          .map((t) => ({
            ...t,
            granted: scope === 'installed' && this.allowed(id, toolAction(t.server, t.tool)),
          }))
      case 'tool': {
        const s = name.parse(a),
          t = s === usageServer && b === 'codex_get_rate_limits' ? usageTool : name.parse(b),
          params = argsSchema.parse(d)
        requireTool(policy, s, t)
        const tool = this.mcp.tools.find((x) => x.server === s && x.tool === t)
        if (!tool) throw Error('This action is unavailable. Refresh Connections in the Lab.')
        const action = toolAction(s, t)
        serviceData(params)
        if (builtin(s, t) && Object.keys(params).length) throw Error('This action takes no arguments.')
        const initiated = c.focused() && c.activated?.()
        await this.permit(
          c,
          action,
          tool.description + (Object.keys(params).length ? '\n' + JSON.stringify(params, null, 2) : ''),
          false,
          tool.label,
          tool.service,
          !tool.readOnly,
        )
        requireTool(policy, s, t)
        let value: unknown
        try {
          value = await this.mcp.invoke(
            s,
            t,
            params,
            c.signal,
            scope === 'installed' ? this.bind(id, action) : undefined,
          )
        } catch (error) {
          // A failed first sign-in cannot create a reusable account permission.
          if (s === usageServer && scope === 'installed') {
            const grant = this.db.get('grant', id + ':' + action)
            if (grant && !grant.binding) {
              this.db.delete('grant', grant.id)
              this.hooks.accessChanged?.(id)
              this.hooks.changed()
            }
          }
          throw error
        }
        c.signal.throwIfAborted()
        requireTool(policy, s, t)
        if (initiated && builtin(s, t)) this.recent.set(c.signal, { action, at: Date.now() })
        this.db.log('done', tool.label || t, tool.service || s, id)
        this.hooks.changed()
        return value
      }
      case 'ai': {
        const selected = p.runtime || this.db.settings().runtime
        if (!selected) throw Error('Runtime AI is disabled.')
        const route = this.gateway.route(selected)
        this.gateway.validate(route, true)
        const summary = billingLine(this.gateway.billing(route))
        const prompt = z.string().trim().min(1).max(30000).parse(a),
          key = z.number().int().parse(b)
        serviceData(prompt)
        if (this.ai.has(c.windowId)) throw Error('An AI request is already running.')
        this.ai.add(c.windowId)
        try {
          await this.permit(
            c,
            'ai/' +
              route.provider +
              '/' +
              (route.keyId || route.identity || 'unknown') +
              '/' +
              route.model,
            prompt,
            !!route.keyId,
            'Send text to ' + this.gateway.billing(route).agent,
            summary,
          )
          const liveRoute = this.db.require('project', id).runtime || this.db.settings().runtime
          if (!liveRoute || JSON.stringify(this.gateway.route(liveRoute)) !== JSON.stringify(route))
            throw Error('Runtime settings changed. Review the connection first.')
          const history = this.db.log('running', 'Runtime AI · ' + route.provider, summary, id)
          this.hooks.changed()
          try {
            const result = await this.gateway.turn({
              ...route,
              runtime: true,
              signal: c.signal,
              prompt,
              images: [],
              system:
                'You are the text assistant in a local app. Use only this input. No tools, files, shell, delegation, web or external resources. Return only your answer, not reasoning.',
              emit: (e) => {
                if (e.kind === 'delta' && !c.signal.aborted) c.delta(key, e.text)
              },
            })
            history.kind = 'done'
            return result
          } catch (e) {
            history.kind = 'error'
            history.detail = redact(e)
            throw e
          } finally {
            this.db.put('activity', history)
            this.hooks.changed()
          }
        } finally {
          this.ai.delete(c.windowId)
        }
      }
      case 'jobs':
        return scope === 'installed' ? this.db.all('job', id) : []
      case 'schedule': {
        requireOption(policy, 'background')
        if (scope === 'preview') throw Error('Preview only. Schedule a real job from the installed app.')
        const plan = planSchema.parse(a)
        serviceData(plan.args)
        requireTool(policy, plan.server, plan.tool)
        if (!this.mcp.tools.some((x) => x.server === plan.server && x.tool === plan.tool))
          throw Error('Unknown scheduled tool.')
        const old = this.db.all('job', id).find((x) => x.name === plan.name)
        if (old?.busy || old?.blocked) throw Error('Resolve the existing job in Activity first.')
        if (!old && this.db.count('job', id) >= 16) throw Error('Job limit reached.')
        const built = builtin(plan.server, plan.tool)
        if (built && Object.keys(plan.args).length) throw Error('This action takes no arguments.')
        if (
          plan.trigger === 'interval' &&
          (!plan.minutes || plan.minutes < (plan.server === usageServer ? 5 : 1))
        )
          throw Error('Choose a supported refresh interval.')
        const action = refreshAction(plan.server, plan.tool)
        const auto = !!built && plan.trigger === 'interval' && this.direct(c, action)
        if (auto) this.recent.delete(c.signal)
        if (auto && !this.allowed(id, action)) this.grant(id, action, true)
        else if (!this.allowed(id, action)) {
          const tool = this.mcp.tools.find((x) => x.server === plan.server && x.tool === plan.tool)!
          await this.permit(
            c,
            action,
            plan.name +
              ' · ' +
              (plan.trigger === 'interval'
                ? 'Every ' + plan.minutes + ' minutes'
                : 'On ' + plan.trigger) +
              '\nSave the latest result in this app, even with its window closed.' +
              (Object.keys(plan.args).length ? '\n' + JSON.stringify(plan.args, null, 2) : ''),
            false,
            tool.label,
            tool.service,
            !tool.readOnly,
          )
        }
        requireOption(policy, 'background')
        requireTool(policy, plan.server, plan.tool)
        const job: Job = {
          ...plan,
          scheduleOnce: !this.allowed(id, action),
          id: old?.id || randomUUID(),
          appId: id,
          enabled: true,
          next: Date.now() + (plan.minutes || 1) * 60000,
        }
        this.db.put('job', job)
        this.hooks.changed()
        return job.id
      }
      case 'unschedule': {
        const job = this.db.require('job', name.parse(a))
        if (job.appId !== id || scope !== 'installed') throw Error('Not your job.')
        return this.manage(job.id, 'remove')
      }
      case 'shares':
        return scope === 'installed' && policy.sharing
          ? this.db
              .all('share')
              .filter((s) => s.target === id)
              .map((s) => ({
                id: s.id,
                key: s.key,
                write: s.write,
                app: this.db.require('project', s.owner).installed?.manifest.name,
              }))
          : []
      case 'sharedGet':
      case 'sharedSet': {
        requireOption(policy, 'sharing')
        const share = this.db.require('share', name.parse(a))
        if (scope !== 'installed' || share.target !== id) throw Error('Access denied.')
        if (method === 'sharedGet') return this.db.read(share.owner, 'installed', share.key)
        if (!share.write) throw Error('Read-only access.')
        return this.store(share.owner, 'installed', share.key, b)
      }
      case 'log':
        this.db.log('info', 'App log', redact(z.string().parse(a)), id)
        this.hooks.changed()
        return
      case 'open':
      case 'save':
      case 'copy':
      case 'paste':
      case 'notify': {
        if (method === 'open' || method === 'save') requireOption(policy, 'nativeFiles')
        if (method === 'copy' || method === 'paste') requireOption(policy, 'clipboard')
        if (method === 'notify') {
          z.string().max(80).parse(a)
          z.string().max(400).parse(b)
        }
        if (method === 'save') {
          z.string().max(100).parse(a)
          z.string().max(1000000).parse(b)
        }
        if (method === 'copy') z.string().max(1000000).parse(a)
        if (scope === 'preview') {
          if (this.reviewing?.signal !== c.signal)
            return this.simulate(c, method, String(a || ''), String(b || ''))
          this.reviewing = undefined
          this.hooks.changed()
        }
        await this.permit(
          c,
          method,
          {
            open: 'Choose a text file to read',
            save: 'Choose a location for a text file',
            copy: 'Write to the clipboard',
            paste: 'Read the current clipboard text',
            notify: 'Show a Windows notification',
          }[method] +
            '\n' +
            String(a || '').slice(0, 160),
        )
        if (method === 'open' || method === 'save') requireOption(policy, 'nativeFiles')
        if (method === 'copy' || method === 'paste') requireOption(policy, 'clipboard')
        return this.hooks.native(c, method, args)
      }
      default:
        throw Error('Unknown capability.')
    }
  }
  private jobApproval(job: Job, action: string, notify = true) {
    if (!this.db.policy.background || this.approvals().some((a) => a.job === job.id)) return
    job.enabled = false
    job.blocked = action
    const tool = this.mcp.tools.find((t) => t.server === job.server && t.tool === job.tool)
    const service = tool?.service || this.db.get('server', job.server)?.name
    this.db.put('job', job)
    const id = randomUUID()
    this.pending.set(id, {
      record: {
        id,
        appId: job.appId,
        job: job.id,
        action,
        summary: tool?.label,
        service,
        mayWrite: !tool?.readOnly,
        detail: forReview(
          job.name +
            ' · ' +
            (job.trigger === 'interval' ? 'Every ' + job.minutes + ' minutes' : 'On ' + job.trigger) +
            (Object.keys(job.args).length ? '\n' + JSON.stringify(job.args, null, 2) : ''),
        ),
        preview: false,
        time: Date.now(),
        onceOnly: false,
      },
    })
    if (notify)
      this.hooks.attention(
        'Job paused · ' + job.name,
        'Review ' + (tool?.label || 'permissions') + ' in Activity.',
      )
    this.hooks.changed()
  }
  async run(id: string) {
    const j = this.db.require('job', id)
    if (this.running.has(id) || j.blocked || !this.db.policy.background) return
    const p = this.db.require('project', j.appId)
    if (!p.installed || p.archived) return
    requireTool(this.db.policy, j.server, j.tool)
    const schedule = refreshAction(j.server, j.tool)
    for (const action of [...(j.scheduleOnce ? [] : [schedule]), toolAction(j.server, j.tool)])
      if (!this.allowed(j.appId, action)) {
        this.jobApproval(j, action)
        return
      }
    const abort = new AbortController()
    this.running.set(id, abort)
    j.busy = true
    j.last = Date.now()
    j.next = j.last + (j.minutes || 1) * 60000
    delete j.error
    this.db.put('job', j)
    this.hooks.changed()
    try {
      const value = await this.mcp.invoke(
        j.server,
        j.tool,
        j.args,
        abort.signal,
        this.bind(j.appId, toolAction(j.server, j.tool)),
      )
      abort.signal.throwIfAborted()
      requireOption(this.db.policy, 'background')
      requireTool(this.db.policy, j.server, j.tool)
      this.store(j.appId, 'installed', j.key, value)
      this.db.log('done', j.name, 'Saved ' + j.key, j.appId, { job: j.id })
    } catch (e) {
      const detail = abort.signal.aborted ? 'Cancelled' : redact(e)
      j.error = detail
      j.enabled = false
      this.db.log(abort.signal.aborted ? 'info' : 'error', j.name, detail, j.appId, { job: j.id })
      if (!abort.signal.aborted) this.hooks.attention('Job failed · ' + j.name, detail)
    } finally {
      this.running.delete(id)
      j.busy = false
      if (!this.db.policy.background || !canUseTool(this.db.policy, j.server, j.tool)) {
        j.enabled = false
        j.error = 'Paused by profile settings'
      }
      if (this.db.get('job', id)) this.db.put('job', j)
      this.hooks.changed()
    }
  }
  tick(trigger: Job['trigger'] = 'interval') {
    if (!this.db.policy.background) return
    for (const j of this.db.all('job'))
      if (
        j.enabled &&
        !j.busy &&
        j.trigger === trigger &&
        (trigger !== 'interval' || j.next <= Date.now())
      )
        void this.run(j.id).catch((e) => {
          j.enabled = false
          j.error = redact(e)
          this.db.put('job', j)
          this.hooks.changed()
        })
  }
  manage(id: string, action: 'cancel' | 'toggle' | 'run' | 'remove') {
    const job = this.db.require('job', id)
    if (action === 'run') {
      requireOption(this.db.policy, 'background')
      return this.run(id)
    }
    if (action === 'cancel') this.running.get(id)?.abort()
    if (action === 'toggle' && !job.busy && !job.blocked) {
      if (!job.enabled) requireOption(this.db.policy, 'background')
      job.enabled = !job.enabled
      job.next = Date.now() + (job.minutes || 1) * 60000
      this.db.put('job', job)
    }
    if (action === 'remove') {
      this.running.get(id)?.abort()
      this.db.delete('job', id)
      for (const a of this.approvals()) if (a.job === id) this.pending.delete(a.id)
    }
    this.hooks.changed()
  }
}
