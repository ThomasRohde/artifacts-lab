/** Artifacts Lab SDK v2. Globals for app.tsx. All persistent values must be JSON. */
interface LabOptions {
  /** Only read if access is already granted. Decline instead of opening a picker or approval. */
  ifGranted?: boolean
  signal?: AbortSignal
  /** PC runtime output and structured progress. Output stays in the requesting app. */
  onProgress?: (event: {
    type: 'stdout' | 'stderr' | 'progress' | 'started'
    text?: string
    percent?: number
    data?: unknown
    pid?: number
  }) => void
  onDelta?: (text: string) => void
  timeoutMs?: number
}
interface LabError extends Error {
  code: LabErrorCode
  recovery: string
}
interface Lab_events {
  subscribe(callback: (event: string) => void): () => void
}
interface Lab_app {
  /** Navigate only. Treat the published name as a hint and never as an authorization. */
  onOpen(callback: (publication: string) => void): () => void
  on(event: 'closing' | 'focus' | 'blur' | 'theme', callback: () => void): () => void
}
interface Lab {
  readonly env: { name: string; version: number; preview: boolean; theme: 'dark' | 'light' }
}
interface Lab_data {
  watch(callback: (key: string) => void): () => void
}
interface Lab_connections {
  watchAccess(callback: () => void): () => void
}
declare const lab: Lab
declare function LabPage(props: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  children?: React.ReactNode
}): React.ReactElement
declare const useState: typeof React.useState,
  useEffect: typeof React.useEffect,
  useRef: typeof React.useRef,
  useMemo: typeof React.useMemo,
  useCallback: typeof React.useCallback,
  useId: typeof React.useId,
  useReducer: typeof React.useReducer,
  Fragment: typeof React.Fragment

declare namespace UI {
  type Point = { label: string; value: number | null }
  function Chart(props: {
    points: Point[]
    kind?: 'area' | 'line' | 'bar' | 'sparkline'
    height?: number
    color?: string
    label?: string
  }): React.ReactElement
  function Gauge(props: {
    value: number
    size?: number
    label?: string
    color?: string
  }): React.ReactElement
  function Heatmap(props: {
    points: Point[]
    rows?: number
    color?: string
    label?: string
  }): React.ReactElement
  function Metric(props: {
    title: string
    value: React.ReactNode
    note?: React.ReactNode
  }): React.ReactElement
}

