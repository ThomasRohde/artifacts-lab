import type { Trial, TrialResult } from './explore'
import type { ServiceChange, ServiceState } from './services'
import type { RuntimeTask, Credential, CredentialChange } from './credentials'
import type { Flow, Execution, Recipe, Control } from './workflow'
import type { Source, Manifest, JobPlan } from './project'
import type { Provider, Agent, AgentSettings, Attachment, KeyRecord, Billing } from './agent'
import type { Policy, Switch } from './profile'

export type Media = { name: string; mime: string; hash: string }
export type Selection = { path: string; tag: string; text: string }
export type RequestDraft = { text: string; media: Media[]; selection?: Selection }
export type RequestItem = RequestDraft & { id: string; route?: AgentSettings }
export type ConversationEvent = { title: string; detail?: string; error?: boolean; time: number }
// Conversations share one app and source tree. Only the active session is materialized
// on Project. Legacy messages belong to the initial session (the project ID).
export type StudioSession = {
  id: string
  appId: string
  at: number
  input: RequestDraft
  queue: RequestItem[]
  settings: AgentSettings
}
export type SessionInfo = {
  id: string
  at: number
  title: string
  provider: Provider
  queued: number
  draft: boolean
  count: number
  latestFailure?: string
}
export type SessionRef = { id: string; session?: string }
export type SessionChange = { id: string; from: string } & (
  { action: 'new'; account?: string; restore?: string } | { action: 'resume'; session: string }
)
export type Message = {
  sessionId?: string
  id: string
  appId: string
  at: number
  provider: Provider
  billing?: Billing
  model?: string
  request: RequestItem
  response: string
  finished?: number
  stage: 'running' | 'complete' | 'failure' | 'stopped' | 'handover'
  events: ConversationEvent[]
  context?: { tokens: number; limit?: number }
  changed?: string[]
  before?: Media
  after?: Media
  hash?: string
  review?: boolean
}
export type Project = {
  sessionId?: string
  sessionAt?: number
  upgrade?: import('./migration').Upgrade
  id: string
  created: number
  modified: number
  goal: string
  origin?: 'studio' | 'import'
  access?: 'everyday' | 'ask'
  askFor?: string[]
  pcDisabled?: boolean
  manifest: Manifest
  settings: AgentSettings
  runtime?: AgentSettings
  draftHash?: string
  failed?: string
  installed?: { hash: string; version: number; manifest: Manifest; at: number }
  pinned: boolean
  desktop?: boolean
  rememberWindow?: boolean
  handover?: AgentSettings
  queue: RequestItem[]
  paused: boolean
  active?: string
  previewAt?: number
  archived?: boolean
  input: RequestDraft
  lastSelection?: Selection
}
export type Version = {
  id: string
  appId: string
  at: number
  label: string
  hash: string
  kind: 'auto' | 'manual' | 'release'
  data?: string
  version?: number
  schema: number
}
export type Job = JobPlan & {
  id: string
  appId: string
  enabled: boolean
  next: number
  scheduleOnce?: boolean
  blocked?: string
  last?: number
  error?: string
  busy?: boolean
}
export type PcRecord = {
  app: string
  at: number
  duration: number
  operation: string
  runtime: string
  outcome: string
  context: string
  elevated: boolean
}
export type Grant = {
  pc?: {
    client?: { registration: string; capability: string }
    operation: string
    runtime: string
    digest: string
    hash: string
    parameters: string
    scope?: string
    elevated: boolean
  }
  workflow?: string
  connection?: string
  capability?: string
  resource?: string
  background?: boolean
  metered?: boolean
  id: string
  appId: string
  action: string
  at: number
  service?: string
  automatic?: boolean
  binding?: string
}
export type Share = { id: string; owner: string; target: string; key: string; write: boolean }
export type Choice = 'allow' | 'once' | 'deny' | 'yolo' | 'allowMetered'
export type Approval = {
  pc?: import('../contracts/pc').PcReview
  workflow?: string
  binding?: string
  capability?: string
  connection?: string
  resource?: string
  background?: boolean
  windowId?: number
  yolo?: boolean
  metered?: boolean
  summary?: string
  mayWrite?: boolean
  service?: string

  id: string
  appId: string
  action: string
  detail: string
  job?: string
  preview: boolean
  time: number
  onceOnly: boolean
}
export type Server = {
  id: string
  name: string
  command: string
  args: string[]
  error?: string
  enabled: boolean
}
export type Tool = {
  server: string
  tool: string
  description: string
  inputSchema: object
  service?: string
  label?: string
  source?: 'built-in' | 'codex' | 'local'
  readOnly?: boolean
}
export type Activity = {
  id: string
  appId?: string
  at: number
  title: string
  detail: string
  kind: 'done' | 'error' | 'running' | 'info'
  facts?: import('./activity').ActivityFacts
  job?: string
  turn?: string
}
export type Retention = { historyDays: 30 | 60 | 90 | 365; previewDays: 7 | 14 | 30 | 90 }
export const defaults: Retention = { historyDays: 30, previewDays: 7 }
export type UpdateState = {
  status: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'starting' | 'error'
  version?: string
  percent?: number
  error?: string
}
export type Settings = {
  recovery?: 'stop' | 'ask'
  autoUpdates?: boolean
  updateCheckedAt?: number
  updatePending?: string
  limits?: Partial<Record<Switch, boolean>>
  retention?: Retention
  theme: 'System' | 'Light' | 'Dark'
  runtime?: AgentSettings
  preferred: Provider
  developmentModels?: Partial<Record<Provider, string>>
  notifications: boolean
  browserAlerts?: boolean
  desktop: boolean
}
export type Snapshot = {
  services: ServiceState
  credentials: Credential[]
  tasks: Pick<RuntimeTask, 'id' | 'at' | 'appId' | 'end' | 'status' | 'calls' | 'images'>[]
  publications: Array<{
    owner: string
    app: string
    id: string
    kind: 'action' | 'dataset'
    title: string
    description: string
    version: number
    fields: string[]
    writable: boolean
    consumers: string[]
    updated?: number
    revision?: number
  }>
  distribution: 'npm' | 'github' | 'local'
  update?: UpdateState
  policy: Policy
  settings: Settings
  theme: 'light' | 'dark'
  projects: Project[]
  agents: Agent[]
  key?: KeyRecord
  discovering: boolean
  localCopilot?: { path?: string; remembered: boolean }
  tools: Tool[]
  servers: Server[]
  grants: Grant[]
  capabilities: Array<{
    id: string
    blocked: boolean
    available: boolean
    choices: import('../core/adapter').Connection[]
  }>
  handles: Array<{ app: string; id: string; name: string; folder: boolean }>
  jobs: Job[]
  flows: Flow[]
  executions: Execution[]
  login: { available: boolean; enabled: boolean }
  approvals: Approval[]
  activity: Activity[]
  issues: import('./activity').Issue[]
  activityRevision: number
  operations: import('./activity').RunningAction[]
  builds: (import('./activity').RunningAction & { steps: number })[]
  scenarios: Record<string, string>
  realPreview?: string
  openIds: string[]
  pcYolo: string[]
  pcAudit: PcRecord[]
  yolo: string[]
  version: string
  build: string
}
export type StudioData = { messages: Message[]; versions: Version[]; count: number; keys: string[] }
export type Bounds = { x: number; y: number; width: number; height: number }
export type ShellEvent =
  | { kind: 'change' }
  | { kind: 'message'; message: Message }
  | {
      kind: 'navigate'
      page: 'Explorer' | 'Studio' | 'Automations' | 'Activity' | 'Connections' | 'Settings' | 'Library'
      appId?: string
      panel?: string
    }
  | { kind: 'toast'; text: string }
  | { kind: 'preview'; appId: string; state: string }
  | { kind: 'backdrop'; appId: string; url: string }
  | { kind: 'previewShortcut'; appId: string; key: 'toggle' | 'select' }
  | { kind: 'selection'; appId: string; value: Selection | null }
