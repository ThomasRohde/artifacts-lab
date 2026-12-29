import type { Code } from '../contracts/errors'

// Written by the host. A guest cannot name a system issue or supply its copy.
export type ActivitySource =
  | 'capability'
  | 'permission'
  | 'studio'
  | 'queue'
  | 'gateway'
  | 'build'
  | 'flow'
  | 'app'
  | 'launch'
  | 'runtime'
  | 'host'
  | 'install'
  | 'archive'
  | 'report'
  | 'overflow'
export const reportReasons = ['sync', 'device', 'files', 'review'] as const
export type ReportReason = (typeof reportReasons)[number]
export const reportTitles: Record<ReportReason, string> = {
  sync: 'Sync incomplete',
  device: 'Check device',
  files: 'Check files',
  review: 'Review in app',
}
export type ActivityFacts = {
  source: ActivitySource
  capability?: string
  code?: Code
  // Fingerprint of the operation scope, never arguments or the user's file path.
  scope?: string
  selection?: string
  session?: string
  report?: ReportReason
  gateway?: 'hooks' | 'queue' | 'endpoint' | 'aggregate'
  delivered?: number
  repositories?: number
  flow?: string
  run?: string
  task?: string
  quiet?: boolean
  nested?: boolean
  preview?: boolean
  dispatched?: boolean
  stopped?: boolean
}
export const activityTypes = [
  'Applications',
  'Studio',
  'Automations',
  'Devices',
  'Files',
  'Connections',
  'Permissions',
  'AI',
  'System',
] as const
export const outcomes = [
  'Successful',
  'Cancelled',
  'Information',
  'Warning',
  'Failed',
  'Running',
] as const
export type ActivityType = (typeof activityTypes)[number]
export type Outcome = (typeof outcomes)[number]
export type IssueAction =
  | 'Open app'
  | 'Connections'
  | 'Permissions'
  | 'Open settings'
  | 'Review run'
  | 'View in Studio'
  | 'Review request'
  | 'Review queue'
  | 'Review Gateway'
  | 'Review'
  | 'Open Library'
  | 'Diagnostics'
export type Issue = {
  id: string
  appId?: string
  title: string
  impact: string
  next: string
  action: IssueAction
  severity: 'approval' | 'warning' | 'error'
  first: number
  at: number
  count: number
  seen: boolean
  type: ActivityType
  capability?: string
  code?: Code
  turn?: string
  session?: string
  flow?: string
  run?: string
  preview?: boolean
}
export type ActivityItem = {
  id: string
  appId?: string
  at: number
  title: string
  type: ActivityType
  outcome: Outcome
  capability?: string
  code?: Code
  flow?: string
  run?: string
  task?: string
  preview?: boolean
  count: number
  group?: string
  issueId?: string
  state?: 'open' | 'seen' | 'dismissed' | 'resolved' | 'watching'
}
export type ActivityQuery = {
  view: 'recent' | 'background' | 'diagnostics'
  search?: string
  appId?: string
  type?: ActivityType
  outcome?: Outcome
  since?: number
  until?: number
  group?: string
  page?: number
}
export type ActivityPage = { items: ActivityItem[]; more: boolean }
export type RunningAction = {
  id: string
  appId: string
  title: string
  at: number
}
export function leadingIssue(issues: Issue[], appId?: string) {
  return issues.find((x) => !appId || x.appId === appId)
}
export function issueLabel(issues: Issue[]) {
  const x = leadingIssue(issues)
  return x ? x.title + (issues.length > 1 ? ' · +' + (issues.length - 1) + ' more' : '') : ''
}

// A copy is intentionally smaller than the renderer's model. Never include a
// display name, host exception, permission payload, account, path or identifier.
export function diagnosticText(
  x: Pick<ActivityItem, 'at' | 'type' | 'capability' | 'code' | 'outcome' | 'preview' | 'title'>,
) {
  return [
    new Date(x.at).toISOString(),
    x.type,
    x.title,
    x.outcome,
    x.capability,
    x.code,
    x.preview && 'Preview',
  ]
    .filter(Boolean)
    .join(' · ')
}
