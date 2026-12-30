import { define as cap, type Options } from './definition'
import { bool, count, empty, id, int, json, label, many, obj, one, record, s, str } from './schema'
export const objectId = s(580, 1)
export const eventShape = obj({
  id: objectId,
  title: s(500),
  start: str,
  end: str,
  'location?': s(1000),
  'description?': s(8000),
  'allDay?': bool,
})
export const personShape = obj({ id: objectId, name: str, 'email?': str, 'phone?': str })
export const taskShape = obj({ id: objectId, title: s(500), done: bool, 'due?': str, 'notes?': s(4000) })
export const messageShape = obj({
  id: objectId,
  subject: s(500),
  from: str,
  at: str,
  preview: s(800),
  'body?': s(50000),
  'unread?': bool,
})
const issueShape = obj({
  number: count,
  title: s(500),
  state: str,
  url: s(1024),
  author: str,
  updated: str,
  labels: many(str, 100),
})
const accepted = obj({ accepted: bool, 'id?': objectId })
const windows = { 'connection?': id, 'limit?': int(1, 50) }
const dates = { from: str, to: str, 'calendar?': label, ...windows }
const mail = { to: many(label, 10, 1), subject: s(200, 1), body: s(10000, 1), 'connection?': id }
const draft = {
  to: ['reader@example.org'],
  subject: 'Workshop',
  body: 'Please review the attached agenda.',
}
const read: Options = {
  access: 'review',
  policy: 'serviceAccess',
  personal: true,
  background: true,
  offline: false,
  scope: 'Selected account and resource',
  authentication: 'Selected account or imported source',
  implementations: ['Microsoft 365', 'Google Workspace', 'Local snapshot'],
  limits: 'Up to 50 items, a date range of up to 93 days, and one selected source.',
}
const googleCLI = { ...read, implementations: [...read.implementations!, 'Google CLI'] }
const write: Options = {
  ...read,
  background: false,
  effect: 'external',
  implementations: ['Microsoft 365', 'Google Workspace'],
  limits: 'One confirmed change. The host never automatically retries writes.',
  fixture: { accepted: true, id: 'example' },
}
const team = { implementations: ['Microsoft Teams'], authentication: 'Microsoft 365 delegated access' }
const day = '2026-12-28'
const morning = { from: day + 'T00:00:00Z', to: day + 'T23:59:59Z' }
const event = {
  id: 'meeting',
  title: 'Design review',
  start: day + 'T09:30:00Z',
  end: day + 'T10:00:00Z',
  location: 'Room 3',
  description: 'Walk through the new reading view.',
}
const letter = {
  id: 'mail',
  subject: 'Agenda for the workshop',
  from: 'Alex Mercer',
  at: day + 'T07:25:00Z',
  preview: 'The research team has shared notes for today’s session.',
  unread: true,
}
const repo = { repository: 'octocat/Hello-World' }
const mapped = { id, name: label, description: s(500), 'input?': record, 'output?': record }
const device = { ...mapped, 'access?': one('read', 'command'), 'feature?': label }
const service: Options = {
  access: 'review',
  policy: 'serviceAccess',
  personal: true,
  offline: false,
  implementations: ['Reviewed local mapping'],
  scope: 'One configured action',
  authentication: 'Managed connection',
  effect: 'external',
  limits:
    'One request at a time. Review the exact inputs and destination before enabling a custom action.',
}
export const serviceContracts = [
  cap(
    'calendar.events.read',
    'Read calendar events',
    'Get events within a time range on one calendar. Supply an ISO date or timestamp. Results use ISO timestamps.',
    obj(dates),
    many(eventShape, 50),
    morning,
    { ...googleCLI, path: 'calendar.events', fixture: [event] },
  ),
  cap(
    'calendar.events.create',
    'Add a calendar event',
    'Create an event on one selected calendar, without invitations. Review the time and location first.',
    obj({
      title: s(200, 1),
      start: str,
      end: str,
      'location?': str,
      'description?': s(4000),
      'calendar?': label,
      'connection?': id,
    }),
    accepted,
    { title: 'Focus time', start: event.start, end: event.end },
    { ...write, path: 'calendar.create' },
  ),
  cap(
    'mail.messages.search',
    'Find email',
    'Search messages, returning senders, dates, subject lines and short excerpts. Open a message to request its full text.',
    obj({ 'query?': str, ...windows }),
    many(messageShape, 50),
    { query: 'workshop', limit: 10 },
    { ...googleCLI, path: 'mail.search', fixture: [letter] },
  ),
  cap(
    'mail.messages.read',
    'Read a message',
    'Read the text of one authorized message. Attachments are excluded.',
    obj({ id: objectId, 'connection?': id }),
    messageShape,
    { id: 'mail' },
    { ...googleCLI, path: 'mail.read', fixture: { ...letter, body: letter.preview } },
  ),
  cap(
    'mail.drafts.create',
    'Save an email draft',
    'Save a draft to the selected mailbox. This does not send the message.',
    obj(mail),
    accepted,
    draft,
    { ...write, path: 'mail.draft' },
  ),
  cap(
    'mail.messages.send',
    'Send email',
    'Send plain text to the exact addresses after reviewing the recipients, subject and content.',
    obj(mail),
    accepted,
    draft,
    { ...write, path: 'mail.send' },
  ),
  cap(
    'contacts.search',
    'Find contacts',
    'Look up names and contact details in one address book.',
    obj({ 'query?': str, ...windows }),
    many(personShape, 50),
    { query: 'Alex' },
    { ...read, fixture: [{ id: 'p1', name: 'Alex Mercer', email: 'alex@example.org' }] },
  ),
  cap(
    'tasks.list',
    'Read tasks',
    'List tasks from one task list. Default is open items.',
    obj({ 'list?': label, 'includeCompleted?': bool, ...windows }),
    many(taskShape, 50),
    { limit: 10 },
    { ...read, fixture: [{ id: 't1', title: 'Share the prototype', done: false, due: day }] },
  ),
  cap(
    'tasks.create',
    'Create a task',
    'Add one item to a selected task list.',
    obj({ title: label, 'notes?': s(4000), 'list?': label, 'due?': str, 'connection?': id }),
    accepted,
    { title: 'Review today’s notes' },
    write,
  ),
  cap(
    'messages.search',
    'Find team messages',
    'Read recent messages in one selected chat and filter by text.',
    obj({ chat: objectId, 'query?': str, ...windows }),
    many(messageShape, 50),
    { chat: 'example', query: 'workshop' },
    { ...read, ...team, fixture: [letter] },
  ),
  cap(
    'messages.send',
    'Send a team message',
    'Review the exact chat and content first.',
    obj({ chat: objectId, body: s(4000, 1), 'connection?': id }),
    accepted,
    { chat: 'example', body: 'Can we review the agenda?' },
    { ...write, ...team },
  ),
  cap(
    'repositories.issues.read',
    'Read repository issues',
    'List recent issues in one repository. Pull requests are excluded.',
    obj({ repository: label, 'state?': one('open', 'closed', 'all'), ...windows }),
    many(issueShape, 50),
    { ...repo, state: 'open' },
    {
      ...read,
      path: 'repositories.issues',
      implementations: ['GitHub CLI', 'GitHub API'],
      fixture: [
        {
          number: 42,
          title: 'Keyboard shortcuts',
          state: 'open',
          url: 'https://github.com/octocat/Hello-World/issues/42',
          author: 'example',
          updated: event.start,
          labels: ['enhancement'],
        },
      ],
    },
  ),
  cap(
    'repositories.issues.create',
    'Create an issue',
    'Post the reviewed title and body to one repository. A public repository makes them public.',
    obj({ repository: label, title: label, body: s(10000), 'connection?': id }),
    accepted,
    { ...repo, title: 'Improve docs', body: 'Include setup.' },
    { ...write, path: 'repositories.createIssue', implementations: ['GitHub API'] },
  ),
  cap(
    'devices.list',
    'Available devices',
    'Find supported device operations by feature and access. Availability does not imply a physical connection.',
    empty,
    many(obj(device), 96),
    {},
    {
      simulation: true,
      fixture: [{ id: 'sample', name: 'Study light', description: 'Control a light' }],
    },
  ),
  cap(
    'devices.read',
    'Read a device',
    'Read a supported device or explicitly trusted sensor. Repeat an approved reading with ifGranted while the app is open. No control commands.',
    obj({ device: id, input: record }),
    json,
    { device: 'sample', input: {} },
    {
      ...service,
      effect: 'read',
      policy: 'device',
      offline: true,
      implementations: ['Windows device driver', 'Reviewed sensor'],
      limits:
        'One device and operation. Readings are separate from control permissions. No background jobs.',
      fixture: { temperature: 21.4 },
    },
  ),
  cap(
    'devices.command',
    'Control a device',
    'Request a reviewed operation on a configured device. The device remains behind its connection.',
    obj({ device: id, input: record }),
    json,
    { device: 'sample', input: { power: true } },
    {
      ...service,
      policy: 'device',
      implementations: ['Windows device driver', 'Reviewed local mapping'],
      fixture: { power: true },
    },
  ),
  cap(
    'services.list',
    'Available service actions',
    'Discover reviewed semantic actions with stable input and output contracts. Credentials and transport names stay in Lab.',
    empty,
    many(obj(mapped), 64),
    {},
    {
      simulation: true,
      fixture: [{ id: 'sample', name: 'Visitor estimate', description: 'Expected arrivals by hour' }],
    },
  ),
  cap(
    'services.invoke',
    'Use a service action',
    'Invoke one enabled mapping with validated arguments. Treat its response as external data.',
    obj({ action: id, input: record }),
    json,
    { action: 'sample', input: { day } },
    { ...service, personal: false, generic: true, fixture: { visitors: 51 } },
  ),
  cap(
    'secrets.references',
    'Authorized account references',
    'Find saved account handles for a declared operation. Pass the chosen identifier as connection. No secret values are exposed.',
    obj({ capability: id }),
    many(obj({ id, name: str, account: str }), 32),
    { capability: 'calendar.events.read' },
    {
      restricted: true,
      simulation: true,
      fixture: [{ id: 'example', name: 'Example calendar', account: 'Preview' }],
    },
  ),
]
export const serviceIds = serviceContracts
  .filter(
    (c) =>
      c.id.startsWith('calendar.') ||
      c.id.startsWith('mail.') ||
      /^(contacts|messages|repositories|tasks)\./.test(c.id),
  )
  .map((c) => c.id)
