import type { operators, triggerKinds } from '../contracts/automation'
export type Trigger = {
  type: (typeof triggerKinds)[number]
  at?: string
  weekdays?: boolean
  minutes?: number
  event?: string
  path?: string
  above?: number
  below?: number
  missed?: 'skip' | 'latest'
}
/** Browser Work has no Windows session monitor or persistent file handles. */
export function supportsTrigger(profile: 'Personal' | 'Work', type: Trigger['type']) {
  return profile === 'Personal' || !['login', 'resume', 'unlock', 'file', 'folder'].includes(type)
}
export type Condition = { path: string; op: (typeof operators)[number]; value?: unknown }
export type Step = {
  id: string
  capability: string
  input?: Record<string, unknown>
  when?: Condition
  unless?: Condition
  retries?: number
  timeout?: number
  confirm?: boolean
  optional?: boolean
}
export type Recipe = {
  name: string
  trigger: Trigger
  steps: Step[]
  timeout?: number
  budget?: number
  meteredCalls?: number
}
export type Flow = Recipe & {
  id: string
  appId: string
  at: number
  hash: string
  enabled: boolean
  host?: boolean
  key: string
  next?: number
  last?: number
  issue?: string
  cursor?: string
  grant?: string
}
export type RunStep = {
  id: string
  capability: string
  at: number
  end?: number
  attempts: number
  state: string
  issue?: string
}
export type Execution = {
  id: string
  flow: string
  appId: string
  trigger: string
  key: string
  at: number
  end?: number
  state: 'Running' | 'Waiting' | 'Completed' | 'Interrupted' | 'Failed' | 'Cancelled' | 'Skipped'
  steps: RunStep[]
  dispatched?: boolean
  issue?: string
  retried?: string
  definition: string
}
export type Control = 'pause' | 'resume' | 'cancel' | 'remove' | 'run' | 'retry'
export const polled = (t: Trigger) =>
  ['file', 'folder', 'dataset', 'newData', 'threshold'].includes(t.type)
export function describeTrigger(t: Trigger) {
  switch (t.type) {
    case 'manual':
      return 'On demand'
    case 'daily':
      return (t.weekdays ? 'Weekdays' : 'Every day') + ' at ' + t.at
    case 'once':
      return new Date(t.at || '').toLocaleString()
    case 'interval':
      return 'Every ' + t.minutes + ' min'
    case 'login':
      return 'At Windows sign-in'
    case 'startup':
      return 'When Lab starts'
    case 'open':
      return 'When the app opens'
    case 'resume':
      return 'When Windows wakes'
    case 'unlock':
      return 'When you unlock this PC'
    case 'event':
      return 'On ' + t.event
    case 'threshold':
      return t.path + (t.above != null ? ' rises above ' + t.above : ' drops below ' + t.below)
    case 'newData':
      return 'When new data arrives'
    default:
      return 'When the ' + t.type + ' changes'
  }
}
export function localDay(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function nextTime(t: Trigger, from = Date.now()): number | undefined {
  if (!Number.isFinite(new Date(from).getTime())) throw Error('Choose a valid date.')
  if (t.type === 'once') {
    const at = Date.parse(t.at || '')
    if (!Number.isFinite(at)) throw Error('Choose a date and time.')
    return at > from ? at : undefined
  }
  if (t.type === 'interval' || polled(t)) {
    if (t.type === 'interval' && !t.minutes) throw Error('Choose an interval in minutes.')
    return from + 60000 * (t.minutes || 15)
  }
  if (t.type === 'daily') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.at || ''))
      throw Error('Choose a local time in HH:mm format.')
    const [h, m] = t.at!.split(':').map(Number)
    for (let i = 0; i < 8; i++) {
      const d = new Date(from)
      d.setDate(d.getDate() + i)
      d.setHours(h, m, 0, 0)
      if (d.getTime() > from && (!t.weekdays || ![6, 0].includes(d.getDay()))) return d.getTime()
    }
    throw Error('Date outside the supported range.')
  }
  return undefined
}
