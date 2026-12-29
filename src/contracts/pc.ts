import { define } from './definition'
import { bool, count, int, json, many, maybe, obj, one, record, s } from './schema'

export const pcRuntimes = ['powershell', 'pwsh', 'node', 'python', 'executable'] as const
const runtime = one(...pcRuntimes)
export const nativeName =
  /^(?!(?:con|nul|prn|aux|com\d|lpt\d|LabStart)\.)(?!app\.tsx$|styles\.css$|manifest\.json$)[a-zA-Z0-9][a-zA-Z0-9_.-]{0,78}\.(?:ps1|psm1|psd1|py|js|mjs|cjs|cs|json|txt|xml|csv|ts|sql|vb|vbs|fsx|lua|rb|sh|cmd|bat|wsh|pl|rs)$/i
export type PcRuntime = (typeof pcRuntimes)[number]
export type PcArgument = string | { parameter: string }
export type PcOperation = {
  id: string
  purpose: string
  runtime: PcRuntime
  file?: string
  executable?: string
  args?: PcArgument[]
  workingDirectory?: PcArgument
  access: 'read' | 'change' | 'remove'
  elevated?: boolean
  background?: boolean
  alwaysReview?: boolean
  timeoutMs?: number
  inputSchema?: import('./schema').Schema
}
export type PcPolicy = {
  enabled: boolean
  applications: {
    app: string
    hash: string
    operations: string[]
    runtimes: PcRuntime[]
    executables: string[]
  }[]
  background: boolean
  elevated: boolean
  locations: string[]
  audit: 'summary' | 'minimal'
  retentionDays: number
}
export type PcReview = {
  runtime: PcRuntime
  operation: string
  program: string
  digest: string
  args: string[]
  directory: string
  command: string[]
  parameters: string
  sources: Record<string, string>
  elevated: boolean
  access: PcOperation['access']
  external?: string
  client?: { registration: string; capability: string }
  hash: string
  timeoutMs: number
}
const result = obj({
  exitCode: int(-2147483648, 2147483647),
  stdout: s(600000),
  stderr: s(600000),
  data: json,
  elapsedMs: count,
  truncated: bool,
  simulated: bool,
})
const sample = {
  exitCode: 0,
  stdout: '',
  stderr: '',
  data: null,
  elapsedMs: 0,
  truncated: false,
  simulated: true,
}
const exec = {
  access: 'review',
  effect: 'external',
  sensitivity: 'sensitive',
  stream: true,
  offline: true,
  authentication: 'Current Windows user. Administrator requires a separate Windows prompt.',
  implementations: ['Windows execution broker'],
  scope: 'App version, operation, program, arguments and input',
  limits:
    '30 min max, 1.5 GiB job memory, 48 processes, 16 MiB stream. Windows access is not sandboxed.',
  fixture: sample,
} as const
export const pcContracts = [
  define(
    'pc.execute',
    'Run a PC operation',
    'Run a named native operation declared in manifest.pc.operations. Scripts receive JSON parameters. Review its source and account access first.',
    obj({ operation: s(72, 1), 'parameters?': record }),
    result,
    { operation: 'scan', parameters: { scope: 'home' } },
    {
      ...exec,
      implementations: [...exec.implementations],
      background: true,
      positional: ['operation', 'parameters'],
    },
  ),
  define(
    'pc.run',
    'Run on this PC',
    'Ask to run an inline PowerShell, Node.js or Python script, or an executable with literal arguments. Native code can change files and use the network even when labelled read.',
    obj({
      runtime,
      purpose: s(240, 1),
      access: one('read', 'change', 'remove'),
      'script?': s(240000, 1),
      'executable?': s(2048, 1),
      'args?': many(s(8192), 128),
      'parameters?': record,
      'workingDirectory?': s(2048, 1),
      'elevated?': bool,
      'alwaysReview?': bool,
    }),
    result,
    {
      runtime: 'powershell',
      access: 'read',
      purpose: 'Read the Windows version',
      script: 'Write-LabResult ([Environment]::OSVersion.Version.ToString())',
    },
    { ...exec, implementations: [...exec.implementations], personal: true },
  ),
  define(
    'pc.pickFolder',
    'Choose a native folder',
    'Return a Windows folder path selected in a trusted dialog for a PC operation. Cancelling returns null.',
    obj(),
    maybe(s(32767, 1)),
    {},
    { access: 'choose', scope: 'Selected folder path', personal: true, fixture: null },
  ),
  define(
    'pc.runtimes',
    'Check PC tools',
    'Check available Windows runtimes without launching code or exposing paths.',
    obj(),
    many(runtime, 5),
    {},
    { restricted: true, simulation: true, fixture: [] },
  ),
]