import type { ExampleName } from './examples'
export type ActionMap = {
  exampleCopies: [null, Partial<Record<ExampleName, string>>]
  example: [{ name: ExampleName; install: boolean }, string]
  gatewayStatus: [null, import('./gateway').GatewayState]
  gatewayManage: [import('./gateway').Management, import('./gateway').Managed]
  gatewayTrial: [{ id: string; input: unknown; denied?: boolean }, unknown]
  migration: [string, import('./migration').MigrationPlan]
  prepareMigration: [{ id: string; original: string; automatic?: boolean }, void]
  updateAndOpen: [{ id: string; original: string; version: number }, void]
  recoverOriginal: [string, boolean]
  trial: [Trial, TrialResult]
  cancelTrial: [string, void]
  exploreDraft: [string[], string]
  scenario: [{ id: string; name: string }, void]
  service: [ServiceChange, void]
  credential: [CredentialChange, void]
  cancelTask: [string, void]
  key: [{ command: 'save' | 'remove'; value?: string; model?: string; label?: string }, void]
  guide: [null, void]
  withdraw: [{ owner: string; name: string }, void]
  snapshot: [null, Snapshot]
  studio: [{ id: string; limit: number }, StudioData]
  refresh: [null, void]
  settings: [Partial<Settings>, void]
  policy: [{ key: Switch; enabled: boolean }, void]
  retention: [Retention, void]
  dataFolder: [null, void]
  access: [{ id: string; mode: 'default' | 'everyday' | 'ask' }, void]
  sessions: [string, SessionInfo[]]
  reviewTurn: [SessionRef & { turn: string }, void]
  changeSession: [SessionChange, void]
  preferences: [SessionRef & { settings: AgentSettings }, void]
  create: [{ input: RequestDraft; settings: AgentSettings }, string]
  send: [SessionRef & { input: RequestDraft }, void]
  cancel: [string, void]
  queue: [
    SessionRef & {
      action: 'remove' | 'edit' | 'up' | 'down' | 'pause' | 'resume'
      item?: string
      text?: string
    },
    void,
  ]
  draft: [SessionRef & { input: RequestDraft }, void]
  handover: [SessionRef & { summary?: string; cancel?: boolean }, void]
  capture: [string, Media]
  attach: [Attachment, Media]
  media: [string, string]
  reviewNative: [{ id: string; enabled: boolean }, void]
  preview: [
    {
      id?: string
      bounds?: Bounds
      select?: boolean
      hide?: boolean
      restart?: boolean
      reset?: boolean
    },
    void,
  ]
  source: [{ id: string; hash?: string }, Source]
  saveSource: [{ id: string; source: Source }, void]
  openFolder: [string, void]
  saveCheckpoint: [{ id: string; label: string }, void]
  deleteCheckpoint: [{ id: string; version: string }, void]
  restore: [{ id: string; version: string; replace?: boolean }, void]
  install: [{ id: string; desktop: boolean; reviewed?: string }, void]
  launch: [string, void]
  pin: [string, void]
  runtime: [{ id: string; route?: AgentSettings }, void]
  shortcut: [{ id: string; desktop: boolean }, void]
  remove: [{ id: string; erase: boolean }, void]
  recover: [string, void]
  importApp: [null, string | undefined]
  exportApp: [{ id: string; installed: boolean; original?: boolean }, boolean]
  respond: [{ id: string; choice: Choice }, void]
  pcAccess: [{ id: string; enabled: boolean }, void]
  revoke: [string, void]
  yolo: [{ id: string; on: boolean; pc?: boolean }, void]
  forgetHandle: [{ appId: string; id: string }, void]
  automation: [{ id: string; action: Control }, void]
  saveFlow: [{ appId: string; recipe: Recipe; id?: string }, string]
  startup: [boolean, void]
  job: [{ id: string; action: 'run' | 'cancel' | 'toggle' | 'remove' }, void]
  server: [
    {
      action: 'add' | 'remove' | 'retry'
      id?: string
      command?: string
      args?: string[]
      name?: string
    },
    void,
  ]
  history: [import('./activity').ActivityQuery, import('./activity').ActivityPage]
  acknowledge: [string, void]
  dismiss: [string, void]
  restoreIssue: [string, void]
  stopOperation: [string, void]
  copy: [string, void]
  providerHelp: [Provider, void]
  rememberWindow: [{ id: string; enabled: boolean }, void]
  labUpdate: ['check' | 'download' | 'install' | 'update' | 'notes', void]
  quit: [null, void]
}
export type LegacyRow = {
  id: string
  hash: string
  name: string
  build: string
  issue: string
  convert?: boolean
}
export type BrowserInstall = {
  snapshot: () => {
    install: 'available' | 'menu' | 'prompting' | 'standalone' | 'installed'
    guide: 'preparing' | 'ready' | 'unavailable'
    linked: boolean
  }
  onChange: (listener: () => void) => () => void
  install: () => Promise<void>
}
export type Shell = {
  browser?: BrowserInstall
  copilot?: (action: 'connect' | 'disconnect' | { plan: string }) => Promise<void>
  legacy?: {
    review: () => Promise<LegacyRow[]>
    import: (source: { id: string; hash: string }) => Promise<string>
  }
  call: <K extends keyof ActionMap>(key: K, value: ActionMap[K][0]) => Promise<ActionMap[K][1]>
  on: (handler: (event: ShellEvent) => void) => () => void
}
export const emptyDraft = (): RequestDraft => ({ text: '', media: [] })
