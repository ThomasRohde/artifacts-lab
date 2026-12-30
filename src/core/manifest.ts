import { pcManifest } from './pc-spec'
import { surface } from '../contracts/surface'
import { z } from 'zod'
import { catalogue } from '../contracts/catalog'
import { checkSchema, safeJSON, type Schema } from '../contracts/schema'
import { intentId, intents } from '../contracts/manifest'
import type { Manifest } from '../shared/project'
import { stop } from '../contracts/errors'
const name = z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,89}$/)
const label = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[^\p{Cc}]+$/u)
const version = z.number().int().min(1).max(10000)
const schema = z.custom<Schema>((v) => {
  try {
    checkSchema(v)
    return true
  } catch {
    return false
  }
}, 'Use a supported JSON schema.')
const intent = z.union([
  name,
  z
    .object({
      id: name,
      version: version.optional(),
      resources: z.array(label).min(1).max(32).optional(),
    })
    .strict(),
])
const publication = z
  .object({
    kind: z.enum(['action', 'dataset']),
    id: name,
    version,
    title: label,
    description: z.string().min(1).max(256),
    schema,
    fields: z.array(name).min(1).max(40).optional(),
    writable: z.boolean().optional(),
    input: schema.optional(),
    filter: z
      .object({ field: name, parameter: name, op: z.enum(['=', 'contains', 'prefix']) })
      .strict()
      .optional(),
    limit: z.number().int().min(1).max(500).optional(),
    aggregate: z
      .object({
        operation: z.enum(['count', 'sum', 'mean', 'max', 'min']),
        field: name.optional(),
        groupBy: name.optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
export const manifestFields = {
  sdkVersion: z.literal(2).optional(),
  interactions: z
    .array(
      z.union([
        z.object({ click: label, expect: label }).strict(),
        z.object({ fill: label, value: z.string().max(512), expect: label }).strict(),
      ]),
    )
    .max(8)
    .optional(),
  capabilities: z
    .object({
      required: z.array(intent).max(160).default([]),
      optional: z.array(intent).max(160).default([]),
      alternatives: z.array(z.array(intent).min(2).max(10)).max(32).optional(),
    })
    .strict()
    .optional(),
  gateway: surface.optional(),
  pc: pcManifest.optional(),
  publishes: z.array(publication).max(30).optional(),
  background: z.boolean().optional(),
  automations: z
    .array(z.object({ name: label, steps: z.array(name).max(32) }).strict())
    .max(24)
    .optional(),
  settings: z.record(name, z.unknown()).optional(),
  dependencies: z
    .array(z.object({ id: name, version, optional: z.boolean().optional() }).strict())
    .max(40)
    .optional(),
  collections: z
    .record(name, z.object({ version, schema, indexes: z.array(name).max(8).optional() }).strict())
    .optional(),
}
export function validateManifest(m: Manifest) {
  if (m.sdkVersion !== 2) stop('VERSION', 'Review and migrate this 1.x app in Studio before running it.')
  safeJSON(JSON.parse(JSON.stringify(m)), 100000)
  const seen = new Set<string>()
  for (const spec of intents(m)) {
    const id = intentId(spec),
      def = catalogue.get(id)
    if (!def)
      stop('UNSUPPORTED', 'Unknown capability ' + id + '. See the Explorer for supported operations.')
    if (typeof spec === 'object' && (spec.version ?? 1) !== def.version)
      stop('VERSION', 'Unsupported contract for ' + id + '. Use version ' + def.version + '.')
    if (seen.has(id)) stop('INVALID', 'List ' + id + ' only once.')
    seen.add(id)
  }
  for (const job of m.automations || []) {
    if (!m.background || job.steps.some((id) => !catalogue.get(id)?.background))
      stop('INVALID', 'Choose supported steps and declare background execution for ' + job.name + '.')
  }
  if (Object.keys(m.collections || {}).length > 32) stop('LIMIT')
  for (const entry of Object.values(m.collections || {})) {
    if (
      entry.schema.type !== 'object' ||
      entry.indexes?.some((f) => !Object.hasOwn(entry.schema.properties || {}, f))
    )
      stop('INVALID', 'An index must name a declared record field.')
  }
  const ids = new Set<string>()
  for (const pub of m.publishes || []) {
    if (ids.has(pub.id)) stop('INVALID', 'Duplicate publication ' + pub.id)
    ids.add(pub.id)
    const fields = Object.keys(pub.schema.properties || {})
    if (
      pub.schema.type !== 'object' ||
      pub.schema.additionalProperties !== false ||
      !fields.length ||
      pub.fields?.some((k) => !fields.includes(k))
    )
      stop('INVALID', 'Publish named fields with a closed object schema.')
    if (
      (pub.kind === 'dataset' && (pub.input || pub.filter || pub.aggregate)) ||
      (pub.kind === 'action' && pub.writable)
    )
      stop('INVALID', 'Only actions take parameters. Only datasets accept writes.')
    const visible = pub.fields || fields
    if (
      pub.filter &&
      (!visible.includes(pub.filter.field) ||
        !Object.hasOwn(pub.input?.properties || {}, pub.filter.parameter))
    )
      stop('INVALID', 'Check the input and result fields in ' + pub.id + '.')
    if (
      pub.aggregate &&
      ((pub.aggregate.operation !== 'count' && !visible.includes(pub.aggregate.field || '')) ||
        (pub.aggregate.groupBy && !visible.includes(pub.aggregate.groupBy)))
    )
      stop('INVALID', 'Use published fields for aggregation.')
  }
}
