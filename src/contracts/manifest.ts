import type { Schema } from './schema'
import type { Contract } from './definition'
export type Intent = string | { id: string; version?: number; resources?: string[] }
export type Publication = {
  kind: 'action' | 'dataset'
  id: string
  version: number
  title: string
  description: string
  // Only explicitly projected rows submitted by the publisher are shareable.
  schema: Schema
  fields?: string[]
  writable?: boolean
  input?: Schema
  filter?: { field: string; parameter: string; op: '=' | 'contains' | 'prefix' }
  limit?: number
  aggregate?: { operation: 'count' | 'sum' | 'mean' | 'max' | 'min'; field?: string; groupBy?: string }
}
export type IntentManifest = {
  sdkVersion?: 2
  capabilities?: { required: Intent[]; optional: Intent[]; alternatives?: Intent[][] }
  pc?: { operations: import('./pc').PcOperation[] }
  gateway?: import('./surface').Surface
  publishes?: Publication[]
  background?: boolean
  automations?: { name: string; steps: string[] }[]
  settings?: Record<string, unknown>
  dependencies?: { id: string; version: number; optional?: boolean }[]
  collections?: Record<string, { version: number; schema: Schema; indexes?: string[] }>
}
export const intentId = (intent: Intent) => (typeof intent === 'string' ? intent : intent.id)
export function intents(m: IntentManifest) {
  return [
    ...(m.capabilities?.required || []),
    ...(m.capabilities?.optional || []),
    ...(m.capabilities?.alternatives || []).flat(),
  ]
}
export function declared(m: IntentManifest, def: Contract) {
  return (
    (def.access === 'private' && !def.restricted) ||
    intents(m).some(
      (it) => intentId(it) === def.id && (typeof it === 'string' || (it.version ?? 1) === def.version),
    )
  )
}
export function resources(m: IntentManifest, id: string) {
  const slot = intents(m).find((it) => intentId(it) === id)
  return typeof slot === 'object' ? slot.resources : undefined
}
