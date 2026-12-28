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
