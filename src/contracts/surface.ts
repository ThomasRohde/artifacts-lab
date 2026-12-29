import { z } from 'zod'
import { safeKey, checkSchema, obj, many, s, int, num, bool, one, maybe, type Schema } from './schema'

// The gateway is an additive SDK 2 contract. Handlers are data, never evaluated code.
const identifier = z.string().regex(/^[a-zA-Z][a-zA-Z0-9._-]{0,47}$/)
const caption = (n: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u)
export const events = [
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PermissionRequest',
  'SubagentStart',
  'SubagentStop',
  'Stop',
  'Interrupt',
  'PreCompact',
  'PostCompact',
  'PreModelRequest',
  'PostModelRequest',
] as const
export const developmentSchema = obj({
  agent: one('Codex', 'Claude Code', 'Copilot', 'Antigravity', 'Build'),
  phase: one(...events, 'Build', 'Test'),
  'session?': s(64, 1),
  'parent?': s(64, 1),
  'turn?': s(64, 1),
  'operation?': s(64, 1),
  'tool?': s(90, 1),
  'category?': s(40, 1),
  'outcome?': one('success', 'failure', 'cancelled', 'unknown'),
  'durationMs?': int(0, 86400000),
  'exitCode?': int(-2147483648, 2147483647),
  'files?': int(0, 100000),
  'references?': many(s(100), 8),
  'tokens?': int(),
  'tests?': int(),
  'failedTests?': int(),
  'evidence?': one('Exit code', 'Test summary', 'Tool result', 'Patch receipt', 'Build receipt'),
})
function closed(schema: Schema): boolean {
  if (schema.type === 'object')
    return schema.additionalProperties === false && Object.values(schema.properties || {}).every(closed)
  if (schema.type === 'array') return !!schema.items && closed(schema.items)
  return !!schema.type
}
const schema = z.custom<Schema>((v) => {
  try {
    checkSchema(v)
    return v.type === 'object' && closed(v)
  } catch {
    return false
  }
}, 'Declare a closed JSON object schema. Use additionalProperties: false for each object.')
const condition = z
  .object({ field: identifier, equals: z.union([z.string().max(120), z.number(), z.boolean()]) })
  .strict()
const capability = z
  .object({
    name: identifier,
    version: z.number().int().min(1).max(9999),
    title: caption(90),
    description: caption(280),
    kind: z.enum(['query', 'resource', 'event', 'action', 'topic']),
    sensitivity: z.enum(['private', 'sensitive']).default('private'),
    discoverable: z.boolean().default(true),
    inputSchema: schema.optional(),
    preset: z.literal('development').optional(),
    on: z.literal('repository.removed').optional(),
    handler: z.enum([
      'append',
      'upsert',
      'list',
      'summary',
      'groups',
      'latest',
      'distribution',
      'report',
      'health',
      'test',
      'publish',
      'pc',
    ]),
    operation: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_.-]{0,71}$/)
      .optional(),
    resultSchema: schema.optional(),
    source: identifier.optional(),
    key: identifier.optional(),
    groupBy: identifier.optional(),
    findBy: z
      .array(
        z
          .object({
            field: identifier,
            parameter: identifier,
            type: z.enum(['string', 'number', 'integer', 'boolean']),
          })
          .strict(),
      )
      .min(1)
      .max(8)
      .optional(),
    where: z.array(condition).max(8).optional(),
    notify: z
      .array(
        z
          .object({
            topic: identifier,
            when: z.array(condition).max(5).optional(),
            threshold: z.number().int().min(1).max(100000).optional(),
          })
          .strict(),
      )
      .max(6)
      .optional(),
  })
  .strict()
