// Fixed endpoints and deliberately small, provider-independent responses. No attachment or link traversal.
import { stop } from '../contracts/errors'
import { exchange, type Transport } from './http'
import type { ServiceType } from '../shared/credentials'

type Fields = Record<string, any>
const clip = (v: unknown, n = 256) => (typeof v === 'string' ? v.slice(0, n) : '')
const requireId = (id: unknown) => {
  if (typeof id !== 'string' || !id || id.length > 580) stop('BAD_RESPONSE')
  return id
}
const collection = (data: any) => {
  if (!Array.isArray(data)) stop('BAD_RESPONSE')
  return data as Fields[]
}
const encode = (id: string) => {
  if (!id || /[\\/%?#\u0000-\u001f]/.test(id) || id.trim() !== id || id === '.' || id === '..')
    stop('INVALID', 'Check the resource identifier.')
  return encodeURIComponent(id)
}
export function instant(text: string) {
  if (!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d{1,7})?)?(?:Z|[-+]\d\d:\d\d)?)?$/.test(text))
    stop('INVALID', 'Use an ISO date or timestamp.')
  const value = Date.parse(text.length === 10 ? text + 'T00:00:00' : text)
  if (!Number.isFinite(value)) stop('INVALID', 'Check the date.')
  return value
}
const iso = (t: string) => new Date(instant(t)).toISOString()
export function checkServiceFields(x: Fields) {
  for (const field of ['calendar', 'list', 'id', 'chat']) if (x[field] !== undefined) encode(x[field])
  if (
    x.repository !== undefined &&
    (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[\w.-]+$/.test(x.repository) ||
      x.repository.includes('..') ||
      x.repository.endsWith('/.'))
  )
    stop('INVALID', 'Use owner/repository.')
  if (x.start !== undefined || x.from !== undefined) {
    const duration = instant(x.end ?? x.to) - instant(x.start ?? x.from)
    if (duration <= 0 || duration > 93 * 86400000)
      stop('INVALID', 'Select a positive date range up to 93 days.')
  }
  if (x.due !== undefined) instant(x.due)
  if (
    Array.isArray(x.to) &&
    (x.to.some((v: string) => !/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(v)) ||
      /[\r\n\u0000]/.test(x.subject))
  )
    stop('INVALID', 'Check the recipients and use a single-line subject.')
  if (/[\u202a-\u202e\u2066-\u2069]/.test(JSON.stringify(x)))
    stop('INVALID', 'Remove direction overrides and review the destination.')
}
export function issues(data: unknown, limit: number) {
  return collection(data)
    .filter((i) => !i.pull_request)
    .slice(0, limit)
    .map((i) => ({
      number: i.number,
      title: clip(i.title, 500),
      state: clip(i.state),
      url: clip(i.html_url, 1024),
      author: clip(i.user?.login),
      updated: clip(i.updated_at),
      labels: collection(i.labels || [])
        .slice(0, 100)
        .map((l) => clip(l.name)),
    }))
}
const accepted = (data: any) => (data?.id ? { accepted: true, id: String(data.id) } : { accepted: true })
const match = (v: string, q: string = '') => v.toLocaleLowerCase().includes(q.toLocaleLowerCase())
const plain = (html: string) =>
  clip(html, 200000)
    .replace(/<(?:br|p|\/p)\s*\/?>/gi, '\n')
    .replace(/<[^>]{0,4096}>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim()
    .slice(0, 50000)
const graphText = (b: Fields) => (b?.contentType === 'text' ? clip(b.content, 50000) : plain(b?.content))
const graphMail = (m: Fields, detail = false) => ({
  id: requireId(m.id),
  subject: clip(m.subject, 500),
  from: clip(m.from?.emailAddress?.address || m.from?.emailAddress?.name),
  at: clip(m.receivedDateTime),
  preview: clip(m.bodyPreview, 800),
  ...(detail ? { body: graphText(m.body) } : {}),
  ...(typeof m.isRead === 'boolean' ? { unread: !m.isRead } : {}),
})
const graphTime = (when: Fields) => {
  if (!when?.dateTime) stop('BAD_RESPONSE')
  if (/(?:Z|[+-]\d\d:\d\d)$/.test(when.dateTime)) return iso(when.dateTime)
  if (when.timeZone !== 'UTC') stop('BAD_RESPONSE', 'This service did not return UTC dates.')
  return iso(when.dateTime + 'Z')
}
const graphDate = (t: string) => ({ dateTime: iso(t).slice(0, -1), timeZone: 'UTC' })
const decode = (v: string) => Buffer.from(v, 'base64url').toString('utf8')
function gmailText(part: Fields, depth = 0, kind = 'text/plain'): string {
  if (!part || depth > 8 || part.filename || part.body?.attachmentId) return ''
  if (part.mimeType === kind && part.body?.data) return decode(part.body.data)
  return collection(part.parts || [])
    .map((p) => gmailText(p, depth + 1, kind))
    .filter(Boolean)
    .join('\n')
}
function gmail(m: Fields, detail = false) {
  const h = (k: string) =>
    collection(m.payload?.headers || []).find((i) => String(i.name).toLowerCase() === k)?.value
  const at = Number(m.internalDate)
  return {
    id: requireId(m.id),
    subject: clip(h('subject'), 500),
    from: clip(h('from')),
    at: Number.isFinite(at) ? new Date(at).toISOString() : clip(h('date')),
    preview: plain(m.snippet).slice(0, 800),
    ...(Array.isArray(m.labelIds) ? { unread: m.labelIds.includes('UNREAD') } : {}),
    ...(detail
      ? { body: clip(gmailText(m.payload) || plain(gmailText(m.payload, 0, 'text/html')), 50000) }
      : {}),
  }
}
function rawLetter(x: Fields) {
  const b64 = (s: string) => Buffer.from(s).toString('base64')
  const subject = Array.from(x.subject as string)
    .join('')
    .match(/.{1,12}/gu)
    ?.map((p) => '=?UTF-8?B?' + b64(p) + '?=')
    .join('\r\n ')
  return Buffer.from(
    [
      'To: ' + x.to.join(',\r\n '),
      'Subject: ' + subject,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      b64(x.body)
        .match(/.{1,76}/g)
        ?.join('\r\n'),
    ].join('\r\n'),
  ).toString('base64url')
}
export async function cloud(
  kind: ServiceType,
  op: string,
  x: Fields,
  token: string,
  signal: AbortSignal,
  transport?: Transport,
) {
  checkServiceFields(x)
  const limit = x.limit || 20
  function request(path: string, params: Fields = {}, body?: Fields) {
    const u = new URL('https://' + path)
    for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, String(v))
    return exchange(u, token, signal, body, transport)
  }
  if (kind === 'github') {
    const url = 'api.github.com/repos/' + x.repository + '/issues'
    if (op === 'repositories.issues.read')
      return issues(await request(url, { per_page: limit, state: x.state || 'open' }), limit)
    if (op === 'repositories.issues.create')
      return accepted(await request(url, {}, { title: x.title, body: x.body }))
  }
  if (kind === 'graph') {
    const graph = (path: string, params?: Fields, body?: Fields) =>
      request('graph.microsoft.com/v1.0/' + path, params, body)
    const calendar = x.calendar ? 'me/calendars/' + encode(x.calendar) + '/' : 'me/'
    switch (op) {
      case 'calendar.events.read': {
        const v = await graph(calendar + 'calendarView', {
          startDateTime: iso(x.from),
          endDateTime: iso(x.to),
          $orderby: 'start/dateTime',
          $top: limit,
          $select: 'id,subject,start,end,location,bodyPreview,isAllDay,isCancelled',
        })
        return collection(v.value)
          .filter((e) => !e.isCancelled)
          .slice(0, limit)
          .map((e) => ({
            id: requireId(e.id),
            title: clip(e.subject, 500),
            start: graphTime(e.start),
            end: graphTime(e.end),
            location: clip(e.location?.displayName, 1000),
            description: clip(e.bodyPreview, 8000),
            allDay: !!e.isAllDay,
          }))
      }
      case 'calendar.events.create':
        return accepted(
          await graph(
            calendar + 'events',
            {},
            {
              subject: x.title,
              start: graphDate(x.start),
              end: graphDate(x.end),
              location: { displayName: x.location || '' },
              body: { contentType: 'text', content: x.description || '' },
            },
          ),
        )
      case 'mail.messages.search': {
        const v = await graph('me/messages', {
          $top: limit,
          $select: 'id,subject,from,receivedDateTime,bodyPreview,isRead',
          ...(x.query ? { $search: JSON.stringify(x.query) } : { $orderby: 'receivedDateTime desc' }),
        })
        return collection(v.value)
          .slice(0, limit)
          .map((m) => graphMail(m))
      }
      case 'mail.messages.read':
        return graphMail(
          await graph('me/messages/' + encode(x.id), {
            $select: 'id,subject,from,receivedDateTime,bodyPreview,body,isRead',
          }),
          true,
        )
      case 'mail.messages.send':
      case 'mail.drafts.create': {
        const letter = {
          subject: x.subject,
          body: { contentType: 'Text', content: x.body },
          toRecipients: x.to.map((address: string) => ({ emailAddress: { address } })),
        }
        return accepted(
          op === 'mail.messages.send'
            ? await graph('me/sendMail', {}, { message: letter })
            : await graph('me/messages', {}, letter),
        )
      }
      case 'contacts.search': {
        const v = await graph('me/contacts', {
          $top: x.query ? 250 : limit,
          $select: 'id,displayName,emailAddresses,mobilePhone,businessPhones',
        })
        return collection(v.value)
          .map((c) => ({
            id: requireId(c.id),
            name: clip(c.displayName),
            email: clip(c.emailAddresses?.[0]?.address),
            phone: clip(c.mobilePhone || c.businessPhones?.[0]),
          }))
          .filter((c) => match(c.name + ' ' + c.email, x.query))
          .slice(0, limit)
      }
      case 'tasks.list':
      case 'tasks.create': {
        const list =
          x.list ||
          collection((await graph('me/todo/lists')).value).find(
            (l) => l.wellknownListName === 'defaultList',
          )?.id
        if (!list) stop('NOT_FOUND', 'Choose a task list.')
        const path = 'me/todo/lists/' + encode(list) + '/tasks'
        if (op === 'tasks.create')
          return accepted(
            await graph(
              path,
              {},
              {
                title: x.title,
                body: { contentType: 'text', content: x.notes || '' },
                ...(x.due ? { dueDateTime: graphDate(x.due) } : {}),
              },
            ),
          )
        const v = await graph(path, {
          $top: limit,
          $filter: x.includeCompleted ? undefined : "status ne 'completed'",
        })
        return collection(v.value)
          .slice(0, limit)
          .map((t) => ({
            id: requireId(t.id),
            title: clip(t.title, 500),
            notes: graphText(t.body).slice(0, 4000),
            done: t.status === 'completed',
            ...(t.dueDateTime ? { due: graphTime(t.dueDateTime) } : {}),
          }))
      }
      case 'messages.search':
      case 'messages.send': {
        const path = 'chats/' + encode(x.chat) + '/messages'
        if (op === 'messages.send')
          return accepted(await graph(path, {}, { body: { contentType: 'text', content: x.body } }))
        const v = await graph(path, { $top: 50 })
        return collection(v.value)
          .map((m) => ({
            id: requireId(m.id),
            subject: clip(m.subject, 500),
            from: clip(m.from?.user?.displayName),
            at: clip(m.createdDateTime),
            preview: graphText(m.body).slice(0, 800),
          }))
          .filter((m) => match(m.preview, x.query))
          .slice(0, limit)
      }
    }
  }
  if (kind === 'google') {
    const cal = 'www.googleapis.com/calendar/v3/calendars/' + encode(x.calendar || 'primary') + '/events'
    const base = 'gmail.googleapis.com/gmail/v1/users/me/'
    const tasks = 'tasks.googleapis.com/tasks/v1/lists/' + encode(x.list || '@default') + '/tasks'
    switch (op) {
      case 'calendar.events.read': {
        const v = await request(cal, {
          timeMin: iso(x.from),
          timeMax: iso(x.to),
          singleEvents: true,
          orderBy: 'startTime',
          maxResults: limit,
        })
        return collection(v.items || [])
          .filter((e) => e.status !== 'cancelled')
          .slice(0, limit)
          .map((e) => ({
            id: requireId(e.id),
            title: clip(e.summary, 500),
            start: iso(e.start.dateTime || e.start.date),
            end: iso(e.end.dateTime || e.end.date),
            allDay: !!e.start.date,
            location: clip(e.location, 1000),
            description: clip(e.description, 8000),
          }))
      }
      case 'calendar.events.create':
        return accepted(
          await request(
            cal,
            {},
            {
              summary: x.title,
              start: { dateTime: iso(x.start) },
              end: { dateTime: iso(x.end) },
              location: x.location,
              description: x.description,
            },
          ),
        )
      case 'mail.messages.search': {
        const v = await request(base + 'messages', { q: x.query, maxResults: limit })
        const ids = collection(v.messages || []).slice(0, limit)
        const results = []
        for (let i = 0; i < ids.length; i += 4) {
          signal.throwIfAborted()
          results.push(
            ...(await Promise.all(
              ids
                .slice(i, i + 4)
                .map(async (m) =>
                  gmail(
                    await request(base + 'messages/' + encode(requireId(m.id)), { format: 'metadata' }),
                  ),
                ),
            )),
          )
        }
        return results
      }
      case 'mail.messages.read':
        return gmail(await request(base + 'messages/' + encode(x.id), { format: 'full' }), true)
      case 'mail.messages.send':
        return accepted(await request(base + 'messages/send', {}, { raw: rawLetter(x) }))
      case 'mail.drafts.create':
        return accepted(await request(base + 'drafts', {}, { message: { raw: rawLetter(x) } }))
      case 'contacts.search': {
        const v = await request('people.googleapis.com/v1/people/me/connections', {
          personFields: 'names,emailAddresses,phoneNumbers',
          pageSize: x.query ? 500 : limit,
        })
        return collection(v.connections || [])
          .map((c) => ({
            id: requireId(c.resourceName),
            name: clip(c.names?.[0]?.displayName),
            email: clip(c.emailAddresses?.[0]?.value),
            phone: clip(c.phoneNumbers?.[0]?.value),
          }))
          .filter((c) => match(c.name + ' ' + c.email, x.query))
          .slice(0, limit)
      }
      case 'tasks.create':
        return accepted(
          await request(
            tasks,
            {},
            { title: x.title, notes: x.notes, due: x.due ? iso(x.due) : undefined },
          ),
        )
      case 'tasks.list': {
        const v = await request(tasks, {
          maxResults: limit,
          showCompleted: !!x.includeCompleted,
          showHidden: !!x.includeCompleted,
        })
        return collection(v.items || [])
          .filter((t) => x.includeCompleted || t.status !== 'completed')
          .slice(0, limit)
          .map((t) => ({
            id: requireId(t.id),
            title: clip(t.title, 500),
            done: t.status === 'completed',
            notes: clip(t.notes, 4000),
            ...(t.due ? { due: clip(t.due) } : {}),
          }))
      }
    }
  }
  stop('UNSUPPORTED')
}
