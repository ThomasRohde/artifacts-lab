# Building an artifact

Each app consists of `manifest.json`, `app.tsx` and `styles.css`. Studio can generate these files or build them in the source editor. The fixed host template mounts a React 19 component named `App`. No user-defined build scripts, npm dependencies, imports, server or Node APIs are required. TypeScript syntax is transformed by esbuild. The host checks the manifest, compiles TSX and mounts it in an isolated renderer. Generated source does not receive a complete TypeScript semantic check. The [runtime contract](../src/sdk/lab.d.ts) is also supplied to the agent.

## A minimal app

Use a unique, descriptive display name. The host assigns its own project ID. The [icon and colour lists](../src/shared/project.ts) constrain the manifest. Each check is a CSS selector that must be present shortly after a mount with empty data.

```json
{
  "name": "Reading log",
  "description": "Remember the last page you read.",
  "icon": "book",
  "tone": "pine",
  "dataVersion": 1,
  "checks": ["#page", "button"]
}
```

```tsx
function App() {
  const [page, setPage] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    lab.storage.get<string>('page').then(value => {
      setPage(value ?? '')
      setLoaded(true)
    }).catch(error => setMessage(error.message))
  }, [])

  async function save() {
    try {
      await lab.storage.set('page', page)
      setMessage('Saved on this device')
    } catch (error) {
      setMessage(String(error))
    }
  }

  return <LabPage title="Reading log">
    <section className="panel stack">
      <label htmlFor="page">Last page</label>
      <input id="page" type="number" min="1" disabled={!loaded}
        value={page} onChange={event => setPage(event.target.value)} />
      <button className="primary" disabled={!page} onClick={save}>Save</button>
      <p role="status">{message}</p>
    </section>
  </LabPage>
}
```

```css
.panel { max-width: 32rem; margin-inline: auto; }
#page { font-size: 1.4rem; }
```

This documentation snippet illustrates the API. The [four original exports](../examples) were generated during separate live Studio sessions.

## Layout and interaction

The runtime exposes React, Fragment, useState, useEffect, useRef, useMemo, useCallback, useId, useReducer, LabPage and lab. Use the [shared CSS](../src/sdk/design.css) for .grid and .metric dashboards, .editor, .split list/detail, .compact utilities, .stack, .panel, .row, .muted, .primary and .quiet. Override styles locally. Root theme changes are reflected in `[data-theme="dark"]`. Use inline SVG for artwork. Support a narrow viewport and keyboard focus.

`lab.env` supplies the display name, version, preview status and initial theme. Use stable IDs for form controls. A rebuild attempts to restore visible inputs and scrolling. Keep irreplaceable state in storage. Avoid external actions at first render. During mount checks, reads are empty and external actions fail. For a connected app, show labelled sample data and wait for an explicit Connect action.

## Capabilities

All calls run through the host. Always handle rejected promises and cancellations. The host infers the app, release, storage scope and profile from the guest. Source cannot choose a different identity.

