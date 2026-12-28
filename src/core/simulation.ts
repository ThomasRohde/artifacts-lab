import type { Request } from './adapter'
import { stop, type Code } from '../contracts/errors'
import { scenarios } from '../contracts/basics'
import { catalogue } from '../contracts/catalog'
import { checkSchema, type Schema } from '../contracts/schema'
const failures: Record<string, Code> = {
  'Missing connection': 'UNAVAILABLE',
  'Sign-in expired': 'SIGN_IN',
  'Permission denied': 'DENIED',
  'Policy blocked': 'POLICY',
  Offline: 'OFFLINE',
  'Quota exhausted': 'QUOTA',
  'Invalid response': 'BAD_RESPONSE',
  'Failed external action': 'FAILED',
  'Interrupted workflow': 'INTERRUPTED',
}
export function exampleValue(s: Schema, budget = { left: 3000 }): any {
  if (--budget.left < 0 || (s.minItems || 0) > 1000 || (s.minLength || 0) > 30000)
    stop('LIMIT', 'This schema is too large to simulate.')
  if (s.enum) return s.enum[0]
  if (s.anyOf) return exampleValue(s.anyOf[0], budget)
  if (s.type === 'array')
    return Array.from({ length: s.minItems || 0 }, () => exampleValue(s.items || {}, budget))
  if (s.type === 'object')
    return Object.fromEntries((s.required || []).map((k) => [k, exampleValue(s.properties![k], budget)]))
  if (s.type === 'number' || s.type === 'integer') return s.minimum ?? 0
  if (s.type === 'boolean') return false
  if (s.type === 'string') return 'Example'.padEnd(s.minLength || 0, 'x').slice(0, s.maxLength ?? 10)
  return null
}
export function scenarioError(name: string) {
  if (!scenarios.includes(name)) stop('INVALID')
  return failures[name]
}
export function exampleResult(id: string, scenario: string, input?: Record<string, any>) {
  const c = catalogue.get(id)
  if (!c) stop('UNSUPPORTED')
  const code = scenarioError(scenario)
  if (code) stop(code)
  let v: any = structuredClone(c.fixture === undefined ? exampleValue(c.output) : c.fixture)
  if (id === 'ai.embeddings.create' && input?.texts)
    return { ...v, vectors: input.texts.map(() => v.vectors[0]) }
  if (input && id === 'ai.text.classify' && input.labels?.length) return input.labels[0]
  if (input?.schema && ['ai.structured.generate', 'ai.structured.extract'].includes(id)) {
    checkSchema(input.schema)
    if (JSON.stringify(input.schema) !== JSON.stringify(c.example.schema))
      return exampleValue(input.schema)
  }
  if (input?.from && id === 'calendar.events.read' && v?.length) {
    const t = new Date(String(input.from).slice(0, 10) + 'T09:30:00')
    if (!isNaN(t.getTime())) {
      v = [
        { ...v[0], start: t.toISOString(), end: new Date(t.getTime() + 1800000).toISOString() },
        {
          id: 'sample-review',
          title: 'Editorial check-in',
          start: new Date(t.getTime() + 6300000).toISOString(),
          end: new Date(t.getTime() + 8100000).toISOString(),
          location: 'Video call',
          description: 'Select a cover and confirm dates.',
        },
        {
          id: 'sample-lab',
          title: 'Prototype walkthrough',
          start: new Date(t.getTime() + 17100000).toISOString(),
          end: new Date(t.getTime() + 20700000).toISOString(),
          location: 'Studio 2',
        },
      ]
    }
  }
  if (id === 'mail.messages.search' && v?.length && scenario !== 'Partial data') {
    v = [
      { ...v[0], at: new Date(Date.now() - 46 * 60000).toISOString() },
      {
        id: 'follow-up',
        subject: 'Two directions for the cover',
        from: 'Jo Burke',
        preview: 'Can we choose a direction before the editorial check-in?',
        unread: true,
        at: new Date(Date.now() - 80 * 60000).toISOString(),
      },
    ]
  }
  if (id === 'tasks.list' && v?.length) {
    v[0].due = new Date().toISOString().slice(0, 10)
    if (scenario !== 'Partial data')
      v.push({ id: 'agenda', title: 'Confirm the workshop agenda', done: false })
  }
  if (id === 'ai.usage.history') {
    const size = scenario === 'Large dataset' ? 365 : scenario === 'Partial data' ? 7 : 90
    v.at = new Date().toISOString()
    v.days = Array.from({ length: size }, (_, i) => ({
      date: new Date(Date.now() - (size - i - 1) * 86400000).toISOString().slice(0, 10),
      tokens: Math.round(
        (1 + Math.sin(i * 0.49) * 0.6) *
          (10000 + i * 152 + ((i * 9199) % 25007)) *
          (i % 7 === 1 ? 0.26 : 1),
      ),
      requests: 2 + Math.floor((i * 19) % 51),
    }))
    if (scenario === 'Empty dataset') v.days = []
    else if (input?.period && /^\d+d$/.test(input.period)) v.days = v.days.slice(-parseInt(input.period))
  }
  if (id === 'ai.usage.read') {
    v.at = new Date().toISOString()
    v.windows.forEach(
      (w: any, i: number) =>
        (w.resetsAt = new Date(Date.now() + (i ? 4462 : 125) * 60000).toISOString()),
    )
    if (scenario === 'Partial data') v.windows.shift()
    if (scenario === 'Empty dataset') v.windows = []
  }
  if (Array.isArray(v)) {
    if (scenario === 'Empty dataset') return []
    if (scenario === 'Large dataset' && v.length && typeof v[0] === 'object')
      v = Array.from({ length: Math.min(c.output.maxItems || 100, 120) }, (_, i) => ({
        ...v[i % v.length],
        ...('id' in v[0] ? { id: 'sample-' + i } : {}),
      }))
    if (scenario === 'Partial data' && v.length > 1) v = v.slice(0, 1)
    if (input?.limit && Number.isInteger(input.limit)) v = v.slice(0, input.limit)
    if (scenario === 'Multiple accounts' && v[0]?.account)
      v.push({ ...v[0], id: 'sample-alternate', account: 'Second example account' })
  }
  return v
}
export async function simulate(
  r: Request,
  scenario: string,
  handler?: (r: Request, s: string) => unknown,
) {
  if (scenario === 'Slow response')
    await new Promise<void>((done, reject) => {
      const timer = setTimeout(done, 2100)
      r.caller.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          reject(r.caller.signal.reason)
        },
        { once: true },
      )
    })
  const issue = scenarioError(scenario)
  if (issue) stop(issue)
  if (r.contract.id === 'connections.connect') return r.host.connection(r, true)
  if (handler) return handler(r, scenario)
  return exampleResult(r.contract.id, scenario, r.input)
}
