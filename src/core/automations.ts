import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { Adapter, Caller, Request, Dependency, SourceBinding } from './adapter'
import type { Broker } from './broker'
import type { Execution, Flow, Recipe, RunStep, Trigger, Control } from '../shared/workflow'
import { describeTrigger, nextTime, localDay, polled, supportsTrigger } from '../shared/workflow'
import { automationContracts } from '../contracts/automation'
import { catalogue } from '../contracts/catalog'
import { stop, recovery, errorOf, CapabilityError } from '../contracts/errors'
import { safeJSON } from '../contracts/schema'
import { opaque } from './meter'
import { validateRecipe, stepInput, lookup, matches, safeRead, idPattern } from './recipe'
import { redact } from '../agents/process'
import type { Grant } from '../shared/types'
const limits = { profile: 100, app: 24, running: 8 }
const summary = (f: Flow, busy: boolean) => ({
  id: f.id,
  name: f.name,
  enabled: f.enabled,
  trigger: f.trigger,
  steps: f.steps.map((s) => s.capability),
  next: f.next,
  last: f.last,
  issue: f.issue,
  busy,
})
const definition = (f: Recipe): Recipe => ({
  name: f.name,
  trigger: f.trigger,
  steps: f.steps,
  timeout: f.timeout,
  budget: f.budget,
  meteredCalls: f.meteredCalls,
})
type Live = {
  sources: Dependency[]
  controller: AbortController
  run: Execution
  promise: Promise<void>
}
type State = { values: Record<string, unknown>; attempts: number; charged: number; bytes: number }
export class Automations {
  private active = new Map<string, Live>()
  private sequence = 0
  private stopped = false
  private recent = new Map<string, number[]>()
  get db() {
    return this.broker.db
  }
  get hooks() {
    return this.broker.hooks
  }
  constructor(private broker: Broker) {
    // Persist the dispatch fence separately from the prunable history.
    this.db.db.exec(
      'CREATE TABLE IF NOT EXISTS dispatch_receipts(app TEXT, flow TEXT, token TEXT, at INTEGER, run TEXT, PRIMARY KEY(flow,token));',
    )
    for (const r of this.db.all('execution'))
      if (!r.end) {
        r.end = Date.now()
        r.state = 'Interrupted'
        r.issue = r.dispatched
          ? 'A change or charge may have happened. Check before starting a new run.'
          : 'Interrupted. Review the steps before retrying.'
        for (const s of r.steps)
          if (!s.end) {
            s.end = r.end
            s.state = 'Interrupted'
          }
        this.db.put('execution', r)
        this.pause(r.flow, r.issue, r)
      }
  }
  get inProgress() {
    return this.active.size > 0
  }
  busy(id: string) {
    return this.active.has(id)
  }
  running(appId: string) {
    return [...this.active.values()].some((x) => x.run.appId === appId)
  }
  private current(appId: string) {
    const p = this.db.require('project', appId)
    if (!this.db.policy.background) stop('POLICY')
    if (!p.installed || p.archived || !p.installed.manifest.background)
      stop('DENIED', 'Open an installed app with background access.')
    return p.installed
  }
  private check(f: Flow) {
    const installed = this.current(f.appId)
    if (!supportsTrigger(this.db.policy.profile, f.trigger.type)) stop('POLICY')
    if (f.hash !== installed.hash) stop('CHANGED', 'Review this workflow after the app update.')
    if (f.grant && !this.broker.allowed(f.appId, f.grant)) stop('DENIED')
    for (const s of f.steps) {
      const d = catalogue.get(s.capability)
      if (
        !d?.background ||
        (d.policy && !this.db.policy[d.policy]) ||
        (d.personal && this.db.policy.profile !== 'Personal')
      )
        stop('POLICY')
    }
  }
  private find(id: string, appId?: string) {
    const f = this.db.get('flow', id)
    if (!f || (appId && f.appId !== appId)) stop('NOT_FOUND')
    return f
  }
  private key(appId: string, hash: string, recipe: Recipe) {
    return opaque(
      appId,
      hash,
      definition(recipe),
      recipe.steps.map((s) => catalogue.get(s.capability)?.version),
    )
  }
  private checkRecipe(appId: string, recipe: Recipe, host = false) {
    const installed = this.current(appId)
    validateRecipe(installed.manifest, recipe, host)
    if (!supportsTrigger(this.db.policy.profile, recipe.trigger.type))
      stop('POLICY', 'The browser cannot observe that trigger. Choose a schedule or an app event.')
    const f = this.key(appId, installed.hash, recipe)
    return { hash: installed.hash, key: f }
  }
  private review(r: Request) {
    const { caller: c, input: i, contract: d } = r
    if (d.id === 'automations.schedule') {
      const recipe = i as Recipe
      const { key } = this.checkRecipe(c.appId, recipe)
      return {
        noYolo: true,
        binding: key,
        label: recipe.name,
        detail: [
          describeTrigger(recipe.trigger) + ' · runs in this profile while Lab is in the tray.',
          ...recipe.steps.map(
            (s, n) =>
              n + 1 + '. ' + catalogue.get(s.capability)!.name + (s.confirm ? ' · ask each time' : ''),
          ),
          'Up to ' +
            (recipe.meteredCalls || 0) +
            ' paid requests per run. Each sensitive action needs separate background access. Pause or remove in Automations.',
        ].join('\n'),
      }
    }
    if (d.id === 'automations.run' || d.id === 'automations.retry') {
      const f = this.find(i.id || this.db.get('execution', i.run)?.flow, c.appId)
      return {
        noYolo: true,
        binding: f.key,
        label: f.name,
        detail:
          'Run once now, independently of the app window. ' +
          f.steps.map((s) => catalogue.get(s.capability)!.name).join(' → '),
      }
    }
    return {}
  }
  save(appId: string, recipe: Recipe, id?: string, host = true, grant?: string) {
    const { key, hash } = this.checkRecipe(appId, recipe, host)
    const existing = id ? this.find(id, appId) : this.db.all('flow', appId).find((f) => f.key === key)
    if (existing) {
      if (!id) return existing
      if (this.busy(existing.id)) stop('CONFLICT', 'Cancel the current run before editing.')
    }
    if (
      !existing &&
      (this.db.count('flow', appId) >= limits.app || this.db.all('flow').length >= limits.profile)
    )
      stop('LIMIT')
    const f: Flow = {
      ...recipe,
      id: existing?.id || randomUUID(),
      appId,
      at: Date.now(),
      key,
      hash,
      enabled: true,
      next: nextTime(recipe.trigger),
      host,
      grant,
    }
    if (polled(recipe.trigger)) f.next = Date.now()
    this.check(f)
    if (existing && existing.key !== key) this.clearGrants(existing)
    this.db.put('flow', f)
    this.db.activity.resolve(f.appId, ['flow'], f.id)
    this.hooks.changed()
    return f
  }
  private clearGrants(f: Flow) {
    for (const g of this.db.all('grant', f.appId))
      if (g.workflow === f.key) this.db.delete('grant', g.id)
  }
  private pause(id: string, issue?: string, run?: Execution) {
    const f = this.db.get('flow', id)
    if (!f) return
    f.enabled = false
    f.issue = issue
    this.db.put('flow', f)
    if (issue) {
      const prefix = issue.split(' · ')[0]
      const code =
        run?.state === 'Interrupted'
          ? 'INTERRUPTED'
          : Object.hasOwn(recovery, prefix)
            ? (prefix as keyof typeof recovery)
            : undefined
      this.db.log('error', 'Automation paused', code || '', f.appId, {
        facts: { source: 'flow', flow: id, run: run?.id, dispatched: run?.dispatched, code },
      })
    }
    this.active.get(id)?.controller.abort(new CapabilityError('CANCELLED'))
    this.hooks.changed()
  }
  invalidate(test: (scope: SourceBinding) => boolean) {
    for (const [id, live] of this.active)
      if (live.sources.some((d) => test(d.scope)))
        this.pause(id, 'A source changed. Review access before resuming.')
  }
  revoke(g: Grant) {
    for (const f of this.db.all('flow', g.appId))
      if (f.grant === g.action || f.key === g.workflow)
        this.pause(f.id, 'Permission revoked. Review before resuming.')
  }
  reconcile(appId?: string, remove = false) {
    for (const f of this.db.all('flow', appId)) {
      if (remove) {
        this.pause(f.id)
        this.clearGrants(f)
        this.db.delete('flow', f.id)
        this.db.activity.resolve(f.appId, ['flow'], f.id)
      } else if (f.enabled) {
        try {
          this.check(f)
        } catch (err) {
          this.pause(f.id, redact(err))
        }
      }
    }
    if (remove && appId) {
      this.db.db.prepare('DELETE FROM dispatch_receipts WHERE app=?').run(appId)
      for (const r of this.db.all('execution', appId)) this.db.delete('execution', r.id)
    }
  }
  control(id: string, action: Control, appId?: string, key?: string): string | void {
    if (action === 'retry') {
      const run = this.db.require('execution', id)
      const f = this.find(run.flow, appId)
      if (
        run.dispatched ||
        run.retried ||
        !run.end ||
        run.definition !== f.key ||
        !['Failed', 'Interrupted', 'Cancelled'].includes(run.state) ||
        run.trigger === 'event'
      )
        stop('DENIED', 'Review effects and start a fresh run manually.')
      const next = this.start(f.id, 'retry', 'retry:' + run.id)
      this.db.put('execution', { ...run, retried: next })
      return next
    }
    const f = this.find(id, appId)
    if (appId && f.host && !['run', 'cancel', 'pause'].includes(action))
      stop('DENIED', 'Edit this workflow in Lab.')
    if (action === 'run') return this.start(id, 'manual', key ? 'manual:' + key : randomUUID())
    if (action === 'cancel') this.active.get(id)?.controller.abort(new CapabilityError('CANCELLED'))
    else if (action === 'pause') this.pause(id)
    else if (action === 'remove') {
      if (this.busy(id)) stop('CONFLICT', 'Cancel this run first.')
      this.clearGrants(f)
      this.db.delete('flow', id)
      this.db.activity.resolve(f.appId, ['flow'], id)
    } else if (action === 'resume') {
      this.check(f)
      if (this.busy(id)) stop('CONFLICT')
      const next = nextTime(f.trigger)
      if (f.trigger.type === 'once' && !next) stop('INVALID', 'Choose a new time or run manually.')
      this.db.put('flow', { ...f, enabled: true, next, issue: undefined })
      this.db.activity.resolve(f.appId, ['flow'], id)
    } else stop('INVALID')
    this.hooks.changed()
  }
  start(id: string, reason: string, token: string, event: Record<string, unknown> = {}, due?: number) {
    if (this.stopped) stop('INTERRUPTED')
    const f = this.find(id)
    this.check(f)
    const request = opaque(token)
    const seen = this.db.db
      .prepare('SELECT run FROM dispatch_receipts WHERE flow=? AND token=?')
      .get(id, request)
    if (seen) return String(seen.run)
    if (this.active.has(id)) stop('CONFLICT', 'An execution is already in progress.')
    if (this.active.size >= limits.running) stop('LIMIT')
    if (!f.enabled && !['manual', 'retry'].includes(reason)) stop('DENIED')
    const at = Date.now(),
      recent = (this.recent.get(f.appId) || []).filter((n) => n > at - 60000)
    if (recent.length >= 20) stop('LIMIT', 'This app has reached its run limit.')
    this.recent.set(f.appId, [...recent, at])
    const run: Execution = {
      id: randomUUID(),
      appId: f.appId,
      at,
      key: request,
      definition: f.key,
      flow: id,
      trigger: reason,
      state: 'Running',
      steps: [],
    }
    this.db.atomic(() => {
      this.db.db
        .prepare('INSERT INTO dispatch_receipts VALUES(?,?,?,?,?)')
        .run(f.appId, f.id, request, at, run.id)
      if (due != null) {
        f.next = nextTime(f.trigger, Math.max(due, at))
        if (f.trigger.type === 'once') f.enabled = false
      }
      f.last = at
      this.db.put('flow', f)
      this.db.put('execution', run)
    })
    const controller = new AbortController(),
      sources: Dependency[] = []
    // Reserve before doing any asynchronous work. A second request can only see the same receipt.
    const promise = Promise.resolve()
      .then(() => this.execute(f, run, controller, event, sources))
      .catch((e) => {
        if (!this.stopped) this.pause(id, redact(e))
      })
      .finally(() => {
        this.active.delete(id)
        if (!this.stopped) this.hooks.changed()
      })
    this.active.set(id, { run, controller, promise, sources })
    this.hooks.changed()
    return run.id
  }
  async drain() {
    await Promise.all([...this.active.values()].map((l) => l.promise))
  }
  shutdown() {
    this.stopped = true
    for (const l of this.active.values()) l.controller.abort(new CapabilityError('INTERRUPTED'))
  }
  private record(r: Execution) {
    if (!this.stopped && this.db.get('flow', r.flow)) {
      this.db.put('execution', r)
      this.hooks.changed()
    }
  }
  private async execute(
    f: Flow,
    r: Execution,
    controller: AbortController,
    event: Record<string, unknown>,
    sources: Dependency[],
  ) {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout((f.timeout || 300) * 1000)])
    const date = new Date(r.at)
    const state: State = {
      values: {
        run: {
          date: localDay(date),
          tomorrow: localDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)),
          at: date.toISOString(),
          id: r.id,
          trigger: r.trigger,
        },
        event,
      },
      attempts: 0,
      charged: 0,
      bytes: 0,
    }
    const trigger = f.trigger
    let cursor: string | undefined
    try {
      for (const [index, s] of f.steps.entries()) {
        signal.throwIfAborted()
        this.check(f)
        const d = catalogue.get(s.capability)!
        const trace: RunStep = {
          id: s.id,
          capability: s.capability,
          at: Date.now(),
          state: 'Running',
          attempts: 0,
        }
        r.steps.push(trace)
        if (
          (s.when && !matches(state.values, s.when)) ||
          (s.unless && matches(state.values, s.unless))
        ) {
          trace.state = 'Skipped'
          trace.end = Date.now()
          continue
        }
        this.record(r)
        try {
          const input = stepInput(s, state.values)
          const caller: Caller = {
            appId: f.appId,
            hash: f.hash,
            windowId: 0,
            target: 'background',
            workflow: f.key,
            job: f.id,
            workflowTitle: f.name,
            signal,
            focused: () => false,
            delta: () => {},
            checkpoint: s.confirm,
            retain: (d) => sources.push(d),
            onReview: () => {
              trace.state = r.state = 'Waiting'
              this.record(r)
            },
            onDispatch: (paid) => {
              signal.throwIfAborted()
              this.check(f)
              for (const source of sources) source.current()
              if (paid && ++state.charged > (f.meteredCalls || 0))
                stop('BUDGET', 'This automation has reached its paid request limit.')
              trace.state = r.state = 'Running'
              if (paid || !safeRead(d)) r.dispatched = true
              this.record(r)
            },
          }
          for (;;) {
            if (++state.attempts > (f.budget || 32)) stop('BUDGET')
            trace.attempts++
            try {
              const result = await this.broker.invoke(
                caller,
                s.capability,
                input,
                ++this.sequence,
                (s.timeout || 120) * 1000,
              )
              signal.throwIfAborted()
              state.bytes += JSON.stringify(result).length
              if (state.bytes > 5000000) stop('BUDGET')
              state.values[s.id] = result
              trace.state = 'Done'
              trace.end = Date.now()
              if (!index && polled(trigger)) {
                const value = trigger.path ? lookup(result, trigger.path) : result
                if (value === undefined) stop('BAD_RESPONSE', 'The watched result field is missing.')
                if (trigger.type === 'threshold' && typeof value !== 'number')
                  stop('BAD_RESPONSE', 'The watched value must be numeric.')
                const fired =
                  trigger.type === 'threshold'
                    ? trigger.above != null
                      ? Number(value) > trigger.above
                      : Number(value) < trigger.below!
                    : undefined
                cursor = fired != null ? String(fired) : opaque(value)
                if (
                  !['manual', 'retry'].includes(r.trigger) &&
                  (!f.cursor || f.cursor === cursor || fired === false)
                ) {
                  r.state = 'Skipped'
                  r.issue = f.cursor
                    ? 'No qualifying change.'
                    : 'Initial value recorded. Waiting for changes.'
                }
              }
              break
            } catch (e) {
              const problem = errorOf(e, redact(e))
              if (
                trace.attempts > (s.retries || 0) ||
                !safeRead(d) ||
                !['TIMEOUT', 'OFFLINE', 'FAILED'].includes(problem.code) ||
                signal.aborted
              )
                throw problem
              await delay(250 * 2 ** (trace.attempts - 1), null, { signal })
            }
          }
        } catch (e) {
          const fault = errorOf(e, redact(e))
          trace.issue = fault.code + ' · ' + recovery[fault.code]
          trace.end = Date.now()
          trace.state = 'Failed'
          if (
            !s.optional ||
            signal.aborted ||
            !safeRead(d) ||
            ['POLICY', 'CHANGED', 'DENIED', 'BUDGET', 'CANCELLED'].includes(fault.code)
          )
            throw fault
          state.values[s.id] = null
        }
        if (r.state === 'Skipped') break
        this.record(r)
      }
      if (r.state !== 'Skipped') r.state = 'Completed'
    } catch (e) {
      const fault = errorOf(signal.aborted ? signal.reason : e, redact(e))
      r.state =
        fault.code === 'CANCELLED'
          ? 'Cancelled'
          : fault.code === 'INTERRUPTED'
            ? 'Interrupted'
            : 'Failed'
      r.issue =
        fault.code +
        ' · ' +
        recovery[fault.code] +
        (r.dispatched ? ' Check completed actions before running again.' : '')
    } finally {
      if (!this.stopped && this.db.get('flow', f.id)) {
        r.end = Date.now()
        this.record(r)
        const current = this.find(f.id)
        if (r.state === 'Completed' || r.state === 'Skipped') {
          if (cursor || (r.state === 'Completed' && current.issue)) {
            if (cursor) current.cursor = cursor
            if (r.state === 'Completed') delete current.issue
            this.db.put('flow', current)
          }
        } else if (r.state !== 'Cancelled') this.pause(f.id, r.issue, r)
        if (r.state === 'Completed' || r.state === 'Cancelled')
          this.db.log(r.state === 'Completed' ? 'done' : 'info', 'Automation run', '', f.appId, {
            facts: { source: 'flow', flow: f.id, run: r.id, stopped: r.state === 'Cancelled' },
          })
        this.db.db
          .prepare(
            "DELETE FROM records WHERE kind='execution' AND app=? AND id NOT IN (SELECT id FROM records WHERE kind='execution' AND app=? ORDER BY at DESC LIMIT 300)",
          )
          .run(f.appId, f.appId)
        this.db.db
          .prepare('DELETE FROM dispatch_receipts WHERE app=? AND at<?')
          .run(f.appId, Date.now() - 90 * 86400000)
        this.hooks.event?.(f.appId, 'installed', 'automation:' + f.id)
        this.hooks.changed()
      }
    }
  }

  tick(
    reason: Trigger['type'] = 'interval',
    now = Date.now(),
    appId?: string,
    name?: string,
    data: Record<string, unknown> = {},
    token = randomUUID() as string,
  ) {
    if (this.stopped) return
    for (const f of this.db.all('flow', appId)) {
      if (!f.enabled) continue
      const t = f.trigger
      const timed = reason === 'interval'
      if (
        timed
          ? f.next == null || f.next > now
          : t.type !== reason || (reason === 'event' && t.event !== name)
      )
        continue
      if (this.busy(f.id)) continue
      try {
        if (timed && t.missed === 'skip' && now - f.next! > 60000) {
          f.next = nextTime(t, now)
          if (!f.next) f.enabled = false
          this.db.put('flow', f)
          this.hooks.changed()
          continue
        }
        this.start(
          f.id,
          t.type,
          timed ? 'due:' + f.next : reason + ':' + token,
          data,
          timed ? now : undefined,
        )
      } catch (e) {
        if (e instanceof CapabilityError && e.code === 'LIMIT' && timed) continue
        this.pause(f.id, redact(e))
      }
    }
  }
  adapter(): Adapter {
    return {
      name: 'Automations',
      ids: automationContracts.map((x) => x.id),
      plan: (r) => this.review(r),
      execute: (r) => {
        const { input: i, caller: c, contract: d } = r,
          app = c.appId
        if (d.id === 'background.status')
          return {
            allowed: c.target === 'installed' && this.db.policy.background && !!r.manifest.background,
            tray: c.target === 'installed',
            startAtLogin: c.target === 'installed' && !!this.hooks.startAtLogin?.(),
            profile: this.db.policy.profile,
          }
        if (d.id === 'schedule.next') return nextTime(i.trigger, i.from) ?? null
        if (c.target !== 'installed') stop('DENIED', 'Configure this in an installed window.')
        switch (d.id) {
          case 'automations.schedule':
            return summary(
              this.save(
                app,
                i as Recipe,
                undefined,
                false,
                r.action && this.broker.allowed(app, r.action) ? r.action : undefined,
              ),
              false,
            )
          case 'automations.list':
            return this.db.all('flow', app).map((f) => summary(f, this.busy(f.id)))
          case 'automations.control':
            this.control(i.id, i.action, app)
            return null
          case 'automations.run':
            return this.control(i.id, 'run', app, i.key)
          case 'automations.retry':
            return this.control(i.run, 'retry', app)
          case 'automations.history':
            return this.db
              .all('execution', app)
              .filter((r) => !i.id || i.id === r.flow)
              .slice(0, i.limit || 20)
              .map(({ id, flow, at, trigger, state, end, issue, steps }) => ({
                id,
                flow,
                at,
                trigger,
                state,
                end,
                issue,
                steps,
              }))
          case 'events.emit':
            if (!idPattern.test(i.name)) stop('INVALID')
            safeJSON(i.data || {}, 16000)
            this.hooks.event?.(app, 'installed', 'app:' + i.name)
            this.tick('event', Date.now(), app, i.name, i.data, i.key)
            return null
        }
        stop('UNSUPPORTED')
      },
    }
  }
}