export const surface = z
  .object({
    version: z.literal(1),
    background: z.boolean().default(false),
    retentionDays: z.number().int().min(1).max(365).default(30),
    maxEvents: z.number().int().min(10).max(200000).default(100000),
    capabilities: z.array(capability).min(1).max(48),
  })
  .strict()
  .superRefine((v, ctx) => {
    const known = new Map(v.capabilities.map((c) => [c.name, c]))
    const bad = (message: string) => ctx.addIssue({ code: 'custom', message })
    if (known.size !== v.capabilities.length) bad('Each Gateway name must be unique.')
    for (const c of v.capabilities) {
      const source = c.source ? known.get(c.source) : undefined
      const schema = inputOf(source || c)
      const f = (field: string) =>
        Object.hasOwn(schema.properties || {}, field) && /^[A-Za-z][A-Za-z0-9_]*$/.test(field)
      const check = (ok: boolean) => {
        if (!ok) bad('Check the ' + c.kind + ' handler and fields for ' + c.name + '.')
      }
      const store = ['append', 'upsert'].includes(c.handler)
      const read = ['list', 'latest', 'summary', 'groups', 'distribution'].includes(c.handler)
      check(
        {
          query: read || c.handler === 'health',
          resource: read,
          event: c.handler === 'append',
          action: store || c.handler === 'test' || c.handler === 'report' || c.handler === 'pc',
          topic: c.handler === 'publish',
        }[c.kind],
      )
      check(store || c.kind === 'topic' ? !!c.inputSchema !== !!c.preset : !c.inputSchema && !c.preset)
      check(
        c.handler === 'pc'
          ? !!c.operation && !!c.resultSchema && c.sensitivity === 'sensitive' && v.background
          : !c.operation && !c.resultSchema,
      )
      check(!c.preset || c.kind === 'event')
      check(
        !c.on ||
          (c.kind === 'topic' &&
            c.inputSchema?.properties?.repository?.type === 'string' &&
            Object.keys(c.inputSchema.properties).length === 1),
      )
      check(
        read || c.handler === 'report'
          ? !!source && ['append', 'upsert'].includes(source.handler)
          : !c.source,
      )
      check(c.handler === 'groups' ? !!c.groupBy && fieldAllowed(c.groupBy, f) : !c.groupBy)
      check(
        c.handler === 'upsert'
          ? !!c.key &&
              f(c.key) &&
              !!schema.required?.includes(c.key) &&
              schema.properties![c.key].type === 'string'
          : !c.key,
      )
      if (c.findBy) {
        check(
          ((c.kind === 'query' && read) || c.handler === 'report') &&
            new Set(c.findBy.map((p) => p.parameter)).size === c.findBy.length,
        )
        for (const p of c.findBy)
          check(
            f(p.field) &&
              schema.properties?.[p.field]?.type === p.type &&
              safeKey(p.parameter) &&
              !Object.hasOwn(readSchema.properties!, p.parameter),
          )
      }
      check(!c.where || (read && c.where.every((rule) => f(rule.field))))
      check(
        !c.notify ||
          (store &&
            c.notify.every((n) => {
              const dest = known.get(n.topic)
              return (
                !!dest &&
                dest.kind === 'topic' &&
                isChange(inputOf(dest)) &&
                (!n.when || n.when.every((rule) => f(rule.field)))
              )
            })),
      )
    }
  })
