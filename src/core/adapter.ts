import type { Credentials } from '../shared/credentials'
import type { Transport } from './http'
import type { Approval } from '../shared/types'
import type { Manifest, Target } from '../shared/project'
import type { Contract } from '../contracts/definition'
import type { Registry, Scope } from './registry'
import type { Connectors } from './connectors'
import type { Gateway } from '../agents'
import type { Broker } from './broker'

// Trusted requests retain only the binding of each source until their last downstream effect.
export type SourceBinding = Pick<
  Approval,
  'action' | 'connection' | 'capability' | 'binding' | 'resource' | 'appId' | 'workflow' | 'metered'
>
export type Dependency = { scope: SourceBinding; current: () => void }
export type Caller = {
  appId: string
  target: Target
  hash: string
  windowId: number
  signal: AbortSignal
  ifGranted?: boolean
  activated?: () => boolean
  focused: () => boolean
  delta: (key: number, s: string) => void
  // Only the trusted host constructs this context.
  manifest?: Manifest
  workflow?: string
  job?: string
  workflowTitle?: string
  checkpoint?: boolean
  retain?: (dependency: Dependency) => void
  recipient?: string
  onReview?: () => void
  onDispatch?: (metered: boolean) => void
  chain?: string[]
  externalPc?: {
    label: string
    scope: string
    registration: string
    capability: string
    check: () => void
  }
  session?: AbortSignal
}
export type Connection = {
  id: string
  name: string
  account?: string
  billing?: string
  connected: boolean
  issue?: string
}
export type Hooks = {
  documents?: Adapter
  devices?: import('../devices/driver').DeviceDriver[]
  pcHelper?: () => string
  media?: import('../devices/media').MediaHost
  credentials?: Credentials
  transport?: Transport
  startAtLogin?: () => boolean
  simulated?: (method: string) => void
  changed: () => void
  approvals: () => void
  storage: (appId: string, scope: Scope, key: string) => void
  accessChanged?: (appId?: string) => void
  native: (c: Caller, method: string, args: unknown[]) => Promise<unknown>
  theme?: () => string
  event?: (appId: string, scope: Scope, event: string) => void
}
export type Environment = { db: Registry; gateway: Gateway; mcp: Connectors; hooks: Hooks }
export type Request = {
  caller: Caller
  manifest: Manifest
  contract: Contract
  input: Record<string, any>
  scope: Scope
  key: number
  connection?: Connection
  // Trusted preflight state, never copied from guest input.
  timeoutMs?: number
  pcExit?: number
  pc?: import('./pc').PreparedPc
  task?: string
  declined?: boolean
  endpoint?: string
  volume?: import('../devices/windows').Volume
  action?: string
  host: Broker
  retain?: (dependency: Dependency) => void
  verifySources?: () => void
}
export type Plan = {
  pc?: import('../contracts/pc').PcReview
  // Stable opaque fingerprint. Includes the real service, account and destination.
  binding?: string
  resource?: string
  label?: string
  detail?: string
  metered?: boolean
  once?: boolean
  confirm?: boolean
  noYolo?: boolean
  write?: boolean
  trustedPicker?: boolean
}
export type Adapter = {
  name: string
  ids: string[]
  connections?: (def: Contract, appId: string) => Connection[]
  defaultConnection?: (r: Request) => string | undefined
  prepare?: (r: Request) => Promise<void>
  plan?: (r: Request) => Plan
  execute: (r: Request) => unknown
  simulate?: (r: Request, scenario: string) => unknown
}
