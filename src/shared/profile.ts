import type { Provider } from './agent'
export type Profile = 'Personal' | 'Work'
export const switches = [
  'externalAI',
  'serviceAccess',
  'everyday',
  'publicData',
  'codexUsage',
  'codexTools',
  'device',
  'handover',
  'attachments',
  'background',
  'localPackages',
  'sharing',
  'nativeFiles',
  'clipboard',
  'yolo',
  'customMcp',
] as const
export type Switch = (typeof switches)[number]
export type Policy = {
  externalAI: boolean
  serviceAccess: boolean
  everyday: boolean
  publicData: boolean
  codexUsage: boolean
  codexTools: boolean
  device: boolean
  profile: Profile
  managed: boolean
  installation?: boolean
  retention?: import('./types').Retention
  pc?: import('../contracts/pc').PcPolicy
  gateway?: {
    clients: string[]
    capabilities: string[]
    repositories: string[]
    http: boolean
    mcp: boolean
    collection: boolean
    export: boolean
    retentionDays: number
  }
  providers: Provider[]
  workCodex?: { path: string; models: string[]; binding: string; workspace: string }
  // Set by the browser host only after selecting the installed CLI.
  localCopilot?: boolean
  copilotPlan?: boolean
  copilotPath?: string
  copilotKeychain?: boolean
  studioApiModel?: string
  copilotModels?: string[]
  copilotLogin?: string
  copilotHost: string
  handover: boolean
  tools: string[]
  localPackages: boolean
  nativeFiles: boolean
  clipboard: boolean
  sharing: boolean
  attachments: boolean
  background: boolean
  yolo: boolean
  telemetry: false
  customMcp: boolean
  storage: string
}