function fieldAllowed(field: string, test: (s: string) => boolean) {
  return ['repository', 'session', 'day', 'hour', 'interval'].includes(field) || test(field)
}
export type Surface = z.infer<typeof surface>
export type Capability = z.infer<typeof capability>
function isChange(s: Schema) {
  const p = s.properties
  return (
    s.type === 'object' &&
    s.additionalProperties === false &&
    p != null &&
    Object.keys(p).length === 2 &&
    p.source?.type === 'string' &&
    p.sequence?.type === 'integer' &&
    (p.source.maxLength ?? 48) >= 48 &&
    (p.source.minLength ?? 0) <= 1 &&
    (p.sequence.minimum ?? 0) <= 1 &&
    (p.sequence.maximum ?? Number.MAX_SAFE_INTEGER) >= Number.MAX_SAFE_INTEGER &&
    !p.source.enum &&
    !p.sequence.enum &&
    s.required?.length === 2 &&
    s.required.includes('source') &&
    s.required.includes('sequence')
  )
}
export const changeSchema = obj({ source: s(48), sequence: int() })
const filters = {
  'bucketMs?': int(1000, 2678400000),
  'from?': int(),
  'to?': int(),
  'repository?': s(100, 1),
  'session?': s(64, 1),
  'tool?': s(90, 1),
  'agent?': s(40, 1),
  'category?': s(40, 1),
  'phase?': s(40, 1),
  'outcome?': s(30, 1),
  'minDuration?': int(),
  'before?': int(),
  'after?': int(),
  'limit?': int(1, 500),
  'search?': s(90, 1),
}
export const readSchema = obj(filters)
export function inputOf(c: Capability): Schema {
  if (c.preset === 'development') return developmentSchema
  if (c.inputSchema) return c.inputSchema
  if (c.kind === 'resource' || ['health', 'test', 'pc'].includes(c.handler)) return obj()
  if (c.findBy) {
    const types = {
      string: s(4096),
      number: num(),
      integer: int(Number.MIN_SAFE_INTEGER),
      boolean: bool,
    }
    return obj({ ...filters, ...Object.fromEntries(c.findBy.map((p) => [p.parameter, types[p.type]])) })
  }
  return readSchema
}
export const receiptSchema = obj({ id: s(100), sequence: int(), duplicate: bool, receivedAt: int() })
const summaryFields = {
  count: int(),
  first: maybe(int()),
  last: maybe(int()),
  repositories: int(),
  sessions: int(),
  success: int(),
  failure: int(),
  measured: int(),
  averageMs: maybe(num()),
  maxMs: maybe(int()),
  tools: int(),
}
const measurements = {
  commands: int(),
  patches: int(),
  mcp: int(),
  files: maybe(int()),
  tests: maybe(int()),
  failedTests: maybe(int()),
  tokens: maybe(int()),
  opened: maybe(int()),
  ended: maybe(int()),
  stopped: maybe(int()),
  repository: maybe(s(100)),
  agent: maybe(s(90)),
}
export const healthSchema = obj({
  integrations: many(
    obj({ id: s(100), name: s(128), type: s(50), last: maybe(int()), status: s(80) }),
    100,
  ),
})
export function envelope(data: Schema) {
  return obj({
    sequence: int(),
    id: s(100),
    at: int(),
    receivedAt: int(),
    source: s(128),
    app: s(100),
    name: s(48),
    version: int(),
    repository: maybe(s(100)),
    session: maybe(s(64)),
    correlation: s(100),
    cause: maybe(s(100)),
    data,
  })
}
export function outputOf(c: Capability, surface: Surface): Schema {
  if (c.handler === 'pc') return c.resultSchema!
  if (c.handler === 'health' || c.handler === 'test') return healthSchema
  const series = surface.capabilities.find((x) => x.name === c.source)
  const metrics = series?.preset ? { ...summaryFields, ...measurements } : summaryFields
  if (c.handler === 'distribution')
    return obj({ measured: int(), p50: maybe(int()), p95: maybe(int()), p99: maybe(int()) })
  if (c.handler === 'summary') return obj(metrics)
  if (c.handler === 'report') return obj({ ...metrics, generatedAt: int(), id: s(100) })
  if (c.handler === 'groups') return obj({ groups: many(obj({ key: s(512), ...metrics }), 500) })
  if (c.handler === 'list' || c.handler === 'latest') {
    const source = surface.capabilities.find((x) => x.name === c.source)!
    return obj({ items: many(envelope(inputOf(source)), 500), next: maybe(int()) })
  }
  if (c.kind === 'topic') return envelope(inputOf(c))
  return receiptSchema
}
export function description(c: Capability, v: Surface) {
  return {
    name: c.name,
    version: c.version,
    title: c.title,
    description: c.description,
    kind: c.kind,
    sensitivity: c.sensitivity,
    ...(c.handler === 'pc' ? { nativeOperation: c.operation } : {}),
    readOnly: ['query', 'resource', 'topic'].includes(c.kind),
    background: v.background,
    inputSchema: inputOf(c),
    outputSchema: outputOf(c, v),
  }
}
