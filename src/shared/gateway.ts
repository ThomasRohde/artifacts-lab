import { z } from 'zod'
import type { DesktopGateway } from '../desktop/gateway'
const key = z.string().min(1).max(100)
const id = z.string().regex(/^[a-f0-9]{32}$/)
const days = z.number().int().min(1).max(365)
export const integration = z
  .object({
    command: z.enum([
      'connect',
      'test',
      'pause',
      'resume',
      'repair',
      'remove',
      'exclude',
      'retention',
      'clear',
      'export',
    ]),
    name: key.optional(),
    agent: z.enum(['Codex', 'Claude Code', 'Copilot', 'Antigravity']).optional(),
    repository: id.optional(),
    days: days.optional(),
    tools: z.array(z.string().min(1).max(90)).max(40).optional(),
    session: z.string().min(1).max(64).optional(),
    sequence: z.number().int().positive().optional(),
    before: z.number().int().positive().optional(),
    files: z.boolean().optional(),
    deleteHistory: z.boolean().optional(),
  })
  .strict()
export const management = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('settings'),
      enabled: z.boolean().optional(),
      http: z.boolean().optional(),
      wake: z.boolean().optional(),
      retention: days.optional(),
    })
    .strict(),
  z.object({ op: z.literal('integration'), app: key, request: integration }).strict(),
  z
    .object({
      op: z.literal('approve'),
      type: z.enum(['mcp', 'http', 'cli']),
      label: z
        .string()
        .trim()
        .min(1)
        .max(64)
        .regex(/^[^\x00-\x1f\u202a-\u202e\u2066-\u2069]+$/),
      app: key,
      revision: z.string().length(64),
      grants: z
        .array(z.object({ name: key, mode: z.enum(['always', 'ask']) }).strict())
        .min(1)
        .max(48),
      repository: id.optional(),
      hours: z.number().int().positive().max(8760).optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('access'),
      client: id,
      name: key,
      mode: z.enum(['always', 'ask', 'deny']),
      revision: z.string().length(64),
    })
    .strict(),
  z.object({ op: z.literal('revoke'), client: id }).strict(),
  z.object({ op: z.literal('yolo'), client: id, on: z.boolean() }).strict(),
  z.object({ op: z.literal('plugin'), client: id }).strict(),
  z.object({ op: z.literal('discard'), client: id }).strict(),
  z.object({ op: z.literal('default'), client: id }).strict(),
])
export type Integration = z.infer<typeof integration>
export type Management = z.infer<typeof management>
export type GatewayState = ReturnType<DesktopGateway['status']>
export type Managed = {
  message: string
  client?: string
  repository?: string
  cancelled?: boolean
  path?: string
  removed?: number
  verified?: boolean
}