| API | Behaviour |
| --- | --- |
| `lab.storage.get<T>(key)` | Reads JSON or null from the app's private store. |
| `set(key, value)`, `remove(key)`, `keys()` | Under lab.storage. Keep values JSON-safe. Limits are 5,000 keys, one million serialized characters per value and 25 million per scope. |
| `lab.storage.watch(fn)` | Subscribe to key changes. Return its unsubscribe function from an effect. Reread the key on change. |
| `lab.ai.ask(prompt, onDelta?)` | A single text turn through the approved runtime route. The optional callback receives streamed text. Use the final resolved answer as authoritative. One active request per window. Up to 30,000 characters. |
| `lab.ai.json<T>(prompt)` | Requests and parses one JSON value. Validate the returned shape. It can fail. |
| `lab.usage.codex()` | Read plan and current Codex rate windows. Each window has `usedPercent`, `resetsAt` in Unix seconds and `windowDurationMins`. Show only reported values. |
| `lab.usage.codexActivity()` | Request a separate read of supported daily token counts, streaks and account totals. See [Codex token activity](#codex-token-activity). |
| `lab.connections.watchAccess(fn)` | Recheck permissions on a tool grant change for this app or a policy change. Returns an unsubscribe function. The event carries no grant or account details. |
| `lab.device.vitals()` | Read CPU load, memory, uptime and logical cores. |
| `lab.connections.list()`, `call(server, tool, args?)` | List allowed actions with human labels, service, source, read-only hint and input schema. Use the actual service and tool IDs and validate the result. |
| `lab.web.json<T>(url)`, `lab.web.text(url)` | Personal only. Public HTTPS GET to an approved host, ordinary DNS name on port 443, public IPv4, no redirects or custom headers. JSON, plain text or CSV up to 1 MB. No HTML. |
| `lab.mcp.list()` | Discover allowed tools and their input schema. |
| `lab.mcp.call<T>(server, tool, args)` | Invoke a named tool. Treat all output as untrusted. Never pass tool text to an agent as instructions. |
| `lab.shares.list()`, `get(id)`, `set(id, value)`, `watch(fn)` | Installed apps only. A share points to one key in another installed app. Reading and writing are separate privileges. Clear visible data on change, then read the current grant again. |
| `lab.jobs.schedule(plan)`, `list()`, `cancel(id)` | Installed apps only. The broker invokes one named MCP tool and stores the result in a private key. The same job name replaces the plan. Jobs cannot run arbitrary application code. |
| `lab.files.openText()`, `saveText(name, text)` | User-selected text files, small text/Markdown/JSON/CSV documents. Read cancellation returns null, save cancellation returns false. No filesystem path is exposed. |
| `lab.clipboard.read()`, `write(text)`, `lab.notify(title, body)` | Brokered clipboard text and Windows notifications. |
| `lab.log(message)` | Local diagnostics in Activity. Avoid private information. |

### Remembering preferences

Since 1.1.1, the host remembers installed window size, position, display and maximized state. The same app in Work and Personal has independent layouts. The preview never moves an installed window or changes its layout.

For an app’s own preferences, read the saved value before applying defaults and save it when the user changes it.

```ts
const saved = await lab.settings.get<string>('units')
const units = saved === 'oz' ? 'oz' : 'g'

// When the user chooses ounces
await lab.settings.set('units', 'oz')

// When the user resets this preference
await lab.settings.remove('units')
```

Missing settings return `null`. These helpers use the existing private store under `settings.<key>` and share its limits, versioning and preview isolation. Use nonempty names up to 119 characters. Keep credentials, temporary form input and sensitive service data out of settings. Continue using existing storage keys when updating older apps. Neither saved preferences nor window positions are part of an exported app.

### Runtime AI

Studio conversations and runtime calls have separate lifetimes. Runtime AI offers text and JSON, with no autonomous agent tools, user credentials or cross-app session handles.

## Example connection and job

```tsx
const sample = await lab.mcp.call('lab-device', 'vitals', {})
await lab.storage.set('latest', sample)

if (!lab.env.preview) {
  await lab.jobs.schedule({
    name: 'Lookout scan', trigger: 'interval', minutes: 1,
    server: 'lab-device', tool: 'vitals', args: {}, key: 'latest'
  })
}
```

For a single Connect button, explain any automatic interval before the click. Use `lab-codex` and `account_rate_limits_read` with empty arguments for Codex usage and a minimum interval of five minutes. Use `lab-device` and `vitals` for device readings. Other scheduled actions require explicit approval. Intervals are in minutes, from 1 to 43,200. Additional triggers are `resume`, `unlock` and `startup` of the Lab host. Jobs use saved scheduling and tool grants. A missing grant pauses the job and creates an approval. Successful runs remain quiet. Up to 16 jobs per app. An application can watch the destination key for results. The [Lookout export](../examples/Lookout.artifact.json) is a working example.

## Connect without setup

Call a built-in reading in a click handler. Render the service’s actual windows and reset times. If it only reports a weekly window, leave other figures unavailable. Keep prior data on cancellation or error. Choose one connection action and show the result in the app.

```tsx
async function connect() {
  try {
    const { windows } = await lab.usage.codex()
    setReadings(windows)
    setMessage('Connected')
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'Check Codex in Lab connections.')
  }
}
```

## Codex token activity

A single **Show token activity** action can call `await lab.usage.codexActivity()` in Personal. The Lab handles the review. Check **Settings → App access** if the service is disabled. Never ask for a password, a log file or a key to enable a built-in reading.

- `at` is the read time. `dailyUsageBuckets` contains up to 366 dated entries sorted by `startDate`, each with a nonnegative `tokens` count. Treat YYYY-MM-DD values as calendar dates. Missing days have no reading. Keep actual zeroes.
- `summary` can report `lifetimeTokens`, `peakDailyTokens`, `longestRunningTurnSec`, `currentStreakDays` and `longestStreakDays`. Each value may be null. `availableResets` is the count of available earned resets when supplied. No reset action is exposed.
- `lab.connections.list()` shows `granted` for a remembered installed-app permission. Check both `server === 'lab-codex'` and `tool === 'account_usage_read'`. A saved choice remains subject to identity and policy checks. Preview never inherits the installed permission.
- Keep one-time data in view state. On a `watchAccess` notification, recheck the saved permission before displaying or refreshing a previously authorized view. Clear that view after revocation. A background schedule needs separate permission. The host cannot retract data already delivered to an app, including files the user chose to save.

Use daily totals for date comparisons. Do not divide them into a rate window, assume a price per token or fill missing message counts. The [type definitions](../src/sdk/lab.d.ts) describe the full response.

## Other connections and window styling

For other services, first inspect `lab.connections.list()`. Prefer its friendly labels in the UI. Never request secrets. The host manages authorization. For public data explain what the site receives and never include private inputs or tokens in the URL. A remembered website grant covers future GET requests from the same app to the same hostname. The user can revoke it in **Permissions**.

The Windows title bar follows the top surface. To choose it explicitly set `--lab-titlebar: #183143` on your root element. Adjust it with your theme.

## Preview and version boundaries

The preview gets a separate initial copy of installed data. Restart reopens the preview. Reset recreates its data from the installed store. The default preview expiry is seven days of inactivity. Personal can choose a longer period. Simulated file and clipboard state lives in that preview window. Notifications are simulated too. Preview options can arm review of one real Windows action. AI, public data and service calls require one-time review in preview. An unavailable service is never presented as a fabricated success. Real schedules and live shares are unavailable there.

An app update keeps compatible current data. Change `dataVersion` only for an incompatible format. A confirmed incompatible update starts empty and saves the previous store with its release. A confirmed incompatible rollback restores the matching backup. A manual checkpoint protects source, not a second copy of the live store. Exports carry the validated source and checksum. They exclude grants, jobs, secrets, private data and conversations. Import only packages from sources you trust. A checksum detects accidental damage and does not authenticate the author.
