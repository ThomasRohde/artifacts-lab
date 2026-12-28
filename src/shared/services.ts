import type { Schema } from '../contracts/schema'
export type ImportedService = { id: string; name: string; at: number; counts: Record<string, number> }
export type SnapshotData = {
  events?: Array<Record<string, unknown>>
  messages?: Array<Record<string, unknown>>
  tasks?: Array<Record<string, unknown>>
  contacts?: Array<Record<string, unknown>>
}
export type MappingSpec = {
  title: string
  description: string
  type: 'device' | 'service'
  server: string
  operation: string
  reading?: boolean
  input: Schema
  output: Schema
}
export type Mapping = MappingSpec & { id: string; at: number; fingerprint: string }
export type ServiceState = {
  imports: ImportedService[]
  mappings: Array<Mapping & { available: boolean }>
  github?: string
  cli?: boolean
  gog?: boolean
  google?: GoogleAccount[]
}

export type GoogleAccount = { id: string; label: string; permissions: string[] }
export type ServiceChange =
  | { type: 'map'; spec: MappingSpec }
  | { type: 'import' }
  | { type: 'remove'; id: string }
  | { type: 'github' | 'google'; on: boolean }
