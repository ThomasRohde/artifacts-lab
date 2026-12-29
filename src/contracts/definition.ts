import type { Schema } from './schema'
import { validate, safeJSON, toType } from './schema'
import { recovery } from './errors'
import type { Switch } from '../shared/profile'
export const domains = [
  'Intelligence',
  'Productivity',
  'Files and documents',
  'This computer',
  'Online services',
  'Connected devices',
  'Application data',
  'My applications',
  'Automation',
] as const
export type Domain = (typeof domains)[number]
export const areas: Record<string, Domain> = Object.fromEntries(
  Object.entries({
    Intelligence: 'ai',
    Productivity: 'calendar mail contacts tasks messages',
    'Files and documents': 'files documents',
    'This computer': 'pc app window ui notifications system clipboard shell media audio',
    'Online services': 'web services repositories',
    'Connected devices': 'devices',
    'Application data': 'settings data cache search secrets',
    'My applications':
      'capabilities connections permissions diagnostics testing apps datasets actions gateway',
    Automation: 'events automations schedule background',
  }).flatMap(([domain, keys]) => keys.split(' ').map((k) => [k, domain as Domain])),
)
export type Access = 'private' | 'everyday' | 'review' | 'choose' | 'publish'
export type Effect = 'read' | 'local' | 'transfer' | 'external' | 'destructive'
export type Billing = 'none' | 'route' | 'metered'
// Explicit host-reviewed inputs. A future adapter gets no delegation rights by default.
const taskInputs = new Set([
  'data.get',
  'data.query',
  'data.aggregate',
  'settings.get',
  'search.text',
  'search.semantic',
  'documents.extract',
  'calendar.events.read',
  'mail.messages.search',
  'mail.messages.read',
  'contacts.search',
  'tasks.list',
  'messages.search',
  'repositories.issues.read',
  'system.resources.read',
  'ai.usage.read',
  'ai.usage.history',
  'datasets.read',
  'actions.invoke',
])
export type Options = {
  path?: string
  version?: number
  access?: Access
  effect?: Effect
  sensitivity?: 'public' | 'private' | 'account' | 'sensitive'
  billing?: Billing
  implementations?: string[]
  authentication?: string
  scope?: string
  policy?: Switch
  stream?: boolean
  background?: boolean
  offline?: boolean
  event?: string
  limits?: string
  fixture?: unknown
  positional?: string[]
  generic?: boolean
  personal?: boolean
  simulation?: boolean
  restricted?: boolean
}
export function define(
  id: string,
  name: string,
  description: string,
  input: Schema,
  output: Schema,
  example: Record<string, unknown>,
  config: Options = {},
) {
  const domain = areas[id.split('.')[0]],
    access = config.access ?? 'private',
    effect = config.effect ?? 'read'
  const path = config.path || id
  if (!domain || !/^([a-z]\w*\.)+[a-z]\w*$/.test(path)) throw Error('Invalid contract ' + id)
  const def = {
    id,
    domain,
    name,
    description,
    input,
    output,
    example,
    access,
    effect,
    path,
    version: config.version || 1,
    sensitivity: config.sensitivity ?? (access === 'private' ? 'private' : 'sensitive'),
    billing: config.billing ?? 'none',
    implementations: config.implementations || ['Lab'],
    authentication: config.authentication || 'Local profile',
    scope: config.scope || 'This app',
    policy: config.policy,
    stream: !!config.stream,
    taskInput:
      taskInputs.has(id) &&
      effect === 'read' &&
      (config.billing ?? 'none') === 'none' &&
      access !== 'choose',
    simulation: !!config.simulation,
    cancellable: true,
    background: !!config.background,
    offline: config.offline ?? !['transfer', 'external'].includes(effect),
    modes: ['installed', 'simulation', ...(config.background ? ['background'] : [])],
    event: config.event,
    errors: Object.keys(recovery),
    limits: config.limits || '150 bridge calls/second per window. 1 MB JSON per request.',
    fixture: config.fixture,
    positional: config.positional,
    generic: !!config.generic,
    personal: !!config.personal,
    restricted: !!config.restricted,
    preview:
      access === 'private' && !config.restricted && !config.simulation
        ? 'Isolated app state'
        : 'Simulated unless explicitly reviewed',
  }
  return def
}
export type Contract = ReturnType<typeof define>
export function indexContracts(contracts: Contract[]) {
  const seen = new Set<string>(),
    lookup = new Map<string, Contract>()
  for (const c of contracts) {
    if (
      lookup.has(c.id) ||
      seen.has(c.path) ||
      [...seen].some((p) => c.path.startsWith(p + '.') || p.startsWith(c.path + '.'))
    )
      throw Error('Duplicate contract ' + c.id)
    validate(c.input, c.example, c.id)
    if (c.fixture !== undefined) {
      safeJSON(c.fixture, 4500000)
      validate(c.output, c.fixture, c.id + ' result')
    }
    for (const field of c.positional || [])
      if (!Object.hasOwn(c.input.properties || {}, field)) throw Error('Invalid argument ' + field)
    seen.add(c.path)
    lookup.set(c.id, c)
  }
  return lookup
}
export function exampleCode(c: Contract) {
  const args = c.positional
    ? c.positional.map((k) => JSON.stringify(c.example[k])).join(', ')
    : Object.keys(c.example).length
      ? JSON.stringify(c.example)
      : ''
  return 'await lab.' + c.path + '(' + args + ')'
}
export function signature(c: Contract) {
  const params = c.positional
    ? c.positional.map(
        (k) => k + (c.input.required?.includes(k) ? '' : '?') + ': ' + toType(c.input.properties![k]),
      )
    : Object.keys(c.input.properties || {}).length
      ? ['input' + (c.input.required?.length ? '' : '?') + ': ' + toType(c.input)]
      : []
  params.push('options?: LabOptions')
  return (
    (c.generic ? '<T = unknown>' : '') +
    '(' +
    params.join(', ') +
    '): Promise<' +
    (c.generic ? (c.output.anyOf ? 'T | null' : 'T') : toType(c.output)) +
    '>'
  )
}
