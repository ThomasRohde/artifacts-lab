import test from 'node:test'
import assert from 'node:assert/strict'
import { platform } from './platform'
import { catalogue } from '../src/contracts/catalog'
import { serviceIds } from '../src/contracts/services'
import { obj, str, validate } from '../src/contracts/schema'
import { cloud, checkServiceFields } from '../src/core/productivity'
import { googleArguments, googleReading, localAccounts } from '../src/core/google-service'
import { organizer } from '../src/documents/organizer'
import type { Tool } from '../src/shared/types'
import type { Transport } from '../src/core/http'
const capability = 'calendar.events.read'
const time = '2026-12-28T15:00:00Z',
  from = '2026-12-28',
  to = '2026-12-29'
const key = 'opaque-test-provider-0000000000'
const ok = (data: unknown) => Response.json(data)
const graphMoment = { dateTime: '2026-12-28T15:00:00.0000000', timeZone: 'UTC' }
const entries = (list: unknown[]) => ok({ value: list })
const features = {
  capabilities: {
    required: [capability, 'mail.messages.send', 'connections.connect', 'secrets.references'],
    optional: ['connections.disconnect'],
  },
}
test('service connections bind one calendar, app, resource, exact write and underlying account. No fallback on expiration.', async (t) => {
  let owner = 'a',
    status = 200
  const requests: Array<{ url: URL; body: unknown; method?: string }> = []
  const x = platform('Personal', undefined, {
    credentials: {
      list: () => [{ id: owner, kind: 'graph', label: 'Family' }],
      read: async () => key,
      verified: () => {},
    },
    transport: async (url, options) => {
      assert.equal(url.host, 'graph.microsoft.com')
      assert.equal(options.redirect, 'error')
      assert.equal((options.headers as any).Authorization, 'Bearer ' + key)
      requests.push({
        url,
        method: options.method,
        body: options.body && JSON.parse(String(options.body)),
      })
      if (status !== 200) return new Response('sensitive error ' + key, { status })
      if (options.method === 'POST') return new Response(null, { status: 202 })
      return entries([{ id: 'e', subject: 'Test', start: graphMoment, end: graphMoment }])
    },
  })
  t.after(x.close)
  const id = x.install(features),
    v = x.view(id),
    other = x.view(x.install(features))
  const [link] = await v.request('connections.list', { capability })
  const [alternate] = await other.request('secrets.references', { capability })
  assert.notEqual(link.id, alternate.id)
  assert.doesNotMatch(JSON.stringify(link), /opaque-test|origin/)
  const one = { from, to, calendar: 'One', connection: link.id }
  await assert.rejects(other.request(capability, one), { code: 'CHANGED' })
  let req = v.request(capability, one)
  const a = await x.respond()
  assert.match(a.service || '', /Family.*One/)
  assert.equal((await req)[0].title, 'Test')
  assert.equal((await x.view(id).request(capability, one)).length, 1)
  assert.equal(requests[0].url.pathname, '/v1.0/me/calendars/One/calendarView')
  req = v.request(capability, { ...one, calendar: 'Two' })
  await x.respond('deny')
  await assert.rejects(req, { code: 'DENIED' })
  assert.equal(requests.length, 2)
  const send = { to: ['reader@example.org'], subject: 'Workshop', body: 'Minutes for discussion' }
  req = v.request('mail.messages.send', send)
  const detail = await x.respond()
  assert.match(detail.detail, /reader@example\.org/)
  assert.match(detail.detail, /Minutes for discussion/)
  assert.deepEqual(await req, { accepted: true })
  assert.equal(requests.at(-1)?.url.pathname, '/v1.0/me/sendMail')
  assert.equal(requests.at(-1)?.method, 'POST')
  req = v.request('mail.messages.send', { ...send, subject: 'Changed' })
  await x.respond('deny')
  await assert.rejects(req, { code: 'DENIED' })
  assert.equal(requests.length, 3)
  for (const [code, http] of [
    ['SIGN_IN', 401],
    ['DENIED', 403],
    ['LIMIT', 429],
    ['QUOTA', 402],
  ] as const) {
    status = http
    await assert.rejects(
      v.request(capability, one),
      (e: any) => e.code === code && !e.message.includes(key),
    )
  }
  owner = 'b'
  x.broker.refreshConnections()
  assert.equal(x.db.all('grant', id).length, 0)
  await assert.rejects(v.request(capability, one), { code: 'CHANGED' })
  await assert.rejects(v.request(capability, { from, to, calendar: 'One' }), { code: 'CHANGED' })
  const selected = await v.request('connections.connect', { capability })
  assert.notEqual(selected.id, link.id)
  req = v.request(capability, { from, to, calendar: 'One' })
  await x.respond('deny')
  await assert.rejects(req, { code: 'DENIED' })
  // The account changes while a permission dialog is open, before the next discovery tick.
  const pending = v.request(capability, { from, to, calendar: 'One' })
  await new Promise((resolve) => setImmediate(resolve))
  const review = x.broker.approvals()[0]
  assert.ok(review)
  owner = 'c'
  assert.throws(() => x.broker.respond(review.id, 'allow'), { code: 'CHANGED' })
  await assert.rejects(pending, { code: 'DENIED' })
  assert.equal(x.db.all('grant', id).length, 0)
  assert.ok(!JSON.stringify(x.db.all('activity')).includes(key))
})
test('real API adapters translate all supported domains and filter identifiers, paths, attachments and response fields', async () => {
  for (const kind of ['graph', 'google', 'github'] as const) {
    for (const op of serviceIds) {
      if (
        (kind === 'github') !== op.startsWith('repositories.') ||
        (kind === 'google' && op.startsWith('messages.'))
      )
        continue
      const d = catalogue.get(op)!
      const calls: string[] = []
      const transport: Transport = async (u, o) => {
        calls.push(u.pathname)
        assert.ok(u.protocol === 'https:')
        assert.equal(o.credentials, 'omit')
        const message = {
          id: 'm',
          subject: 'Agenda',
          from: { emailAddress: { address: 'reader@example.org' } },
          body: { contentType: 'text', content: 'Hello' },
          receivedDateTime: time,
          attachments: [{ id: 'secret-attachment' }],
        }
        if (o.method === 'POST') {
          const data = JSON.parse(String(o.body))
          if (kind === 'google' && op.startsWith('mail.')) {
            const mime = Buffer.from(data.raw || data.message.raw, 'base64url').toString('utf8')
            assert.match(mime, /To: reader@example.org/)
            assert.ok(mime.includes(Buffer.from(String(d.example.body)).toString('base64')))
          }
          return ok({ id: 'new' })
        }
        if (kind === 'github')
          return ok([
            { pull_request: {} },
            { number: 9, title: 'A', state: 'open', url: '', labels: [], user: { login: 'example' } },
          ])
        if (kind === 'graph') {
          if (u.pathname.endsWith('/lists'))
            return entries([{ id: 'default', wellknownListName: 'defaultList' }])
          if (op === 'mail.messages.read') return ok(message)
          if (op === 'mail.messages.search') return entries([message])
          if (op === 'contacts.search') return entries([{ id: 'person', displayName: 'Alex' }])
          if (op === 'tasks.list')
            return entries([{ id: 'task', title: 'Review', status: 'notStarted' }])
          if (op === 'messages.search')
            return entries([
              {
                id: 'chat',
                body: { contentType: 'html', content: '<b>workshop</b>' },
                createdDateTime: time,
              },
            ])
          return entries([{ id: 'event', subject: 'Standup', start: graphMoment, end: graphMoment }])
        }
        if (op === 'mail.messages.search' && u.pathname.endsWith('messages'))
          return ok({ messages: [{ id: 'mail' }] })
        if (op.startsWith('mail.'))
          return ok({
            id: 'mail',
            internalDate: Date.now(),
            payload: {
              headers: [{ name: 'Subject', value: 'Agenda' }],
              mimeType: 'text/plain',
              body: { data: 'SGVsbG8' },
            },
          })
        if (op === 'contacts.search')
          return ok({ connections: [{ resourceName: 'people/1', names: [{ displayName: 'Alex' }] }] })
        if (op === 'tasks.list')
          return ok({ items: [{ id: 'task', title: 'Start', status: 'needsAction' }] })
        return ok({
          items: [
            { id: 'meeting', summary: 'Standup', start: { dateTime: time }, end: { dateTime: time } },
          ],
        })
      }
      const output = await cloud(kind, op, d.example, key, AbortSignal.timeout(1000), transport)
      validate(d.output, output, op)
      assert.ok(calls.length > 0)
      if (Array.isArray(output)) assert.equal(output.length, 1, op)
      if (op === 'mail.messages.search') assert.ok(!JSON.stringify(output).includes('Hello'))
      if (op === 'mail.messages.read') assert.equal('body' in output && output.body, 'Hello')
      assert.ok(!JSON.stringify(output).includes('secret-attachment'))
    }
  }
  for (const fields of [
    { calendar: '..' },
    { list: 'foo/..' },
    { chat: '%2e%2e' },
    { repository: '../bad' },
    { to: ['a@b.c\nBcc: other@r.com'], subject: 'hi' },
    { from: '2026-01-01', to: '2027-01-01' },
  ])
    assert.throws(() => checkServiceFields(fields))
})
test('Google CLI discovery has no write operation, no free-form flags or credential exposure', () => {
  const input = {
    accounts: [
      {
        email: 'person@example.org',
        client: 'default',
        services: ['calendar', 'gmail'],
        created_at: '1',
      },
    ],
  }
  const [a] = localAccounts(input)
  input.accounts[0].created_at = '2'
  assert.notEqual(a.id, localAccounts(input)[0].id)
  assert.deepEqual(a.permissions, [capability, 'mail.messages.search', 'mail.messages.read'])
  assert.equal(googleArguments(capability, { from, to })[2], 'primary')
  assert.throws(() => googleArguments(capability, { from, to, calendar: '--help@a' }))
  assert.throws(() => googleArguments('mail.messages.search', { query: '--all' }))
  assert.throws(() => googleArguments('mail.messages.send', { to: ['me@example.org'] }))
  assert.equal(
    (
      googleReading(
        capability,
        { events: [{ id: 'm', summary: 'Agenda', start: { date: from }, end: { date: to } }] },
        1,
      ) as any
    )[0].allDay,
    true,
  )
  assert.equal(
    (
      googleReading(
        'mail.messages.search',
        { messages: [{ id: 'm', from: 'Alex', subject: 'Note', body: 'hidden' }] },
        1,
      ) as any
    )[0].body,
    undefined,
  )
  assert.equal(
    (
      googleReading(
        'mail.messages.read',
        { headers: { subject: 'Note' }, message: { id: 'm' }, body: 'Visible' },
        1,
      ) as any
    ).body,
    'Visible',
  )
})
test('local snapshots are isolated, immutable and bounded. No Work connection or fallback.', async (t) => {
  const x = platform(),
    w = platform('Work')
  t.after(x.close)
  t.after(w.close)
  const raw = organizer(
    'People.vcf',
    'BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Alex\r\nEMAIL:alex@example.org\r\nEND:VCARD\r\n',
  )
  assert.equal(raw.contacts?.[0].name, 'Alex')
  const src = x.broker.services.import('People', raw)
  assert.equal(x.broker.services.state().imports[0].counts.contacts, 1)
  x.broker.services.remove(src)
  assert.throws(() => x.broker.services.import('invalid', { contacts: [{ password: 'hidden' }] }))
  assert.throws(() => w.broker.services.import('People', raw), { code: 'POLICY' })
  assert.equal(w.broker.services.state().imports.length, 0)
  const app = w.view(w.install(features))
  await assert.rejects(app.request(capability, { from, to }), { code: 'POLICY' })
})
test('only reviewed mappings can dispatch. Closed schemas, user confirmation, upstream fingerprint and result validation required.', async (t) => {
  const x = platform()
  t.after(x.close)
  const tool: Tool = {
    server: 'local-test',
    tool: 'operation',
    inputSchema: obj({ town: str }),
    source: 'local',
    description: 'Local',
    readOnly: true,
  }
  Object.defineProperty(x.mcp, 'tools', { get: () => [tool] })
  x.db.put('server', {
    id: tool.server,
    name: 'My service',
    command: process.execPath,
    args: [],
    enabled: true,
  })
  let invoked = 0
  x.mcp.invoke = async () => {
    invoked++
    return invoked === 1 ? { weather: 'Cool' } : { wrong: 'Bad' }
  }
  const v = x.view(x.install({ capabilities: { required: ['services.invoke'], optional: [] } }))
  assert.deepEqual(await v.request('services.list'), [])
  const spec = {
    title: 'Weather',
    description: 'Check forecast',
    server: tool.server,
    operation: tool.tool,
    type: 'service' as const,
    input: obj({ town: str }),
    output: obj({ weather: str }),
  }
  x.broker.services.map(spec)
  const [entry] = await v.request('services.list')
  assert.equal(entry.name, 'Weather')
  assert.ok(!JSON.stringify(entry).includes('local-test'))
  const query = { action: entry.id, input: { town: 'Oslo' } }
  await assert.rejects(v.request('services.invoke', { ...query, input: { town: 'Oslo', extra: 1 } }))
  let req = v.request('services.invoke', query)
  const a = await x.respond('once')
  assert.ok(a.onceOnly && !a.yolo)
  assert.equal((await req).weather, 'Cool')
  req = v.request('services.invoke', query)
  await x.respond('once')
  await assert.rejects(req, { code: 'BAD_RESPONSE' })
  tool.description = 'Changed'
  assert.deepEqual(await v.request('services.list'), [])
  await assert.rejects(v.request('services.invoke', query), { code: 'CHANGED' })
  assert.equal(invoked, 2)
})
