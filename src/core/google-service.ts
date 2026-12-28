import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { cleanEnv } from '../agents/process'
import { stop } from '../contracts/errors'
import { instant, checkServiceFields } from './productivity'
import { opaque } from './meter'
import type { GoogleAccount } from '../shared/services'

const run = promisify(execFile)
const executable = () =>
  [process.env.LOCALAPPDATA, process.env.ProgramFiles]
    .filter(Boolean)
    .map((base) => join(base!, 'gogcli', 'gog.exe'))
    .find((path) => existsSync(path))
export const googleInstalled = () => !!executable()
async function command(args: string[], signal: AbortSignal) {
  const file = executable()
  if (!file) stop('UNAVAILABLE')
  signal.throwIfAborted()
  try {
    const { stdout } = await run(file, [...args, '--no-input', '--json', '--color=never'], {
      env: cleanEnv(),
      encoding: 'utf8',
      windowsHide: true,
      timeout: 22000,
      signal,
      maxBuffer: 3600000,
    })
    return JSON.parse(stdout)
  } catch (e) {
    signal.throwIfAborted()
    const t = String((e as any)?.stderr || '')
    if (/insufficient|forbidden|403/i.test(t))
      stop('DENIED', 'Google did not authorize this request. Check the granted services.')
    if (/429|rate.?limit/i.test(t)) stop('LIMIT')
    if (/timeout|connect:|unreachable|dial tcp/i.test(t)) stop('OFFLINE')
    stop('SIGN_IN', 'Check your Google sign-in and the selected service, then reconnect.')
  }
}
function items(v: any): any[] {
  if (v === null) return []
  if (!Array.isArray(v)) stop('BAD_RESPONSE')
  return v
}
type Selection = GoogleAccount & { address: string; client: string }
export function localAccounts(raw: unknown): Selection[] {
  return items((raw as any)?.accounts)
    .slice(0, 24)
    .flatMap((a) => {
      if (
        !/^[a-z0-9._+%-]+@[a-z0-9.-]+$/i.test(a.email) ||
        !Array.isArray(a.services) ||
        !/^[a-z0-9_.-]{1,80}$/i.test(a.client || 'default')
      )
        return []
      const permissions: string[] = []
      if (a.services.includes('calendar')) permissions.push('calendar.events.read')
      if (a.services.includes('gmail')) permissions.push('mail.messages.search', 'mail.messages.read')
      if (!permissions.length) return []
      const key = opaque('google-cli', a.email.toLowerCase(), a.client, a.created_at, a.auth, a.scopes)
      return [
        {
          id: key,
          label: a.email.slice(0, 2) + '•••@' + a.email.split('@')[1] + ' · ' + key.slice(-6),
          permissions,
          client: a.client || 'default',
          address: a.email,
        },
      ]
    })
}
export async function inspectGoogle(signal: AbortSignal): Promise<GoogleAccount[]> {
  return localAccounts(await command(['auth', 'list'], signal)).map(({ id, label, permissions }) => ({
    id,
    label,
    permissions,
  }))
}
const idOf = (v: unknown) =>
  typeof v === 'string' && v.length && v.length <= 580 ? v : stop('BAD_RESPONSE')
const clip = (v: unknown, n = 256) => (typeof v === 'string' ? v.slice(0, n) : '')
const iso = (t: string) => new Date(instant(t)).toISOString()
export function googleReading(op: string, v: any, n: number) {
  switch (op) {
    case 'calendar.events.read':
      return items(v.events)
        .filter((e) => e.status !== 'cancelled')
        .slice(0, n)
        .map((e) => ({
          id: idOf(e.id),
          title: clip(e.summary, 500),
          start: iso(e.start?.dateTime || e.start?.date),
          end: iso(e.end?.dateTime || e.end?.date),
          allDay: !!e.start?.date,
          location: clip(e.location, 1000),
          description: clip(e.description, 8000),
        }))
    case 'mail.messages.search':
      return items(v.messages)
        .slice(0, n)
        .map((m) => ({
          id: idOf(m.id),
          subject: clip(m.subject, 500),
          from: clip(m.from),
          at: clip(m.date),
          preview: clip(m.snippet, 800),
          ...(Array.isArray(m.labels) ? { unread: m.labels.includes('UNREAD') } : {}),
        }))
    case 'mail.messages.read': {
      const { headers: h, message: m } = v
      return {
        id: idOf(m?.id),
        subject: clip(h?.subject, 500),
        from: clip(h?.from),
        at: clip(h?.date),
        preview: clip(m?.snippet, 800),
        ...(typeof v.body === 'string' ? { body: clip(v.body, 50000) } : {}),
        ...(Array.isArray(m?.labelIds) ? { unread: m.labelIds.includes('UNREAD') } : {}),
      }
    }
    default:
      stop('UNSUPPORTED')
  }
}
export function googleArguments(op: string, x: Record<string, any>) {
  checkServiceFields(x)
  const max = '--max=' + (x.limit || 20)
  switch (op) {
    case 'calendar.events.read':
      if (x.calendar && !/^(?:primary|[a-z0-9][a-z0-9._+-]*@[a-z0-9.-]+)$/i.test(x.calendar))
        stop('INVALID', 'Use primary or a calendar email address.')
      return [
        'calendar',
        'events',
        x.calendar || 'primary',
        '--from=' + iso(x.from),
        '--to=' + iso(x.to),
        max,
      ]
    case 'mail.messages.search': {
      const query = String(x.query || '').trim() || 'in:inbox'
      if (/^[-@]/.test(query) || /[\u0000-\u001f]/.test(query))
        stop('INVALID', 'Begin your search with a term or folder.')
      return ['gmail', 'messages', 'search', query, max]
    }
    case 'mail.messages.read':
      if (!/^[0-9a-f]{1,120}$/i.test(x.id)) stop('INVALID')
      return ['gmail', 'get', x.id, '--format=full']
    default:
      stop('UNSUPPORTED')
  }
}
export async function googleRead(key: string, op: string, x: Record<string, any>, signal: AbortSignal) {
  const args = googleArguments(op, x)
  const chosen = async () =>
    localAccounts(await command(['auth', 'list'], signal)).find(
      (a) => a.id === key && a.permissions.includes(op),
    ) || stop('CHANGED')
  const ref = await chosen()
  const value = await command(
    [...args, '--client=' + ref.client, '--account=' + ref.address, '--enable-commands=' + args[0]],
    signal,
  )
  await chosen()
  return googleReading(op, value, x.limit || 20)
}