/** Artifacts Lab UI. Controls stay in the app sandbox. Callbacks do not bypass capability review. */
declare namespace UI {
  type Slot = React.ReactNode
  type Option = string | { id: string; label: string; note?: string; disabled?: boolean }
  type Item = { id: string; label: string; note?: string; children?: Item[] }
  type MenuAction = {
    id: string
    label: string
    note?: string
    disabled?: boolean
    onSelect: () => void
  }
  type ChoiceProps = {
    items: Option[]
    value?: string
    onChange?: (value: string) => void
    label?: string
  }
  type ChildProps = { children?: Slot; className?: string }
  type Row = Record<string, unknown>
  type Column<T> = {
    key: keyof T & string
    label?: string
    render?: (value: unknown, row: T) => Slot
    align?: 'left' | 'right' | 'center'
    editable?: boolean
  }
  type Field = {
    key: string
    label: string
    type?:
      | 'text'
      | 'number'
      | 'date'
      | 'time'
      | 'datetime-local'
      | 'email'
      | 'checkbox'
      | 'textarea'
      | 'select'
    options?: Option[]
    placeholder?: string
    required?: boolean
    min?: number
    max?: number
  }
  type Account = {
    id: string
    name: string
    account?: string
    connected?: boolean
    issue?: string
    billing?: string
  }
  type Route = {
    id: string
    name?: string
    agent?: string
    model?: string
    provider?: string
    billing?: string
    identity?: string
    available?: boolean
  }
  type Activity = {
    title?: string
    at?: string | number
    detail?: string
    state?: string
    event?: string
  }
  type Schedule = {
    type:
      | 'manual'
      | 'once'
      | 'daily'
      | 'interval'
      | 'login'
      | 'startup'
      | 'open'
      | 'resume'
      | 'unlock'
      | 'event'
      | 'file'
      | 'folder'
      | 'dataset'
      | 'newData'
      | 'threshold'
    at?: string
    minutes?: number
    weekdays?: boolean
    event?: string
    path?: string
    above?: number
    below?: number
    missed?: 'latest' | 'skip'
  }
  type WorkflowStep = {
    id: string
    capability: string
    input?: Record<string, unknown>
    optional?: boolean
    confirm?: boolean
  }
  function Panel(props: ChildProps & { title?: Slot; actions?: Slot }): React.ReactElement
  function Sidebar(props: ChoiceProps & { title?: string; children?: Slot }): React.ReactElement
  function Toolbar(props: ChildProps & { label?: string }): React.ReactElement
  function Navigation(props: ChoiceProps): React.ReactElement
  function Tabs(props: ChoiceProps & { panels?: Record<string, Slot> }): React.ReactElement
  function Split(props: {
    first: Slot
    children: Slot
    initial?: number
    onResize?: (percent: number) => void
    label?: string
  }): React.ReactElement
  function CommandPalette(props: {
    actions: MenuAction[]
    label?: string
    open?: boolean
    onOpenChange?: (open: boolean) => void
    shortcut?: boolean
  }): React.ReactElement
  function DataGrid<T extends object>(props: {
    rows: T[]
    columns?: Array<Column<T> | (keyof T & string)>
    label?: string
    pageSize?: number
    search?: boolean
    onSelect?: (row: T) => void
    onEdit?: (row: T, field: keyof T & string, value: string) => void
    empty?: Slot
  }): React.ReactElement
  function Table<T extends object>(props: Parameters<typeof DataGrid<T>>[0]): React.ReactElement
  function Tree(props: {
    items: Item[]
    selected?: string
    onSelect?: (id: string) => void
    label?: string
  }): React.ReactElement
  function Search(props: {
    value?: string
    onChange?: (q: string) => void
    placeholder?: string
    label?: string
  }): React.ReactElement
  function Filter(props: ChoiceProps): React.ReactElement
  function Pagination(props: {
    page: number
    total: number
    size: number
    onChange: (page: number) => void
  }): React.ReactElement
  function DateTime(props: {
    label: string
    type?: 'date' | 'time' | 'datetime-local'
    value?: string
    onChange?: (v: string) => void
  }): React.ReactElement
  function Form(props: {
    fields: Field[]
    initial?: Row
    submit?: string
    onSave?: (data: Row) => void | Promise<void>
  }): React.ReactElement
  function Timeline(props: { items: Activity[]; label?: string }): React.ReactElement
  function Markdown(props: {
    text: string
    streaming?: boolean
    onLink?: (url: string) => void
  }): React.ReactElement
  function Code(props: {
    value: string
    language?: string
    label?: string
    onChange?: (source: string) => void
    rows?: number
  }): React.ReactElement
  function Image(props: { src: string; alt: string }): React.ReactElement
  function Audio(props: { src: string; label?: string }): React.ReactElement
  function DocumentPreview(props: {
    name: string
    text?: string
    format?: string
    preview?: string
    table?: string[][]
    page?: number
    pages?: number
    onPage?: (page: number) => void
    warnings?: string[]
  }): React.ReactElement
  function Result(props: { value: unknown; label?: string }): React.ReactElement
  function Conversation(props: {
    messages: { role: string; text: string; pending?: boolean }[]
    label?: string
  }): React.ReactElement
  function Attachments(props: {
    names: string[]
    onAdd?: () => void
    onRemove?: (index: number) => void
  }): React.ReactElement
  function Composer(props: {
    placeholder?: string
    onSend: (input: string) => void | Promise<void>
    busy?: boolean
    onStop?: () => void
    attachments?: string[]
    onAttach?: () => void
    onRemove?: (index: number) => void
    children?: Slot
  }): React.ReactElement
  function RoutePicker(props: {
    routes: Route[]
    value?: string
    onChange?: (id: string) => void
    label?: string
  }): React.ReactElement
  function TaskActivity(props: {
    steps: Activity[]
    state: string
    progress?: number
    onCancel?: () => void
  }): React.ReactElement
  function ConnectButton(props: {
    capability?: string
    label?: string
    onConnect?: () => unknown
    onReady?: (account: Account) => void
  }): React.ReactElement
  function AccountPicker(props: {
    accounts: Account[]
    value?: string
    onChange?: (id: string) => void
    label?: string
  }): React.ReactElement
  function Availability(props: {
    name: string
    available: boolean
    permitted?: boolean
    reason?: string
    recovery?: string
    onRecover?: () => void
  }): React.ReactElement
  function PermissionRequest(props: {
    action: string
    detail: string
    onRequest: () => unknown
    disabled?: boolean
  }): React.ReactElement
  function ScheduleEditor(props: {
    value?: Schedule
    onChange?: (trigger: Schedule) => void
    types?: Schedule['type'][]
  }): React.ReactElement
  function StepEditor(props: {
    steps?: WorkflowStep[]
    operations: Option[]
    onChange?: (steps: WorkflowStep[]) => void
  }): React.ReactElement
  function RunHistory(props: {
    runs: { id: string; trigger: string; at: number; state: string; issue?: string }[]
    onOpen?: (id: string) => void
  }): React.ReactElement
  function Dialog(
    props: ChildProps & { title: string; open: boolean; onClose: () => void; actions?: Slot },
  ): React.ReactElement
  function ContextMenu(props: {
    label?: string
    items: MenuAction[]
    children?: Slot
  }): React.ReactElement
  function Notice(props: {
    title: string
    detail?: Slot
    kind?: 'info' | 'error' | 'success' | 'warning'
    actions?: Slot
    onClose?: () => void
  }): React.ReactElement
  function Toast(props: {
    message: string
    onClose?: () => void
    onUndo?: () => void
    duration?: number
  }): React.ReactElement
  function Loading(props: { label?: string; value?: number; onCancel?: () => void }): React.ReactElement
  function Empty(props: { title: string; detail?: Slot; action?: Slot }): React.ReactElement
  function ErrorState(props: { error: unknown; onRetry?: () => void; action?: Slot }): React.ReactElement
  function Confirm(props: {
    label: string
    title: string
    detail: string
    onConfirm: () => unknown
    destructive?: boolean
  }): React.ReactElement
}

type LabAggregate = Promise<Array<{ group: unknown; value: number | null }>>
interface LabGroup<T> {
  sum(field: keyof T & string): LabAggregate
  mean(field: keyof T & string): LabAggregate
  min(field: keyof T & string): LabAggregate
  max(field: keyof T & string): LabAggregate
  count(): LabAggregate
}
interface LabQuery<T> extends LabGroup<T> {
  where<K extends keyof T & string>(
    field: K,
    op: '=' | '!=' | '<' | '<=' | '>' | '>=' | 'contains' | 'prefix',
    value: T[K],
  ): LabQuery<T>
  orderBy(field: keyof T & string, descending?: boolean): LabQuery<T>
  groupBy(field: keyof T & string): LabGroup<T>
  page(
    limit?: number,
    offset?: number,
  ): Promise<{ rows: Array<{ id: string; value: T; revision: number }>; next?: number; total: number }>
  /** First 500 at most. Use page for additional rows. */
  all(limit?: number): Promise<T[]>
}
interface LabCollection<T> extends LabQuery<T> {
  insert(value: T, id?: string): Promise<string>
  put(id: string, value: T, revision?: number): Promise<{ id: string; revision: number }>
  patch(id: string, changes: Partial<T>, revision?: number): Promise<{ id: string; revision: number }>
  remove(id: string, revision?: number): Promise<{ id: string; revision: number }>
  subscribe(listener: () => void): () => void
}
interface Lab_data {
  collection<T extends object = Record<string, unknown>>(name: string): LabCollection<T>
}

