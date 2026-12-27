/** Artifacts Lab SDK v1 · Globals in app.tsx. All persistent values are JSON. */
type JobPlan = {
  name: string
  trigger: 'interval' | 'resume' | 'unlock' | 'startup'
  minutes?: number
  server: string
  tool: string
  args: Record<string, unknown>
  key: string
}
type Reading = { usedPercent: number; windowDurationMins: number; resetsAt: number } // Unix seconds
type AppConnection = {
  server: string
  tool: string
  service: string
  label: string
  description: string
  inputSchema: object
  readOnly: boolean
  /** Saved for this installed app only. A changed account can still block the call. */
  granted?: boolean
  source: 'built-in' | 'local' | 'codex'
}
interface Lab {
  /** Public HTTPS GET only. No credentials. First contact requires approval. */
  web: { json<T = unknown>(url: string): Promise<T>; text(url: string): Promise<string> }
  usage: {
    /** Separate read-only approval. Dates are YYYY-MM-DD. Missing days are unknown. */
    codexActivity(): Promise<{
      at: string
      summary: {
        lifetimeTokens: number | null
        peakDailyTokens: number | null
        longestRunningTurnSec: number | null
        currentStreakDays: number | null
        longestStreakDays: number | null
      }
      dailyUsageBuckets: { startDate: string; tokens: number }[]
      availableResets: number | null
    }>
    codex(): Promise<{
      at: string
      planType?: string
      windows: Reading[]
      rateLimits: { primary: Reading | null; secondary: Reading | null }
    }>
  }
  device: {
    vitals(): Promise<{
      at: string
      totalMB: number
      freeMB: number
      uptimeHours: number
      cores: number
      loadPercent: number
    }>
  }
  connections: {
    list(): Promise<AppConnection[]>
    /** Recheck this app’s grants after connection permission or profile policy changes. */
    watchAccess(callback: () => void): () => void
    call<T = unknown>(server: string, tool: string, args?: Record<string, unknown>): Promise<T>
  }
  readonly env: { name: string; version: number; preview: boolean; theme: 'light' | 'dark' }
  /** Local preferences. Window size and placement are remembered by Lab automatically. */
  settings: {
    get<T = unknown>(key: string): Promise<T | null>
    set(key: string, value: unknown): Promise<void>
    remove(key: string): Promise<void>
  }
  storage: {
    get<T = unknown>(key: string): Promise<T | null>
    set(key: string, value: unknown): Promise<void>
    remove(key: string): Promise<void>
    keys(): Promise<string[]>
    watch(callback: (key: string) => void): () => void
  }
  ai: {
    ask(prompt: string, onDelta?: (text: string) => void): Promise<string>
    json<T = unknown>(prompt: string): Promise<T>
  }
  mcp: {
    list(): Promise<Array<{ server: string; tool: string; description: string; inputSchema: object }>>
    call<T = unknown>(server: string, tool: string, args?: Record<string, unknown>): Promise<T>
  }
  jobs: {
    schedule(plan: JobPlan): Promise<string>
    list(): Promise<Array<JobPlan & { id: string; enabled: boolean }>>
    cancel(id: string): Promise<void>
  }
  shares: {
    list(): Promise<Array<{ id: string; app: string; key: string; write: boolean }>>
    get<T = unknown>(id: string): Promise<T | null>
    set(id: string, value: unknown): Promise<void>
    watch(callback: () => void): () => void
  }
  files: {
    openText(): Promise<{ name: string; text: string } | null>
    saveText(name: string, text: string): Promise<boolean>
  }
  clipboard: { read(): Promise<string>; write(text: string): Promise<void> }
  notify(title: string, body: string): Promise<void>
  log(message: string): void
}
declare const lab: Lab
declare function LabPage(props: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  children?: React.ReactNode
}): React.ReactElement
