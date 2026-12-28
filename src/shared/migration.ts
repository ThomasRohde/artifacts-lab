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
  restored?: boolean
}
export type MigrationPlan = {
  source: Source
  changes: string[]
  review: string[]
  checks: string[]
  counts: { changes: number; review: number }
}

// Opening a known-good private app may prepare an isolated preview. Never
// silently publish it, reactivate grants or jobs, or redo a deliberate rollback.
export function automaticPreview(
  p: import('./types').Project,
  plan: MigrationPlan,
  profile: import('./profile').Profile,
) {
  const u = p.upgrade
  const m = plan.source.manifest
  return (
    profile === 'Personal' &&
    !!u &&
    !u.accepted &&
    !u.restored &&
    !p.active &&
    !p.archived &&
    !p.failed &&
    !p.handover &&
    !p.queue.length &&
    p.draftHash === u.source &&
    u.installed?.hash === u.source &&
    p.installed?.hash === u.source &&
    !plan.review.length &&
    !plan.checks.length &&
    m.sdkVersion === 2 &&
    m.dataVersion === p.installed.manifest.dataVersion &&
    !!m.capabilities &&
    !m.capabilities.required.length &&
    !m.capabilities.optional.length &&
    !m.publishes?.length &&
    !m.background &&
    !m.automations?.length
  )
}

// Only a previously installed, private app can take the explicit Update & open path.
// Apps that had external access, jobs or shared data still go through Studio.
export function privateUpdate(
  p: import('./types').Project,
  plan: MigrationPlan,
  profile: import('./profile').Profile,
) {
  const u = p.upgrade
  return (
    automaticPreview(p, plan, profile) &&
    !!u &&
    !u.grants &&
    !u.jobs &&
    !u.shares &&
    !plan.counts.review &&
    !plan.source.manifest.dependencies?.length &&
    p.installed?.manifest.sdkVersion !== 2 &&
    p.installed?.version === u.installed?.version &&
    plan.source.manifest.name === p.installed?.manifest.name
  )
}
