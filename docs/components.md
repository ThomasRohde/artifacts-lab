# SDK v2 component gallery

Generated from the same contracts used by Studio. To refresh, run `npm run docs`.

Use these as complete `app.tsx` files. Each component renders in the sandbox. Details and action callbacks use standard React props from [the generated declaration file](sdk-v2.d.ts). Select a component in Explorer to try it. Connection examples need the corresponding operations in [the manifest](sdk.md#manifest).

## Layout

### LabPage

Responsive application page

```tsx
function App() {
  return (
    <LabPage title="Reading list" subtitle="Ideas worth coming back to">
      <p>Four articles saved for later.</p>
    </LabPage>
  )
}
```

### Panel

Group related content and actions

```tsx
function App() {
  return (
    <UI.Panel title="Project notes">
      <p>Agree on a cover and collect the latest illustrations.</p>
    </UI.Panel>
  )
}
```

### Sidebar

Persistent navigation beside the workspace

```tsx
function App() {
  return <UI.Sidebar title="Notebook" items={['Today', 'Bookmarks', 'Archive']} />
}
```

### Toolbar

Wrap controls on narrow screens

```tsx
function App() {
  return (
    <UI.Toolbar label="View options">
      <UI.Search />
      <UI.Filter items={['All notes', 'Pinned']} />
    </UI.Toolbar>
  )
}
```

### Navigation

Horizontal section links

```tsx
function App() {
  return <UI.Navigation items={['Home', 'Reports', 'Settings']} />
}
```

### Tabs

Switch sections with the arrow keys

```tsx
function App() {
  return (
    <UI.Tabs
      items={['Day', 'Week']}
      panels={{ Day: 'Today’s plan', Week: 'Five upcoming meetings' }}
    />
  )
}
```

### Split

Resize with the pointer or arrow keys

```tsx
function App() {
  return (
    <UI.Split initial={38} first={<UI.Sidebar items={['Inbox', 'Saved']} />}>
      <UI.Panel title="Inbox">
        Drag the divider to adjust the reading pane.
      </UI.Panel>
    </UI.Split>
  )
}
```

### CommandPalette

Search and run commands

```tsx
function App() {
  const [view, set] = useState('Choose a command')
  return (
    <>
      <UI.CommandPalette
        shortcut={false}
        actions={[
          { id: 'today', label: 'Jump to today', onSelect: () => set('Today') },
          {
            id: 'all',
            label: 'Show all notes',
            onSelect: () => set('All notes'),
          },
        ]}
      />
      <p>{view}</p>
    </>
  )
}
```

## Data

### DataGrid

Search, sort and edit a paged table

```tsx
function App() {
  const [rows, set] = useState([
    { project: 'Atlas', tasks: 18 },
    { project: 'Field notes', tasks: 7 },
    { project: 'Studio', tasks: 24 },
    { project: 'Weekly review', tasks: 6 },
  ])
  return (
    <UI.DataGrid
      rows={rows}
      label="Projects"
      pageSize={3}
      columns={[
        { key: 'project', label: 'Project', editable: true },
        { key: 'tasks', label: 'Tasks', align: 'right' },
      ]}
      onEdit={(row, field, value) =>
        set(rows.map((r) => (r === row ? { ...r, [field]: value } : r)))
      }
    />
  )
}
```

### Table

Simple table with sortable headings

```tsx
function App() {
  return (
    <UI.Table
      rows={[
        { Item: 'Ticket', Price: 74 },
        { Item: 'Lunch', Price: 18 },
      ]}
      label="Expenses"
    />
  )
}
```

### Tree

Browse hierarchical records

```tsx
function App() {
  return (
    <UI.Tree
      items={[
        {
          id: 'trip',
          label: 'Travel',
          children: [
            { id: 'a', label: 'Tickets' },
            { id: 'b', label: 'Itinerary' },
          ],
        },
      ]}
    />
  )
}
```

### Search

Clearable search field

```tsx
function App() {
  const [query, set] = useState('')
  return (
    <>
      <UI.Search value={query} onChange={set} />
      <p>
        {['Willow', 'Rose', 'Heather']
          .filter((n) => n.toLowerCase().includes(query.toLowerCase()))
          .join(', ')}
      </p>
    </>
  )
}
```

### Filter

Restrict a view to one option

```tsx
function App() {
  return <UI.Filter label="Status" items={['All records', 'Open', 'Closed']} />
}
```

### Pagination

One-based page controls

```tsx
function App() {
  const [page, set] = useState(1)
  return <UI.Pagination page={page} total={84} size={12} onChange={set} />
}
```

### Form

Validate and edit a record

```tsx
function App() {
  const [saved, set] = useState('')
  return (
    <>
      <UI.Form
        fields={[
          { label: 'Project', key: 'name', required: true },
          { label: 'Deadline', key: 'due', type: 'date' },
        ]}
        initial={{ name: 'Atlas' }}
        onSave={(row) => set(JSON.stringify(row))}
      />
      <small>{saved}</small>
    </>
  )
}
```

### DateTime

Native date or time picker

```tsx
function App() {
  return <UI.DateTime label="Reminder" type="datetime-local" />
}
```

## Visualization

### Chart

Line, area, bar or sparkline with accessible values

```tsx
function App() {
  return (
    <UI.Chart
      kind="area"
      label="Orders"
      points={[
        { label: 'Mon', value: 36 },
        { label: 'Tue', value: 41 },
        { label: 'Wed', value: 30 },
        { label: 'Thu', value: 49 },
        { label: 'Fri', value: 60 },
      ]}
    />
  )
}
```

### Gauge

Percent ring

```tsx
function App() {
  return <UI.Gauge value={67} label="Remaining" />
}
```

### Metric

Summary value and optional note

```tsx
function App() {
  return <UI.Metric title="Sessions" value={71} note="Last 30 days" />
}
```

### Heatmap

Activity by date, with gaps for missing data

```tsx
function App() {
  return (
    <UI.Heatmap
      points={Array.from({ length: 140 }, (_, i) => ({
        label: 'Day ' + (i + 1),
        value: i % 13 ? (i * 11) % 19 : null,
      }))}
    />
  )
}
```

### Timeline

A sequence of events with times and details

```tsx
function App() {
  return (
    <UI.Timeline
      items={[
        {
          title: 'Editorial review',
          at: '09:30',
          detail: 'Discuss the initial sketches',
        },
        { title: 'Client call', at: '11:00' },
      ]}
    />
  )
}
```

## Intelligence

### Conversation

Render user messages and streaming Markdown

```tsx
function App() {
  return (
    <UI.Conversation
      messages={[
        { role: 'User', text: 'What is due today?' },
        { role: 'Assistant', text: 'Send the **revised draft** by 16:00.' },
      ]}
    />
  )
}
```

### Composer

Enter to send, Shift+Enter for a line break

```tsx
function App() {
  const [draft, set] = useState('')
  return (
    <>
      <UI.Composer placeholder="Write a local draft…" onSend={(v) => set(v)} />
      <small>{draft}</small>
    </>
  )
}
```

### Attachments

List and remove selected files

```tsx
function App() {
  const [files, set] = useState(['Proposal.pdf', 'Plan.xlsx'])
  return (
    <UI.Attachments
      names={files}
      onRemove={(i) => set(files.filter((_, k) => k !== i))}
    />
  )
}
```

### RoutePicker

Choose an explicit model and billing route

```tsx
function App() {
  return (
    <UI.RoutePicker
      routes={[
        {
          id: 'example',
          agent: 'Assistant',
          provider: 'Example',
          model: 'Standard',
          identity: 'Personal',
          billing: 'Included',
        },
      ]}
    />
  )
}
```

### TaskActivity

Show task steps and allow cancellation

```tsx
function App() {
  const [stopped, set] = useState(false)
  return (
    <UI.TaskActivity
      state={stopped ? 'Cancelled' : 'Preparing'}
      steps={[
        { title: 'Collect sources', state: 'Complete' },
        { title: 'Read notes', state: stopped ? 'Stopped' : 'In progress' },
      ]}
      progress={stopped ? undefined : 60}
      onCancel={stopped ? undefined : () => set(true)}
    />
  )
}
```

### Result

Inspect nested records and arrays

```tsx
function App() {
  return (
    <UI.Result
      value={{
        supplier: 'Acorn Press',
        currency: 'DKK',
        total: 480,
        invoice: { terms: 'Net 30', reference: 'AP-438' },
      }}
    />
  )
}
```

## Connections

### ConnectButton

Select a Lab account and recover from failure

```tsx
function App() {
  const [, set] = useState('')
  return (
    <UI.ConnectButton
      label="Connect calendar"
      capability="calendar.events.read"
      onReady={(account) => set(account.name)}
    />
  )
}
```

### AccountPicker

Choose an available account

```tsx
function App() {
  return (
    <UI.AccountPicker
      accounts={[
        { id: 'one', name: 'Team calendar', account: 'Example' },
        {
          id: 'two',
          name: 'Old calendar',
          connected: false,
          issue: 'Sign-in expired',
        },
      ]}
    />
  )
}
```

### Availability

Explain availability and the next step

```tsx
function App() {
  return (
    <UI.Availability
      name="Calendar"
      available={false}
      recovery="Choose an account or import a calendar."
    />
  )
}
```

### PermissionRequest

Explain a sensitive operation before requesting it

```tsx
function App() {
  const [detail, set] = useState('Read the selected file')
  return (
    <UI.PermissionRequest
      action="Review"
      detail={detail}
      onRequest={() => set('Ready for host review')}
    />
  )
}
```

## Documents

### Markdown

Render GFM without active HTML or remote images

```tsx
function App() {
  return (
    <UI.Markdown
      text={
        '## Field notes\n\n**Next steps**\n\n- Review the draft\n- Share the findings'
      }
    />
  )
}
```

### Code

Highlighted code or editable text

```tsx
function App() {
  const [code, set] = useState('const total = 16 + 4')
  return (
    <>
      <UI.Code value={code} rows={4} onChange={set} />
      <UI.Code value={code} language="typescript" />
    </>
  )
}
```

### DocumentPreview

Preview text, Markdown, tables or a PDF page image

```tsx
function App() {
  return (
    <UI.DocumentPreview
      name="Notes.md"
      format="md"
      text={'**Workshop**\n\nA conversation about accessible design.'}
    />
  )
}
```

### Image

Local images with zoom and fit

```tsx
function App() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#a5dff2'
  ctx.fillRect(0, 0, 300, 150)
  ctx.fillStyle = '#ffbf3b'
  ctx.beginPath()
  ctx.arc(218, 60, 29, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#315aa7'
  ctx.fillRect(0, 82, 300, 68)
  return <UI.Image alt="Blue sky over the water" src={canvas.toDataURL()} />
}
```

### Audio

Native controls for local recordings

```tsx
function App() {
  const bytes = new Uint8Array(4044)
  const head = atob(
    'UklGRsQPAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAPAAA=',
  )
  for (let n = 0; n < 44; n++) bytes[n] = head.charCodeAt(n)
  for (let n = 0; n < 4000; n++)
    bytes[n + 44] =
      128 + 18 * Math.sin(n * 0.3456) * Math.sin((n * Math.PI) / 4000)
  const clip = 'data:audio/wav;base64,' + btoa(String.fromCharCode(...bytes))
  return <UI.Audio src={clip} label="Test tone" />
}
```

## Automation

### ScheduleEditor

Set a trigger and missed-run handling

```tsx
function App() {
  return (
    <UI.ScheduleEditor
      value={{ type: 'daily', at: '07:30', weekdays: true }}
      types={['daily', 'interval', 'manual']}
    />
  )
}
```

### StepEditor

Add, review and reorder workflow steps

```tsx
function App() {
  return (
    <UI.StepEditor
      operations={['settings.get', 'data.set', 'notifications.show']}
      steps={[
        { id: 'step1', capability: 'settings.get', input: { key: 'mode' } },
      ]}
    />
  )
}
```

### RunHistory

Inspect workflow results

```tsx
function App() {
  return (
    <UI.RunHistory
      runs={[
        { id: 'a', trigger: 'Daily', at: Date.now(), state: 'Completed' },
        {
          id: 'b',
          trigger: 'Manual',
          at: Date.now() - 86400000,
          state: 'Interrupted',
        },
      ]}
    />
  )
}
```

## Interaction

### Dialog

Native modal with focus management

```tsx
function App() {
  const [open, set] = useState(false)
  return (
    <>
      <button onClick={() => set(true)}>Details</button>
      <UI.Dialog title="Details" open={open} onClose={() => set(false)}>
        Press Escape to close.
      </UI.Dialog>
    </>
  )
}
```

### ContextMenu

Open by click, keyboard or right-click

```tsx
function App() {
  const [status, set] = useState('')
  return (
    <>
      <UI.ContextMenu
        items={[
          { id: 'pin', label: 'Pin to top', onSelect: () => set('Pinned') },
          { id: 'unpin', label: 'Unpin', onSelect: () => set('Unpinned') },
        ]}
      />
      <small>{status}</small>
    </>
  )
}
```

### Notice

In-app notification with optional action

```tsx
function App() {
  return (
    <UI.Notice
      title="Review needed"
      detail="Check the destination before sending."
      kind="warning"
    />
  )
}
```

### Toast

Temporary message with undo

```tsx
function App() {
  const [hidden, set] = useState(false)
  return (
    <>
      <button onClick={() => set(true)}>Archive note</button>
      {hidden && (
        <UI.Toast
          message="Note archived"
          onUndo={() => set(false)}
          onClose={() => set(false)}
        />
      )}
    </>
  )
}
```

### Loading

Progress or waiting indicator

```tsx
function App() {
  return <UI.Loading label="Reading…" value={54} />
}
```

### Empty

Helpful empty state

```tsx
function App() {
  return (
    <UI.Empty title="No documents" detail="Choose a file to start reading." />
  )
}
```

### ErrorState

Display the error and recovery guidance

```tsx
function App() {
  return (
    <UI.ErrorState
      error={{ message: 'Calendar unavailable', recovery: 'Check your sign-in.' }}
    />
  )
}
```

### Confirm

Ask before a consequential action

```tsx
function App() {
  const [status, set] = useState('')
  return (
    <>
      <UI.Confirm
        label="Remove"
        title="Remove this note?"
        detail="This affects the current collection."
        destructive
        onConfirm={() => set('Removed')}
      />
      <small>{status}</small>
    </>
  )
}
```
