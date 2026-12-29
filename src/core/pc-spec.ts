import { z } from 'zod'
import { pcRuntimes, nativeName, type PcOperation, type PcPolicy } from '../contracts/pc'
import { checkSchema, type Schema } from '../contracts/schema'
import { intents, intentId } from '../contracts/manifest'
import { stop } from '../contracts/errors'
import type { Source } from '../shared/project'

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,71}$/)
const plain = z
  .string()
  .max(8192)
  .regex(/^[^\x00-\x1f\u202a-\u202e\u2066-\u2069]*$/u)
const name = z.string().regex(nativeName)
const arg = z.union([plain, z.object({ parameter: id }).strict()])
const schema = z.custom<Schema>((v) => {
  try {
    checkSchema(v)
    return v.type === 'object' && v.additionalProperties === false
  } catch {
    return false
  }
}, 'Use a closed object schema for PC input.')
const operation = z
  .object({
    id,
    purpose: plain.min(1).max(240),
    runtime: z.enum(pcRuntimes),
    file: name.optional(),
    executable: plain.min(1).max(2048).optional(),
    args: z.array(arg).max(128).optional(),
    workingDirectory: arg.optional(),
    access: z.enum(['read', 'change', 'remove']),
    elevated: z.boolean().optional(),
    background: z.boolean().optional(),
    alwaysReview: z.boolean().optional(),
    timeoutMs: z.number().int().min(100).max(1800000).optional(),
    inputSchema: schema.optional(),
  })
  .strict()
export const pcManifest = z.object({ operations: z.array(operation).min(1).max(48) }).strict()
export const nativeFiles = z.record(
  name,
  z
    .string()
    .min(1)
    .max(300000)
    .regex(/^[^\x00\u202a-\u202e\u2066-\u2069]+$/u),
)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const pcPolicy: z.ZodType<PcPolicy> = z
  .object({
    enabled: z.boolean().default(false),
    applications: z
      .array(
        z
          .object({
            app: z.string().uuid(),
            hash,
            operations: z.array(id).min(1).max(48),
            runtimes: z.array(z.enum(pcRuntimes)).min(1).max(5),
            executables: z.array(hash).min(1).max(48),
          })
          .strict(),
      )
      .max(80)
      .default([]),
    locations: z.array(plain).max(50).default([]),
    background: z.boolean().default(false),
    elevated: z.boolean().default(false),
    audit: z.enum(['minimal', 'summary']).default('summary'),
    retentionDays: z.number().int().min(1).max(90).default(7),
  })
  .strict()

export function checkPcSource({ manifest: m, native }: Source) {
  const ops = m.pc?.operations || [],
    keys = Object.keys(native || {}),
    ids = new Set(intents(m).map(intentId))
  const pc = Array.from(ids).some((k) => k.startsWith('pc.'))
  for (const cap of m.gateway?.capabilities || []) {
    if (cap.handler !== 'pc') continue
    const op = ops.find((o) => o.id === cap.operation)
    if (
      !op ||
      !op.background ||
      op.elevated ||
      op.access !== 'read' ||
      op.inputSchema?.required?.length ||
      op.args?.some((a) => typeof a !== 'string') ||
      typeof op.workingDirectory === 'object'
    )
      stop(
        'INVALID',
        'Only a fixed, non-elevated background read with no client arguments can be a PC action.',
      )
  }
  if (!pc && !keys.length && !ops.length) return
  if (m.sdkVersion !== 2 || !!ops.length !== ids.has('pc.execute') || (keys.length && !ops.length))
    stop('INVALID', 'Use SDK 2, declare pc.execute and include its named operations.')
  if (new Set(ops.map((o) => o.id)).size !== ops.length)
    stop('INVALID', 'PC operation IDs must be unique.')
  if (
    keys.length > 36 ||
    new Set(keys.map((k) => k.toLowerCase())).size !== keys.length ||
    JSON.stringify(native || {}).length > 600000
  )
    stop('LIMIT', 'Check native file names and sizes. Use up to 36 unique files totalling 600 KB.')
  for (const op of ops) {
    if (op.runtime === 'executable') {
      if (!op.executable || op.file) stop('INVALID', 'Provide the Windows executable for ' + op.id)
    } else if (
      !op.file ||
      !native ||
      !Object.hasOwn(native, op.file) ||
      op.executable ||
      op.args?.length ||
      !entry(op)
    )
      stop(
        'INVALID',
        'Include a matching source file for ' +
          op.id +
          '. Pass JSON parameters to scripts instead of command strings.',
      )
    if (op.background && (!m.background || op.elevated || op.access === 'remove'))
      stop('INVALID', 'Review background access for ' + op.id)
  }
}
function entry(o: PcOperation) {
  return (
    o.runtime === 'python' ? /\.py$/i : o.runtime === 'node' ? /\.(?:mjs|js|cjs)$/i : /\.ps1$/i
  ).test(o.file!)
}
