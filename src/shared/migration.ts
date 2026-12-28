import type { Manifest, Source } from './project'
/** A protected checkpoint. Content lives in the same profile's content-addressed store. */
export type Upgrade = {
  at: number
  source: string
  draft?: string
  installed?: { hash: string; version: number; manifest: Manifest; at: number }
  data: string
  keys: number
  preview: string
  previewKeys: number
  grants: number
  shares: number
  jobs: number
  accepted?: number
  reviewed?: string
}
export type MigrationPlan = {
  source: Source
  changes: string[]
  review: string[]
  checks: string[]
  counts: { changes: number; review: number }
}
