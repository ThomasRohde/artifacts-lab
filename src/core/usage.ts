import { initMetrics, opaque, recordTurn, meterKey, mediaKey, observedDays } from './meter'
import { mediaModels } from './media'
import { stop } from '../contracts/errors'
import { names, type Provider } from '../shared/agent'
import type { Adapter, Environment, Request } from './adapter'
import { pretty } from '../shared/capabilities'
import { redact } from '../agents/process'
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const validDate = (v: unknown) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : undefined
export function copilotWindows(snapshots: Record<string, any>) {
  return Object.entries(snapshots).flatMap(([name, d]) => {
    if (!d || !/^[\w. -]{1,60}$/.test(name)) return []
    const pct =
      finite(d.remainingPercentage) && d.remainingPercentage <= 100
        ? 100 - d.remainingPercentage
        : undefined
    const used = !d.tokenBasedBilling && finite(d.usedRequests) ? d.usedRequests : undefined
    const allowance =
      !d.tokenBasedBilling && finite(d.entitlementRequests) ? d.entitlementRequests : undefined
    if (!d.isUnlimitedEntitlement && pct == null && used == null) return []
    return [
      {
        name: pretty(name),
        unit: d.tokenBasedBilling ? 'percent' : 'requests',
        used,
        allowance,
        remaining: used != null && allowance != null ? Math.max(0, allowance - used) : undefined,
        percent: d.isUnlimitedEntitlement ? undefined : pct,
        resetsAt: validDate(d.resetDate),
        unlimited: !!d.isUnlimitedEntitlement,
      },
    ]
  })
}
export function antigravityWindows(response: string) {
  return response.split(/\r?\n/).flatMap((line) => {
    const [group, period, value, reset] = line.split('\t').map((s) => s.trim())
    if (
      !/^[a-zA-Z0-9._+& ()-]{1,64}$/.test(group) ||
      !/^([\w -]{1,32}) Limit Remaining$/i.test(period) ||
      !/^\d{1,3}(\.\d+)?%$/.test(value)
    )
      return []
    const remaining = Number(value.slice(0, -1))
    if (remaining > 100) return []
    return [
      {
        name: group + ' · ' + period.replace(/ Limit Remaining$/i, ''),
        unit: 'percent',
        percent: 100 - remaining,
        minutes: /weekly/i.test(period) ? 10080 : /five hour/i.test(period) ? 300 : undefined,
        resetsAt: validDate(reset),
      },
    ]
  })
}
const apiSourcePrefix = 'observed-api-'
export const usesApiMeter = (source:string) => source.startsWith(apiSourcePrefix)
export function usageAdapter(env: Environment): Adapter {
  const { db, gateway } = env,
    policy = db.policy
  initMetrics(db)
  gateway.observe = (s, u) => recordTurn(db, s, u)
  const busy = new Set<string>(),
    last = new Map<string, number>()
  function sources(appId: string) {
    const out: {
      id: string
      name: string
      account: string
      billing: string
      origin: string
      supports: string[]
      provider?: Provider
      identity?: string
      meter: string
      stable: boolean
    }[] = []
    for (const a of gateway.agents.values()) {
      const provider = a.id
      if (!policy.providers.includes(provider) || !a.version || (!a.available && !a.identity)) continue
      const stable = !!a.identity && !a.identity.includes('identity unknown')
      const settings = { provider, identity: a.identity },
        bill = gateway.billing(settings)
      const meter = meterKey(settings)
      const account = stable
        ? provider === 'copilot'
          ? 'GitHub · ' + opaque(a.identity).slice(-8)
          : redact(a.identity)
        : 'Account unconfirmed'
      const add = (
        supports: string[],
        local = false,
        key = meter,
        billing = bill.cost,
        ident = account,
      ) => {
        const origin = local ? 'local' : 'provider',
          name = names[provider] + (local ? ' · Lab activity' : '')
        const id = opaque(policy.profile, appId, origin, key)
        out.push({
          id,
          name,
          account: ident,
          billing,
          origin,
          supports,
          provider,
          identity: a.identity,
          meter: key,
          stable,
        })
      }
      if (policy.profile === 'Personal' && (provider !== 'codex' || policy.codexUsage))
        add(provider === 'codex' ? ['current', 'history'] : ['current'])
      if (db.db.prepare('SELECT 1 FROM ai_meter WHERE account=? LIMIT 1').get(meter))
        add(['history'], true)
    }
    // A purpose-bound API entry has its own identity, even if the native CLI
    // account is signed out or out of quota. Never fold it into a subscription.
    const addLocal = (meter: string, name: string, label: string) => {
      if (!db.db.prepare('SELECT 1 FROM ai_meter WHERE account=? LIMIT 1').get(meter)) return
      out.push({
        id: apiSourcePrefix + opaque(policy.profile, appId, 'local', meter),
        name,
        account: label + ' · ' + meter.slice(-8),
        billing: 'Metered API',
        origin: 'local',
        supports: ['history'],
        meter,
        stable: true,
      })
    }
    if (policy.profile === 'Personal') {
      const key = policy.providers.includes('copilot') && gateway.apiRecord()
      if (key)
        addLocal(
          meterKey({ provider: 'copilot', keyId: key.id }),
          'Copilot with OpenAI · Lab activity',
          key.label,
        )
      if (policy.externalAI)
        for (const cred of env.hooks.credentials?.list() || []) {
          if (cred.kind !== 'media') continue
          for (const model of new Set(Object.values(mediaModels))) {
            addLocal(mediaKey(cred.id, model), 'OpenAI · ' + model, cred.label)
          }
        }
    }
    return out
  }
  function find(r: Request) {
    const src = sources(r.caller.appId).find((s) => s.id === r.input.source)
    if (!src) stop('CHANGED')
    if (!src.supports.includes(r.contract.id.endsWith('history') ? 'history' : 'current'))
      stop('UNSUPPORTED', 'This source does not supply that reading.')
    return src
  }
  return {
    name: 'Allowances',
    ids: ['ai.usage.sources', 'ai.usage.read', 'ai.usage.history'],
    connections: (def, app) =>
      sources(app)
        .filter(
          (s) =>
            def.id.endsWith('sources') ||
            s.supports.includes(def.id.endsWith('history') ? 'history' : 'current'),
        )
        .map(({ id, name, account, billing }) => ({ id, name, account, billing, connected: true })),
    plan: (r) => {
      if (r.contract.id.endsWith('sources')) return {}
      const src = find(r)
      if (!src.stable && r.caller.target === 'background')
        stop('NO_ACCOUNT', 'Confirm a stable identity before scheduling a reading.')
      return {
        binding: src.id,
        resource: src.id,
        label: [src.name, src.account, src.billing].join(' · '),
        once: !src.stable,
        noYolo: !src.stable,
        detail:
          r.contract.description +
          (!src.stable ? '\nThe current account cannot be pinned. Allow once only.' : ''),
      }
    },
    async execute(r) {
      const { caller, input } = r
      if (r.contract.id.endsWith('sources'))
        return sources(caller.appId).map(({ id, name, account, billing, origin, supports, stable }) => ({
          background: stable,
          id,
          name,
          account,
          billing,
          origin,
          supports,
        }))
      const history = r.contract.id.endsWith('history'),
        src = find(r)
      const at = new Date().toISOString(),
        since = new Date(Date.now() - (parseInt(input.period || '30d') - 1) * 86400000)
          .toISOString()
          .slice(0, 10)
      const origin = src.origin
      if (origin === 'local') return { at, origin, days: observedDays(db, src.meter, since) }
      if (!src.provider) stop('UNSUPPORTED')
      const route = src.meter + ':' + r.contract.id
      if (busy.has(route) || Date.now() - (last.get(route) || 0) < 1800)
        stop('LIMIT', 'Wait two seconds before refreshing this reading.')
      busy.add(route)
      try {
        const now = await gateway.readAllowance(src.provider, src.identity, caller.signal, history)
        caller.signal.throwIfAborted()
        if (find(r).id !== src.id) stop('CHANGED')
        const result: any = now.value
        // The full account binding is verified on each read and never returned to an application.
        if (src.provider === 'codex') {
          const pin = 'binding:' + src.id
          const saved = db.db.prepare('SELECT value FROM settings WHERE id=?').get(pin)
          if (saved && saved.value !== now.binding) stop('CHANGED')
          if (!saved && (caller.target === 'installed' || caller.target === 'background'))
            db.db.prepare('INSERT INTO settings VALUES(?,?)').run(pin, now.binding)
          if (history) {
            const h = result.summary
            return {
              at,
              origin,
              days: result.dailyUsageBuckets
                .filter((d: any) => d.startDate >= since)
                .map((d: any) => ({ date: d.startDate, tokens: d.tokens })),
              lifetimeTokens: h.lifetimeTokens ?? undefined,
              peakDailyTokens: h.peakDailyTokens ?? undefined,
              longestTurnSeconds: h.longestRunningTurnSec ?? undefined,
              streak: h.currentStreakDays ?? undefined,
              bestStreak: h.longestStreakDays ?? undefined,
              resets: result.availableResets ?? undefined,
            }
          }
          return {
            at,
            origin,
            plan: result.planType,
            windows: result.windows.map((w: any) => ({
              name:
                w.name ||
                (w.windowDurationMins === 10080
                  ? 'Weekly'
                  : w.windowDurationMins === 300
                    ? 'Five hours'
                    : w.windowDurationMins + ' minutes'),
              minutes: w.windowDurationMins,
              percent: w.usedPercent,
              unit: 'percent',
              resetsAt: new Date(w.resetsAt * 1000).toISOString(),
            })),
          }
        }
        const windows =
          src.provider === 'copilot'
            ? copilotWindows(result)
            : src.provider === 'agy'
              ? antigravityWindows(result)
              : result.windows
        if (!windows?.length && !result.plan)
          stop('UNAVAILABLE', 'The provider did not return a usable reading.')
        return { at, origin, windows, plan: result.plan }
      } finally {
        busy.delete(route)
        last.set(route, Date.now())
      }
    },
  }
}