interface Lab {
  readonly events: Lab_events
}
type LabPublished<T> = {
  rows: T[]
  revision: number
  total: number
  next?: number
  updated: number
  provider: string
  app: string
  source: string
}
interface Lab_datasets {
  open<T extends object = Record<string, unknown>>(
    name: string,
    version?: number,
    provider?: string,
  ): {
    read(
      filter?: {
        where?: Array<{
          field: keyof T & string
          op: '=' | '!=' | '<' | '<=' | '>' | '>=' | 'contains' | 'prefix'
          value: unknown
        }>
        orderBy?: keyof T & string
        descending?: boolean
        offset?: number
        limit?: number
      },
      options?: LabOptions,
    ): Promise<LabPublished<T>>
    write(
      rows: T[],
      revision: number,
      mode?: 'append' | 'replace',
      options?: LabOptions,
    ): Promise<{ revision: number; updated: number }>
    subscribe(listener: () => void): () => void
  }
}
interface Lab_actions {
  bind<I extends object, O extends object>(
    name: string,
    version?: number,
    provider?: string,
  ): (input: I, options?: LabOptions) => Promise<LabPublished<O>>
}

type LabErrorCode = "UNAVAILABLE" | "NO_ACCOUNT" | "SIGN_IN" | "DENIED" | "POLICY" | "QUOTA" | "APPROVAL" | "CHANGED" | "OFFLINE" | "CANCELLED" | "UNSUPPORTED" | "VERSION" | "BUDGET" | "TIMEOUT" | "LIMIT" | "NOT_FOUND" | "INVALID" | "BAD_RESPONSE" | "CONFLICT" | "INTERRUPTED" | "FAILED"
interface Lab {
 readonly app: Lab_app
 readonly capabilities: Lab_capabilities
 readonly connections: Lab_connections
 readonly permissions: Lab_permissions
 readonly diagnostics: Lab_diagnostics
 readonly testing: Lab_testing
 readonly settings: Lab_settings
 readonly data: Lab_data
 readonly system: Lab_system
 readonly ai: Lab_ai
 readonly web: Lab_web
 readonly notifications: Lab_notifications
 readonly search: Lab_search
 readonly cache: Lab_cache
 readonly window: Lab_window
 readonly ui: Lab_ui
 readonly clipboard: Lab_clipboard
 readonly files: Lab_files
 readonly documents: Lab_documents
 readonly shell: Lab_shell
 readonly media: Lab_media
 readonly audio: Lab_audio
 readonly apps: Lab_apps
 readonly actions: Lab_actions
 readonly datasets: Lab_datasets
 readonly gateway: Lab_gateway
 readonly pc: Lab_pc
 readonly automations: Lab_automations
 readonly events: Lab_events
 readonly background: Lab_background
 readonly schedule: Lab_schedule
 readonly calendar: Lab_calendar
 readonly mail: Lab_mail
 readonly contacts: Lab_contacts
 readonly tasks: Lab_tasks
 readonly messages: Lab_messages
 readonly repositories: Lab_repositories
 readonly devices: Lab_devices
 readonly services: Lab_services
 readonly secrets: Lab_secrets
}
interface Lab_app {
 /** Application details · app.info v1 */
 info(options?: LabOptions): Promise<{ id: string; name: string; version: number; profile: string; theme: "light" | "dark"; preview: boolean }>
 /** Report an app issue · app.attention v1 */
 attention(input: { reason: "sync" | "device" | "files" | "review"; active: boolean }, options?: LabOptions): Promise<null>
 /** Close this window · app.close v1 */
 close(options?: LabOptions): Promise<null>
}
interface Lab_capabilities {
 /** Browse capabilities · capabilities.list v1 */
 list(options?: LabOptions): Promise<Array<{ id: string; name: string; version: number; available: boolean; connected: boolean; declared: boolean; permitted: boolean; approval: boolean; billing: string; reason?: string; recovery?: string; background: boolean; operations: Array<string> }>>
 /** Check availability · capabilities.describe v1 */
 describe(id: string, options?: LabOptions): Promise<{ id: string; name: string; version: number; available: boolean; connected: boolean; declared: boolean; permitted: boolean; approval: boolean; billing: string; reason?: string; recovery?: string; background: boolean; operations: Array<string> }>
}
interface Lab_connections {
 /** Compatible accounts · connections.list v1 */
 list(capability: string, options?: LabOptions): Promise<Array<{ id: string; name: string; account?: string; billing?: string; connected: boolean; issue?: string }>>
 /** Connect an account · connections.connect v1 */
 connect(input: { capability: string; connection?: string }, options?: LabOptions): Promise<{ id: string; name: string; account?: string; billing?: string; connected: boolean; issue?: string }>
 /** Disconnect an account · connections.disconnect v1 */
 disconnect(connection: string, options?: LabOptions): Promise<null>
}
interface Lab_permissions {
 /** Review access · permissions.list v1 */
 list(options?: LabOptions): Promise<Array<{ id: string; capability: string; scope: string; background: boolean }>>
 /** Disconnect · permissions.revoke v1 */
 revoke(input: { grant: string }, options?: LabOptions): Promise<null>
}
interface Lab_diagnostics {
 /** Record a diagnostic · diagnostics.log v1 */
 log(message: string, options?: LabOptions): Promise<null>
}
interface Lab_testing {
 /** Preview scenario · testing.scenario v1 */
 scenario(options?: LabOptions): Promise<"Connected" | "Multiple accounts" | "Missing connection" | "Sign-in expired" | "Permission denied" | "Policy blocked" | "Offline" | "Slow response" | "Quota exhausted" | "Partial data" | "Empty dataset" | "Large dataset" | "Invalid response" | "Failed external action" | "Interrupted workflow" | null>
}
interface Lab_settings {
 /** Read a preference · settings.get v1 */
 get<T = unknown>(key: string, options?: LabOptions): Promise<T | null>
 /** Save a preference · settings.set v1 */
 set(key: string, value: unknown, options?: LabOptions): Promise<null>
 /** Remove a preference · settings.remove v1 */
 remove(key: string, options?: LabOptions): Promise<null>
 /** List preference keys · settings.keys v1 */
 keys(options?: LabOptions): Promise<Array<string>>
}
interface Lab_data {
 /** Read a value · data.get v1 */
 get<T = unknown>(key: string, options?: LabOptions): Promise<T | null>
 /** Save a value · data.set v1 */
 set(key: string, value: unknown, options?: LabOptions): Promise<null>
 /** Remove a value · data.remove v1 */
 remove(key: string, options?: LabOptions): Promise<null>
 /** List value keys · data.keys v1 */
 keys(options?: LabOptions): Promise<Array<string>>
 /** Save records together · data.transaction v1 */
 transaction(changes: Array<{ op: "insert" | "put" | "patch" | "delete"; collection: string; id?: string; value?: { [field: string]: unknown }; revision?: number }>, options?: LabOptions): Promise<Array<{ id: string; revision: number }>>
 /** Find records · data.query v1 */
 query(input: { collection: string; where?: Array<{ field: string; op: "=" | "!=" | "<" | "<=" | ">" | ">=" | "contains" | "prefix"; value: unknown }>; orderBy?: string; descending?: boolean; offset?: number; limit?: number }, options?: LabOptions): Promise<{ rows: Array<{ id: string; value: { [field: string]: unknown }; revision: number }>; next?: number; total: number }>
 /** Summarize records · data.aggregate v1 */
 aggregate(input: { collection: string; where?: Array<{ field: string; op: "=" | "!=" | "<" | "<=" | ">" | ">=" | "contains" | "prefix"; value: unknown }>; groupBy?: string; operation: "count" | "sum" | "mean" | "max" | "min"; field?: string }, options?: LabOptions): Promise<Array<{ group: unknown; value: number | null }>>
 /** Define a collection · data.define v1 */
 define(input: { collection: string; version: number; schema: { [field: string]: unknown }; indexes?: Array<string> }, options?: LabOptions): Promise<null>
 /** Migrate a collection · data.migrate v1 */
 migrate(input: { collection: string; from: number; version: number; schema: { [field: string]: unknown }; indexes?: Array<string>; rename?: { [field: string]: unknown }; drop?: Array<string>; defaults?: { [field: string]: unknown } }, options?: LabOptions): Promise<number>
 /** Export private rows · data.export v1 */
 export(input: { collection: string; where?: Array<{ field: string; op: "=" | "!=" | "<" | "<=" | ">" | ">=" | "contains" | "prefix"; value: unknown }>; orderBy?: string; descending?: boolean; offset?: number; limit?: number }, options?: LabOptions): Promise<{ rows: Array<{ id: string; value: { [field: string]: unknown }; revision: number }>; next?: number; total: number }>
 /** Import records · data.import v1 */
 import(input: { collection: string; rows: Array<{ id?: string; value: { [field: string]: unknown } }> }, options?: LabOptions): Promise<number>
 /** Back up app data · data.backup v1 */
 backup(input: { name: string }, options?: LabOptions): Promise<string>
 /** Browse data checkpoints · data.backups v1 */
 backups(options?: LabOptions): Promise<Array<{ id: string; name: string; at: number; version: number }>>
 /** Restore a data checkpoint · data.recover v1 */
 recover(input: { id: string }, options?: LabOptions): Promise<null>
}
interface Lab_system {
 /** Device resources · system.resources.read v1 */
 resources(options?: LabOptions): Promise<{ at: string; totalMB: number; freeMB: number; cores: number; uptimeHours: number; loadPercent: number }>
 /** Regional settings · system.info v1 */
 info(options?: LabOptions): Promise<{ locale: string; timeZone: string; platform: string; architecture: string; release: string }>
 /** Connected displays · system.displays v1 */
 displays(options?: LabOptions): Promise<Array<{ id: string; label: string; x: number; y: number; width: number; height: number; scale: number; primary: boolean }>>
}
interface Lab_ai {
 readonly usage: Lab_ai_usage
 readonly models: Lab_ai_models
 /** Generate text · ai.text.generate v1 */
 generate(input: { input: unknown; instructions?: string; route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; task?: "answer" | "rewrite" | "summarize" | "translate" | "draft" }, options?: LabOptions): Promise<string>
 /** Summarize content · ai.text.summarize v1 */
 summarize(input: { input: unknown; instructions?: string; route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string> }, options?: LabOptions): Promise<string>
 /** Generate a structured result · ai.structured.generate v1 */
 structured<T = unknown>(input: { input: unknown; instructions?: string; route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; schema: { [field: string]: unknown } }, options?: LabOptions): Promise<T>
 /** Extract fields · ai.structured.extract v1 */
 extract<T = unknown>(input: { input: unknown; instructions?: string; route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; schema: { [field: string]: unknown } }, options?: LabOptions): Promise<T>
 /** Classify content · ai.text.classify v1 */
 classify(input: { input: unknown; instructions?: string; route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; labels: Array<string> }, options?: LabOptions): Promise<string>
 readonly vision: Lab_ai_vision
 readonly images: Lab_ai_images
 readonly audio: Lab_ai_audio
 readonly embeddings: Lab_ai_embeddings
 readonly tasks: Lab_ai_tasks
}
interface Lab_ai_usage {
 /** Usage sources · ai.usage.sources v1 */
 sources(options?: LabOptions): Promise<Array<{ id: string; name: string; account: string; billing: string; origin: "provider" | "local" | "estimate"; supports: Array<string>; background?: boolean; issue?: string }>>
 /** Read current allowance · ai.usage.read v1 */
 current(input: { source: string }, options?: LabOptions): Promise<{ at: string; plan?: string; origin: "provider" | "local" | "estimate"; windows: Array<{ name: string; unit: string; used?: number; remaining?: number; allowance?: number; percent?: number; minutes?: number; resetsAt?: string; unlimited?: boolean }>; cost?: { amount: number; currency: string }; resets?: number }>
 /** Read usage activity · ai.usage.history v1 */
 history(input: { source: string; period?: "7d" | "30d" | "90d" | "365d" }, options?: LabOptions): Promise<{ at: string; origin: "provider" | "local" | "estimate"; days: Array<{ date: string; tokens?: number; requests?: number; cost?: number; estimatedCostUSD?: number; currency?: string; percent?: number }>; lifetimeTokens?: number; peakDailyTokens?: number; longestTurnSeconds?: number; streak?: number; bestStreak?: number; resets?: number }>
}
interface Lab_web {
 /** Read public text · web.text v1 */
 text(url: string, options?: LabOptions): Promise<string>
 /** Read public JSON · web.json v1 */
 json<T = unknown>(url: string, options?: LabOptions): Promise<T>
}
interface Lab_notifications {
 /** Show a notification · notifications.show v1 */
 show(input: { title: string; body: string; open?: boolean }, options?: LabOptions): Promise<null>
}
interface Lab_search {
 /** Search document text · search.text v1 */
 text(input: { collection: string; query: string; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; snippet: string; score: number }>>
 /** Index a vector · search.index v1 */
 index(input: { collection: string; id: string; space: string; vector: Array<number> }, options?: LabOptions): Promise<null>
 /** Semantic retrieval · search.semantic v1 */
 semantic(input: { collection: string; space: string; vector: Array<number>; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; score: number }>>
}
interface Lab_cache {
 /** Read a cached value · cache.get v1 */
 get<T = unknown>(key: string, options?: LabOptions): Promise<T | null>
 /** Cache a value · cache.set v1 */
 set(key: string, value: unknown, seconds: number, options?: LabOptions): Promise<null>
 /** Expire a cached value · cache.remove v1 */
 remove(key: string, options?: LabOptions): Promise<null>
}
interface Lab_window {
 /** Window state · window.state v1 */
 state(options?: LabOptions): Promise<{ x: number; y: number; width: number; height: number; display: string; maximized: boolean; fullscreen: boolean; alwaysOnTop: boolean }>
 /** Change app window · window.set v1 */
 set(input?: { x?: number; y?: number; width?: number; height?: number; display?: string; maximized?: boolean; fullscreen?: boolean; alwaysOnTop?: boolean }, options?: LabOptions): Promise<null>
 /** Taskbar progress · window.progress v1 */
 progress(value: number | null, options?: LabOptions): Promise<null>
}
interface Lab_ui {
 /** Confirm a choice · ui.confirm v1 */
 confirm(input: { message: string; detail?: string; accept?: string }, options?: LabOptions): Promise<boolean>
 /** Context menu · ui.menu v1 */
 menu(input: { items: Array<{ id: string; label: string; disabled?: boolean }> }, options?: LabOptions): Promise<string | null>
 /** Show a toast · ui.toast v1 */
 toast(message: string, options?: LabOptions): Promise<null>
}
interface Lab_clipboard {
 /** Read clipboard text · clipboard.readText v1 */
 readText(options?: LabOptions): Promise<string>
 /** Copy text · clipboard.writeText v1 */
 writeText(text: string, options?: LabOptions): Promise<null>
 /** Read clipboard image · clipboard.readImage v1 */
 readImage(options?: LabOptions): Promise<string | null>
 /** Copy an image · clipboard.writeImage v1 */
 writeImage(image: string, options?: LabOptions): Promise<null>
}
interface Lab_files {
 /** Choose a document · files.pick v1 */
 pick(options?: LabOptions): Promise<{ id: string; name: string; kind: "file" | "folder"; modified: number; bytes: number } | null>
 /** Choose a folder · files.folder.pick v1 */
 pickFolder(options?: LabOptions): Promise<{ id: string; name: string; kind: "file" | "folder"; modified: number; bytes: number } | null>
 /** List a folder · files.list v1 */
 list(input: { folder: string; offset?: number; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; name: string; kind: "file" | "folder"; modified: number; bytes: number }>>
 /** Read a file · files.read v1 */
 read(input: { handle: string; encoding?: "text" | "base64" }, options?: LabOptions): Promise<string>
 /** Save a document · files.save v1 */
 save(input: { name: string; text?: string; base64?: string }, options?: LabOptions): Promise<boolean>
 /** Release a file or folder · files.release v1 */
 release(handle: string, options?: LabOptions): Promise<null>
 /** Watch a folder · files.folder.watch v1 */
 watch(input: { folder: string }, options?: LabOptions): Promise<null>
 /** Stop watching a folder · files.folder.unwatch v1 */
 unwatch(input: { folder: string }, options?: LabOptions): Promise<null>
 /** Check removable storage · files.removable v1 */
 removable(options?: LabOptions): Promise<Array<{ id: string; name: string; format: string; writable: boolean; available: number; total: number }>>
}
interface Lab_documents {
 /** Read document contents · documents.extract v1 */
 extract(input?: { handle?: string; folder?: string; format?: "txt" | "md" | "csv" | "json" | "docx" | "xlsx" | "pdf"; base64?: string; text?: string; page?: number }, options?: LabOptions): Promise<{ name: string; format: "txt" | "md" | "csv" | "json" | "docx" | "xlsx" | "pdf"; text: string; pages?: number; preview?: string; table?: Array<Array<string>>; sheets?: Array<string>; warnings?: Array<string> }>
 /** Create a document · documents.generate v1 */
 generate(input: { format: "txt" | "md" | "csv" | "json" | "docx" | "xlsx" | "pdf"; name: string; text?: string; table?: Array<Array<string>>; value?: unknown }, options?: LabOptions): Promise<{ name: string; base64: string; bytes: number }>
}
interface Lab_shell {
 /** Open a website · shell.url.open v1 */
 openURL(url: string, options?: LabOptions): Promise<null>
 /** Open a chosen item · shell.item.open v1 */
 open(handle: string, options?: LabOptions): Promise<null>
 /** Open a Windows app · shell.app.open v1 */
 launch(app: "calculator" | "notepad" | "paint", options?: LabOptions): Promise<null>
}
interface Lab_media {
 /** Read the current player · media.current v1 */
 current(options?: LabOptions): Promise<{ id: string; source: string; title: string; artist: string; paused: boolean; canSeek: boolean; positionMs: number; durationMs: number } | null>
 /** Move a paused player · media.seek v1 */
 seek(input: { session: string; fromMs: number; toMs: number }, options?: LabOptions): Promise<{ accepted: boolean; verified: boolean }>
}
interface Lab_audio {
 /** Choose audio files · audio.pick v1 */
 pick(options?: LabOptions): Promise<Array<{ id: string; name: string; title: string; author: string; album: string; durationMs: number; number: number; bytes: number; modified: number; usable: boolean }>>
 /** Listen to a recording · audio.preview v1 */
 preview(input: { handle: string; startMs: number; endMs: number }, options?: LabOptions): Promise<string>
 /** Prepare audio for a player · audio.export v1 */
 export(input: { drive?: string; folder: string; parts: Array<{ handle: string; startMs: number; endMs: number }>; segmentSeconds?: number; preferPauses?: boolean }, options?: LabOptions): Promise<{ folder: string; destination: string; verified: boolean; files: Array<{ name: string; part: number; startMs: number; endMs: number; bytes: number }> }>
}
interface Lab_apps {
 /** Find contributing apps · apps.list v1 */
 list(options?: LabOptions): Promise<Array<{ id: string; name: string; offers: Array<string> }>>
 /** Open a contributing app · apps.open v1 */
 open(input: { provider: string; publication?: string }, options?: LabOptions): Promise<null>
}
interface Lab_actions {
 /** Browse app actions · actions.list v1 */
 list(options?: LabOptions): Promise<Array<{ name: string; version: number; title: string; description: string; provider: string; app: string; writable: boolean; permitted: boolean; grant?: string; revision: number; updated: number; input: { [field: string]: unknown }; output: { [field: string]: unknown }; mode: "snapshot" }>>
 /** Publish an action · actions.publish v1 */
 publish(input: { name: string; rows: Array<{ [field: string]: unknown }> }, options?: LabOptions): Promise<{ revision: number; updated: number }>
 /** Run a published action · actions.invoke v1 */
 invoke(input: { name: string; version: number; provider?: string; input?: { [field: string]: unknown } }, options?: LabOptions): Promise<{ rows: Array<{ [field: string]: unknown }>; revision: number; total: number; next?: number; updated: number; provider: string; app: string; source: string }>
}
interface Lab_datasets {
 /** Browse datasets · datasets.list v1 */
 list(options?: LabOptions): Promise<Array<{ name: string; version: number; title: string; description: string; provider: string; app: string; writable: boolean; permitted: boolean; grant?: string; revision: number; updated: number; input: { [field: string]: unknown }; output: { [field: string]: unknown }; mode: "snapshot" }>>
 /** Publish selected data · datasets.publish v1 */
 publish(input: { name: string; rows: Array<{ [field: string]: unknown }> }, options?: LabOptions): Promise<{ revision: number; updated: number }>
 /** Read a shared view · datasets.read v1 */
 read(input: { name: string; version: number; provider?: string; where?: Array<{ field: string; op: "=" | "!=" | "<" | "<=" | ">" | ">=" | "contains" | "prefix"; value: unknown }>; orderBy?: string; descending?: boolean; offset?: number; limit?: number }, options?: LabOptions): Promise<{ rows: Array<{ [field: string]: unknown }>; revision: number; total: number; next?: number; updated: number; provider: string; app: string; source: string }>
 /** Write to a shared dataset · datasets.write v1 */
 write(input: { name: string; version: number; provider?: string; revision: number; mode: "append" | "replace"; rows: Array<{ [field: string]: unknown }> }, options?: LabOptions): Promise<{ revision: number; updated: number }>
 /** Withdraw published data · datasets.withdraw v1 */
 withdraw(input: { name: string }, options?: LabOptions): Promise<null>
}
interface Lab_gateway {
 /** Read app service · gateway.query v1 */
 query<T = unknown>(input: { name: string; input?: { [field: string]: unknown }; version?: number }, options?: LabOptions): Promise<T>
 /** Run a local action · gateway.action v1 */
 action<T = unknown>(input: { name: string; input?: { [field: string]: unknown }; id?: string; version?: number; correlation?: string }, options?: LabOptions): Promise<T>
 /** Record an event · gateway.emit v1 */
 emit<T = unknown>(input: { name: string; input?: { [field: string]: unknown }; id?: string; version?: number; correlation?: string }, options?: LabOptions): Promise<T>
 /** Publish a change · gateway.publish v1 */
 publish<T = unknown>(input: { name: string; input?: { [field: string]: unknown }; id?: string; version?: number; correlation?: string }, options?: LabOptions): Promise<T>
 /** Check integrations · gateway.inspect v1 */
 inspect<T = unknown>(options?: LabOptions): Promise<T>
 /** Read a private stream · gateway.history v1 */
 history<T = unknown>(input: { name: string; input?: { [field: string]: unknown } }, options?: LabOptions): Promise<T>
 /** Manage collection · gateway.configure v1 */
 configure<T = unknown>(input: { command: "connect" | "test" | "pause" | "resume" | "repair" | "remove" | "exclude" | "retention" | "clear" | "export"; name?: string; agent?: "Codex" | "Claude Code" | "Copilot" | "Antigravity"; repository?: string; days?: number; tools?: Array<string>; session?: string; sequence?: number; before?: number; files?: boolean; deleteHistory?: boolean }, options?: LabOptions): Promise<T>
 /** Find programmable apps · gateway.discover v1 */
 discover(options?: LabOptions): Promise<Array<{ id: string; name: string; capabilities: Array<{ name: string; kind: string; version: number; title: string }> }>>
 /** Use another app · gateway.consume v1 */
 consume<T = unknown>(input: { provider: string; name: string; version: number; op: "query" | "resource" | "subscribe"; input?: { [field: string]: unknown }; cursor?: number }, options?: LabOptions): Promise<T>
 /** Stop following an app · gateway.unfollow v1 */
 unfollow(input: { provider: string; name: string }, options?: LabOptions): Promise<null>
 /** Send to another app · gateway.invoke v1 */
 invoke<T = unknown>(input: { provider: string; name: string; version: number; op: "invoke" | "emit"; input: { [field: string]: unknown }; id?: string }, options?: LabOptions): Promise<T>
 /** Clear test events · gateway.resetPreview v1 */
 resetPreview(options?: LabOptions): Promise<null>
}
interface Lab_pc {
 /** Run a PC operation · pc.execute v1 */
 execute(operation: string, parameters?: { [field: string]: unknown }, options?: LabOptions): Promise<{ exitCode: number; stdout: string; stderr: string; data: unknown; elapsedMs: number; truncated: boolean; simulated: boolean }>
 /** Run on this PC · pc.run v1 */
 run(input: { runtime: "powershell" | "pwsh" | "node" | "python" | "executable"; purpose: string; access: "read" | "change" | "remove"; script?: string; executable?: string; args?: Array<string>; parameters?: { [field: string]: unknown }; workingDirectory?: string; elevated?: boolean; alwaysReview?: boolean }, options?: LabOptions): Promise<{ exitCode: number; stdout: string; stderr: string; data: unknown; elapsedMs: number; truncated: boolean; simulated: boolean }>
 /** Choose a native folder · pc.pickFolder v1 */
 pickFolder(options?: LabOptions): Promise<string | null>
 /** Check PC tools · pc.runtimes v1 */
 runtimes(options?: LabOptions): Promise<Array<"powershell" | "pwsh" | "node" | "python" | "executable">>
}
interface Lab_automations {
 /** Create an automation · automations.schedule v1 */
 schedule(input: { name: string; trigger: { type: "manual" | "once" | "daily" | "interval" | "login" | "startup" | "open" | "resume" | "unlock" | "event" | "file" | "folder" | "dataset" | "newData" | "threshold"; at?: string; weekdays?: boolean; minutes?: number; event?: string; path?: string; above?: number; below?: number; missed?: "latest" | "skip" }; steps: Array<{ id: string; capability: string; input?: { [field: string]: unknown }; when?: { path: string; op: "=" | "!=" | "<" | ">" | "<=" | ">=" | "contains" | "exists"; value?: unknown }; unless?: { path: string; op: "=" | "!=" | "<" | ">" | "<=" | ">=" | "contains" | "exists"; value?: unknown }; retries?: number; timeout?: number; confirm?: boolean; optional?: boolean }>; timeout?: number; budget?: number; meteredCalls?: number }, options?: LabOptions): Promise<{ id: string; name: string; enabled: boolean; trigger: { type: "manual" | "once" | "daily" | "interval" | "login" | "startup" | "open" | "resume" | "unlock" | "event" | "file" | "folder" | "dataset" | "newData" | "threshold"; at?: string; weekdays?: boolean; minutes?: number; event?: string; path?: string; above?: number; below?: number; missed?: "latest" | "skip" }; steps: Array<string>; next?: number; last?: number; issue?: string; busy: boolean }>
 /** Your automations · automations.list v1 */
 list(options?: LabOptions): Promise<Array<{ id: string; name: string; enabled: boolean; trigger: { type: "manual" | "once" | "daily" | "interval" | "login" | "startup" | "open" | "resume" | "unlock" | "event" | "file" | "folder" | "dataset" | "newData" | "threshold"; at?: string; weekdays?: boolean; minutes?: number; event?: string; path?: string; above?: number; below?: number; missed?: "latest" | "skip" }; steps: Array<string>; next?: number; last?: number; issue?: string; busy: boolean }>>
 /** Manage an automation · automations.control v1 */
 control(input: { id: string; action: "pause" | "resume" | "cancel" | "remove" }, options?: LabOptions): Promise<null>
 /** Run an automation · automations.run v1 */
 run(input: { id: string; key?: string }, options?: LabOptions): Promise<string>
 /** Retry a safe run · automations.retry v1 */
 retry(input: { run: string }, options?: LabOptions): Promise<string>
 /** Inspect recent runs · automations.history v1 */
 history(input?: { id?: string; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; flow: string; at: number; trigger: string; state: string; end?: number; issue?: string; steps: Array<{ id: string; capability: string; state: string; at: number; end?: number; attempts: number; issue?: string }> }>>
}
interface Lab_events {
 /** Signal an app event · events.emit v1 */
 emit(input: { name: string; key?: string; data?: { [field: string]: unknown } }, options?: LabOptions): Promise<null>
}
interface Lab_background {
 /** Inspect the background host · background.status v1 */
 status(options?: LabOptions): Promise<{ allowed: boolean; tray: boolean; startAtLogin: boolean; profile: string }>
}
interface Lab_schedule {
 /** Preview a schedule · schedule.next v1 */
 next(input: { trigger: { type: "manual" | "once" | "daily" | "interval" | "login" | "startup" | "open" | "resume" | "unlock" | "event" | "file" | "folder" | "dataset" | "newData" | "threshold"; at?: string; weekdays?: boolean; minutes?: number; event?: string; path?: string; above?: number; below?: number; missed?: "latest" | "skip" }; from?: number }, options?: LabOptions): Promise<number | null>
}
interface Lab_ai_models {
 /** Runtime models · ai.models.list v1 */
 list(options?: LabOptions): Promise<Array<{ id: string; name: string; agent: string; provider: string; model: string; account: string; billing: string; profile: string; active: boolean; local?: boolean; verified: boolean; operations: Array<string>; context?: number; efforts?: Array<string>; issue?: string }>>
}
interface Lab_ai_vision {
 /** Understand images · ai.vision.analyze v1 */
 analyze(input: { route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; images: Array<string>; instructions: string; input?: unknown }, options?: LabOptions): Promise<string>
}
interface Lab_ai_images {
 /** Create an image · ai.images.generate v1 */
 generate(input: { route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; prompt: string }, options?: LabOptions): Promise<{ image: string; model: string }>
 /** Edit an image · ai.images.edit v1 */
 edit(input: { route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; image: string; prompt: string }, options?: LabOptions): Promise<{ image: string; model: string }>
}
interface Lab_ai_audio {
 /** Read text aloud · ai.audio.synthesize v1 */
 synthesize(input: { text: string }, options?: LabOptions): Promise<{ audio: string; format: "wav"; origin: string }>
 /** Transcribe speech · ai.audio.transcribe v1 */
 transcribe(input: { route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; audio: string }, options?: LabOptions): Promise<{ text: string; model: string }>
}
interface Lab_ai_embeddings {
 /** Create embeddings · ai.embeddings.create v1 */
 create(input: { route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; texts: Array<string> }, options?: LabOptions): Promise<{ model: string; space: string; vectors: Array<Array<number>>; tokens?: number }>
}
interface Lab_ai_tasks {
 /** Run a managed task · ai.tasks.start v1 */
 start(input: { route?: string; quality?: "fast" | "balanced" | "high" | "reasoning"; localOnly?: boolean; includedOnly?: boolean; maxCostUSD?: number; minContext?: number; destinations?: Array<string>; objective: string; inputs?: unknown; capabilities?: Array<{ id: string; capability: string; input?: { [field: string]: unknown } }>; images?: Array<string>; output?: { [field: string]: unknown }; passes?: number; maxPaidCalls?: number }, options?: LabOptions): Promise<{ id: string; result: unknown; calls: number }>
 /** Task activity · ai.tasks.history v1 */
 history(input?: { limit?: number }, options?: LabOptions): Promise<Array<{ id: string; appId: string; at: number; end?: number; status: string; route: string; calls: number; images: number; timeline: Array<{ at: number; event: string }>; issue?: string }>>
 /** Stop a task · ai.tasks.cancel v1 */
 cancel(input: { id: string }, options?: LabOptions): Promise<null>
}
interface Lab_calendar {
 /** Read calendar events · calendar.events.read v1 */
 events(input: { from: string; to: string; calendar?: string; connection?: string; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; title: string; start: string; end: string; location?: string; description?: string; allDay?: boolean }>>
 /** Add a calendar event · calendar.events.create v1 */
 create(input: { title: string; start: string; end: string; location?: string; description?: string; calendar?: string; connection?: string }, options?: LabOptions): Promise<{ accepted: boolean; id?: string }>
}
interface Lab_mail {
 /** Find email · mail.messages.search v1 */
 search(input?: { query?: string; connection?: string; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; subject: string; from: string; at: string; preview: string; body?: string; unread?: boolean }>>
 /** Read a message · mail.messages.read v1 */
 read(input: { id: string; connection?: string }, options?: LabOptions): Promise<{ id: string; subject: string; from: string; at: string; preview: string; body?: string; unread?: boolean }>
 /** Save an email draft · mail.drafts.create v1 */
 draft(input: { to: Array<string>; subject: string; body: string; connection?: string }, options?: LabOptions): Promise<{ accepted: boolean; id?: string }>
 /** Send email · mail.messages.send v1 */
 send(input: { to: Array<string>; subject: string; body: string; connection?: string }, options?: LabOptions): Promise<{ accepted: boolean; id?: string }>
}
interface Lab_contacts {
 /** Find contacts · contacts.search v1 */
 search(input?: { query?: string; connection?: string; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; name: string; email?: string; phone?: string }>>
}
interface Lab_tasks {
 /** Read tasks · tasks.list v1 */
 list(input?: { list?: string; includeCompleted?: boolean; connection?: string; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; title: string; done: boolean; due?: string; notes?: string }>>
 /** Create a task · tasks.create v1 */
 create(input: { title: string; notes?: string; list?: string; due?: string; connection?: string }, options?: LabOptions): Promise<{ accepted: boolean; id?: string }>
}
interface Lab_messages {
 /** Find team messages · messages.search v1 */
 search(input: { chat: string; query?: string; connection?: string; limit?: number }, options?: LabOptions): Promise<Array<{ id: string; subject: string; from: string; at: string; preview: string; body?: string; unread?: boolean }>>
 /** Send a team message · messages.send v1 */
 send(input: { chat: string; body: string; connection?: string }, options?: LabOptions): Promise<{ accepted: boolean; id?: string }>
}
interface Lab_repositories {
 /** Read repository issues · repositories.issues.read v1 */
 issues(input: { repository: string; state?: "open" | "closed" | "all"; connection?: string; limit?: number }, options?: LabOptions): Promise<Array<{ number: number; title: string; state: string; url: string; author: string; updated: string; labels: Array<string> }>>
 /** Create an issue · repositories.issues.create v1 */
 createIssue(input: { repository: string; title: string; body: string; connection?: string }, options?: LabOptions): Promise<{ accepted: boolean; id?: string }>
}
interface Lab_devices {
 /** Available devices · devices.list v1 */
 list(options?: LabOptions): Promise<Array<{ id: string; name: string; description: string; input?: { [field: string]: unknown }; output?: { [field: string]: unknown }; access?: "read" | "command"; feature?: string }>>
 /** Read a device · devices.read v1 */
 read(input: { device: string; input: { [field: string]: unknown } }, options?: LabOptions): Promise<unknown>
 /** Control a device · devices.command v1 */
 command(input: { device: string; input: { [field: string]: unknown } }, options?: LabOptions): Promise<unknown>
}
interface Lab_services {
 /** Available service actions · services.list v1 */
 list(options?: LabOptions): Promise<Array<{ id: string; name: string; description: string; input?: { [field: string]: unknown }; output?: { [field: string]: unknown } }>>
 /** Use a service action · services.invoke v1 */
 invoke<T = unknown>(input: { action: string; input: { [field: string]: unknown } }, options?: LabOptions): Promise<T>
}
interface Lab_secrets {
 /** Authorized account references · secrets.references v1 */
 references(input: { capability: string }, options?: LabOptions): Promise<Array<{ id: string; name: string; account: string }>>
}
