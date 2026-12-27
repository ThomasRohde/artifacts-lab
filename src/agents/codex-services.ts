import { createHash } from 'node:crypto'
import { redact, serviceData } from './process'
import type { Tool } from '../shared/types'
import { pretty } from '../shared/capabilities'

const digest = (a: unknown) => createHash('sha256').update(JSON.stringify(a)).digest('hex')
export function accountBinding(auth: any) {
  const who = auth.userId || auth.account?.email
  if (typeof who !== 'string' || !who) return
  return digest([who, auth.account?.workspaceName ?? null])
}

type WindowReading = { usedPercent: number; resetsAt: number; windowDurationMins: number }
function reading(raw: any, now: number): WindowReading | null {
  if (
    !raw ||
    !Number.isFinite(raw.usedPercent) ||
    raw.usedPercent < 0 ||
    raw.usedPercent > 100 ||
    !Number.isSafeInteger(raw.resetsAt) ||
    raw.resetsAt <= now / 1000 ||
    raw.resetsAt > now / 1000 + 366 * 86400 ||
    !Number.isSafeInteger(raw.windowDurationMins) ||
    raw.windowDurationMins < 1 ||
    raw.windowDurationMins > 525600
  )
    return null
  return {
    usedPercent: raw.usedPercent,
    resetsAt: raw.resetsAt,
    windowDurationMins: raw.windowDurationMins,
  }
}

// Only the standard Codex bucket. No account IDs, purchase information, reset
// credits or provider-supplied links and text cross the app boundary.
export function usageSnapshot(response: any, plan: string, now = Date.now()) {
  const data = response?.rateLimitsByLimitId?.codex ?? response?.rateLimits
  if (!data || (data.limitId && data.limitId !== 'codex'))
    throw Error('Codex did not report standard usage limits.')
  const windows = [reading(data.primary, now), reading(data.secondary, now)]
    .filter((v): v is WindowReading => !!v)
    .sort((a, b) => a.windowDurationMins - b.windowDurationMins)
  if (!windows.length)
    throw Error('Codex has no current reset window. Try again after your next Codex session.')
  const raw = data.planType ?? plan
  const planType = typeof raw === 'string' && /^[a-z0-9_ -]{1,36}$/i.test(raw) ? raw : undefined
  // Older subscription dashboards use the first slot for session and second
  // for weekly. A weekly-only plan can report a single primary window.
  const weeklyOnly = windows.length === 1 && windows[0].windowDurationMins >= 7 * 1440
  const rateLimits = {
    limitId: 'codex',
    planType,
    primary: weeklyOnly ? null : windows[0],
    secondary: weeklyOnly ? windows[0] : (windows[1] ?? null),
  }
  return {
    at: new Date(now).toISOString(),
    planType,
    windows,
    rateLimits,
    rateLimitsByLimitId: { codex: rateLimits },
  }
}

export function usageBinding(owner: string, accountId: unknown) {
  return digest([owner, typeof accountId === 'string' ? accountId : null])
}

export type CodexTool = { public: Tool; server: string; owner: string; fingerprint: string }
// A read-only hint is for filtering. It never grants access. The broker still
// reviews the first use of each external tool independently of the Lab defaults.
export function codexCatalog(servers: any[], owner?: string): CodexTool[] {
  if (!owner) return []
  const list: CodexTool[] = []
  for (const s of servers) {
    if (
      !/^[a-zA-Z0-9_-]{1,80}$/.test(s.name) ||
      s.authStatus === 'notLoggedIn' ||
      s.toolsError ||
      (s.runtimeStatus && s.runtimeStatus !== 'connected') ||
      s.pluginId ||
      servers.filter((x) => x.name === s.name).length !== 1
    )
      continue
    for (const [key, value] of Object.entries(s.tools || {})) {
      const t = value as any
      if (
        t?.name !== key ||
        !/^[a-zA-Z0-9_.-]{1,120}$/.test(key) ||
        t.annotations?.readOnlyHint !== true ||
        t.annotations.destructiveHint === true ||
        !t.inputSchema ||
        t.inputSchema.type !== 'object'
      )
        continue
      try {
        if (serviceData(t.inputSchema).length > 26000) continue
        serviceData([s.name, key])
      } catch {
        continue
      }
      const item: Tool = {
        server: 'codex.' + s.name,
        tool: key,
        service: pretty(s.name),
        label: pretty(key),
        source: 'codex',
        readOnly: true,
        description: redact(t.description || '').slice(0, 600),
        inputSchema: t.inputSchema,
      }
      list.push({
        public: item,
        server: s.name,
        owner,
        fingerprint: digest([
          owner,
          s.name,
          s.httpUrl ?? s.httpOrigin ?? null,
          key,
          t.description ?? '',
          t.inputSchema,
          t.annotations,
        ]),
      })
    }
  }
  return list
}

// Treat the provider response as untrusted. Return counts and provider dates
// only. Dates are calendar keys, not local instants. Gaps are not zeroes.
const count = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null

export function activitySnapshot(raw: any, availableResets?: unknown, now = Date.now()) {
  const values = raw?.summary
  const summary = {
    lifetimeTokens: count(values?.lifetimeTokens),
    peakDailyTokens: count(values?.peakDailyTokens),
    longestRunningTurnSec: count(values?.longestRunningTurnSec),
    currentStreakDays: count(values?.currentStreakDays),
    longestStreakDays: count(values?.longestStreakDays),
  }
  const dated = new Map<string, number | null>()
  if (Array.isArray(raw?.dailyUsageBuckets)) {
    for (const row of raw.dailyUsageBuckets) {
      const key = row?.startDate
      const tokens = count(row?.tokens)
      if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key) || tokens === null) continue
      const t = Date.parse(key + 'T00:00:00Z')
      if (
        !Number.isFinite(t) ||
        t < 0 ||
        t > now + 86400000 ||
        new Date(t).toISOString().slice(0, 10) !== key
      )
        continue
      // Conflicting duplicate buckets cannot be interpreted safely.
      dated.set(key, dated.has(key) && dated.get(key) !== tokens ? null : tokens)
    }
  }
  const dailyUsageBuckets = [...dated.keys()]
    .sort()
    .flatMap((startDate) => {
      const tokens = dated.get(startDate)
      return tokens == null ? [] : [{ startDate, tokens }]
    })
    .slice(-366)
  if (!dailyUsageBuckets.length && Object.values(summary).every((n) => n === null))
    throw Error('This account has no token activity to report yet.')
  return {
    at: new Date(now).toISOString(),
    summary,
    dailyUsageBuckets,
    availableResets: count(availableResets),
  }
}
