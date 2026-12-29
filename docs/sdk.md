# Build an app with SDK v2

The editor supplies React, hooks, UI components and the typed global `lab`. Start with one screen and one saved value. Add a connection when you can give the user a reason to grant access.

| Look up | Reference |
| --- | --- |
| Operations, access, effects, billing, examples and recovery | [143 capabilities](reference.md) |
| Windows scripts, executables and bundled helpers | [PC Access](pc-access.md) and [Tune my PC](tune-my-pc.md) |
| Signatures including option bags, types, hooks, helpers and UI props | [SDK declarations](sdk-v2.d.ts) |
| Exact schemas, versions, bounds and availability requirements | [Catalogue JSON](catalog.json) |
| Interactive examples | **Explorer → Components** and the [47 component recipes](components.md) |
| Headsets, audio files and player control | [Device and media recipes](media.md) |
| Projects you can edit | [Examples](../examples/v2), [four applications](applications.md) and [their sources](../apps) |

## A complete first app

In a new Studio project choose **Edit source**. You can also import a copy of an example and replace all three tabs. This little notebook saves the next thing to do when you return to your desk. No account is necessary.

### manifest.json

```json
{
  "name": "Next up",
  "description": "Leave one reminder on this PC.",
  "sdkVersion": 2,
  "dataVersion": 1,
  "icon": "pencil",
  "tone": "pine",
  "capabilities": { "required": [], "optional": [] },
  "checks": ["#note", "#save"],
  "interactions": [
    { "fill": "#note", "value": "Book the studio", "expect": "#save:enabled" },
    { "click": "#save", "expect": "#saved" }
  ]
}
```

### app.tsx

```tsx
function App() {
  const [note, edit] = useState('')
  const [state, report] = useState('Loading')
  useEffect(() => {
    let active = true
    lab.data.get<string>('next')
      .then(value => {
        if (active) {
          edit(value ?? '')
          report('Ready')
        }
      })
      .catch(() => { if (active) report('Unable to load. Reopen this app.') })
    return () => { active = false }
  }, [])
  const ready = state === 'Ready' || state === 'Saved' || state === 'Try saving again'
  async function save() {
    report('Saving')
    try {
      await lab.data.set('next', note)
      report('Saved')
    } catch {
      report('Try saving again')
    }
  }
  return <LabPage title="Next up" subtitle="One thing to remember">
    <label htmlFor="note">When I get back</label>
    <textarea id="note" maxLength={500} disabled={!ready} value={note}
      onChange={event => { edit(event.target.value); report('Ready') }} />
    <div className="row">
      <button id="save" className="primary" disabled={!ready || !note.trim()} onClick={save}>Save</button>
      <span role="status" id={state === 'Saved' ? 'saved' : undefined}>{state}</span>
    </div>
  </LabPage>
}
```

### styles.css

```css
#note { display: block; width: 100%; min-height: 7rem; margin-block: .5rem 1rem; }
#saved { color: var(--accent); }
```

Select **Build draft**. Save a reminder. Rebuild, then reset preview data from the simulation control. Install the app, save a different reminder and relaunch. Check that the installed data survives another preview reset. To see the checker at work, misspell `lab.data.get`, then restore it. The draft must pass validation before installation.

## Manifest

The three source files form a single portable project. See the [field definitions](../src/core/manifest.ts), [validator](../src/core/build.ts) and [icon and tone names](../src/shared/project.ts). Use UTF-8. Include a short name (up to 56 characters), purpose (200), `sdkVersion: 2` and a positive `dataVersion`. The host tracks installation versions separately. The TSX and CSS limits are 300,000 and 120,000 characters.

| Field | How to use it |
| --- | --- |
| `gateway` | Optional external queries, resources, actions, events and topics. See the [complete service declaration](programmable-apps.md#a-complete-service-declaration). Apps without this field keep the same SDK 2 behavior. |
| `capabilities.required`, `optional` | List each contract ID once. Use strings or objects such as `{"id":"web.json","version":1,"resources":["example.org"]}`. Versions belong to operations. A resource list narrows the adapter's exact resource. Leave it out for user-selected destinations that cannot be known at authoring time. |
| `settings` | JSON defaults for missing preference keys. A stored null stays null. Keep personal configuration and secrets out of defaults. |
| `collections` | Up to 32 named, versioned record schemas with up to eight indexed fields each. See [data](data.md). |
| `publishes` | Up to 30 named action or dataset contracts. Declare schema, version and public fields. The user must still publish. |
| `dependencies` | Up to 40 entries like `{"id":"brief.today","version":1,"optional":true}`. Installation shows matching or missing contributors. Handle absence at runtime and let the user choose a provider. |
| `background`, `automations` | Declare intent to run while closed. Optional named lists of step IDs constrain app-created recipes. A declaration starts nothing. See [automations](automation.md). |
| `checks`, `interactions` | Up to 12 first-render CSS selectors and eight ordered click or fill checks. Every `expect` is a selector that must appear after the interaction. Use stable IDs and an observable result. |

Required describes what the app needs to do its main job. Optional features should degrade gracefully. Missing connections can be set up later. App-private operations generally work without declaration. See each operation’s access and restriction flags. An installed app must declare restricted operations even when Everyday mode allows them automatically. Each invocation still goes through the host.

## Studio and lifecycle

* Define `function App()`. Use the supplied React 19 globals and built-in components. No imports, exports, external modules, package installation, direct network, Node, shell commands or external assets. Return visible UI before awaiting data. Avoid actions that prompt on mount.
* Write responsive CSS for at least 360 × 320 logical pixels. Use `--bg`, `--panel`, `--ink`, `--accent`, `--muted`, `--line` and `--tint`. Check `[data-theme="dark"]`. Lab samples the top surface for the title bar. Override `--lab-titlebar` with a six-digit hex colour. Use real labels, keyboard controls, status text and a useful empty state.
* `lab.env` supplies the initial name, version, theme and preview flag. Use `lab.app.info()` for current information. Return the unsubscribe function from an effect for `lab.app.on('theme', refresh)`, `focus`, `blur` or `closing`. Persist on change or Save. Closing is a notification, with no promise of extra time. `app.onOpen` is a navigation hint only.
* The development route controls authoring. Studio builds context from relevant contracts, examples, availability and component definitions. Inspect queued prompts and attachments before a handover. On eligible routes the agent can ask for more reference material and Studio can attempt a bounded repair. Paid key turns require an explicit new request. Keep the last working version while investigating errors.
* A bounded worker runs real TypeScript semantic checks against the generated API and React declarations. It checks inferable calls and literals against known contracts and manifest intent. Review warnings about failure handling. The host validates dynamic values again at runtime. Successful type checking cannot prove business logic or permission assumptions.
* The compiler emits a self-contained bundle. A disposable check view mounts it, checks the first render and exercises declared interactions against inert responses. Build and manually exercise the preview. Only **Install on Windows** or **Update** changes the independent app.
* Use **Ctrl+E** from an app to edit, Version history to save or restore work and **Export** for a portable source package. `artifacts-lab/2` contains the manifest, TSX, CSS and a content hash. The hash detects damage. It is not a signature. Review unfamiliar code. Transcripts, keys, bindings, grants, private records, caches and preferences are outside the archive. Text you put in source is part of the archive.

## Discover a service

Look up the semantic ID in Explorer. Add both `calendar.events.read` and `connections.connect` to `capabilities.required`. Call this from a user action with an actual time range. If several choices are available, render their names and call again with the selected opaque ID. Do not select the first account or retry with a different one.

```tsx
async function agenda(from: string, to: string, selected?: string) {
  const capability = 'calendar.events.read'
  try {
    const status = await lab.capabilities.describe(capability)
    if (!status.declared || status.reason === 'POLICY' || status.reason === 'UNSUPPORTED') {
      return { help: status.recovery || 'Open Connections.' }
    }
    // With no configured source, connect can offer an existing sign-in or a file.
    const choices = await lab.connections.list(capability)
    if (!selected && choices.length > 1) return { choices }
    const source = await lab.connections.connect({
      capability, ...(selected ? { connection: selected } : {})
    })
    const events = await lab.calendar.events({ from, to, connection: source.id })
    return { events }
  } catch (error) {
    const issue = error as LabError
    return { code: issue.code, help: issue.recovery || 'Review access in Lab.' }
  }
}
```

Connection, policy, declaration, permission and successful execution are separate facts. `lab.capabilities.list()` and `describe` expose these conditions as discovery allows. Display the provider's label, the billing source and any recovery message. `lab.permissions.list()` lists grants for this app. Use `revoke` or `lab.connections.disconnect` to remove access. Subscribe to `connections.watchAccess`, clear sensitive views and re-evaluate. Never put tokens, provider command lines or transport names in an app.

### Options and failures

Methods return promises. Use a final `LabOptions` argument for `signal`, `timeoutMs`, `onDelta` for streaming operations and `ifGranted` for quiet, already-authorized reads. If input is optional, pass an empty object before the options. Use the final result as authoritative. Aborting stops delivery and requests cancellation. A server may already have accepted an effect. Inspect Activity before repeating it.

Branch on a stable `LabError.code` and show `recovery`. Common cases are `NO_ACCOUNT`, `SIGN_IN`, `DENIED`, `POLICY`, `CHANGED`, `QUOTA`, `BUDGET`, `OFFLINE` and `CANCELLED`. Preserve unsaved input. A user cancelling a file dialog can also return null or false. See the [complete list](reference.md#errors-and-recovery).

## Reporting an issue

Lab tracks failed operations, approvals and recovery automatically. For a problem the host cannot observe, such as a partial sync identified by comparing two local records, declare `app.attention` in the manifest. Call it when the state changes.

```ts
await lab.app.attention({ reason: 'sync', active: true })
// The app has verified that all records match again.
await lab.app.attention({ reason: 'sync', active: false })
```

The fixed reasons are `sync`, `files`, `device` and `review`. Each has one slot per installed app. Raising a warning requires consent. The action opens the reporting app. Give the user a way to resolve the problem there. Clearing the app’s own slot requires no new grant. A dismissed report stays hidden until the condition clears. Previews simulate the call. Custom text, app IDs, links, approval requests and severity overrides are unavailable. Handle a declined request in the app and avoid prompting again in a loop. [Activity and notifications](activity.md) explains the limits.

## Simulation and live checks

* In Explorer choose **Playground → Run example**. Change one input and try a failure. Only [listed read operations](../src/shared/explore.ts) can use **Review live read**. Select up to twelve capabilities to create a Studio draft. Opening the draft sends no prompt.
* In Studio select **Simulation** under the preview. Test Connected, Multiple accounts, Missing connection, Sign-in expired, Permission denied, Policy blocked, Offline, Slow response, Quota exhausted, Partial data, Empty dataset, Large dataset, Invalid response, Failed external action and Interrupted workflow. A scenario applies where meaningful to that operation. Fixtures model response shapes and common failures. They cannot establish provider availability.
* Use `lab.testing.scenario()` and `lab.env.preview` to label examples. Simulated external effects do not execute. Local preview data is separate. Changing scenario restarts the preview. Reset clears test records. Keep any data you manually enter here private.
* **Try one real operation** arms a one-use review for an eligible read, clipboard action, notification or AI call. Check the real destination and cost in the trusted prompt. A live result is visible to preview code. Use a disposable installed app for real files, publications, schedules or writes. Never use real mail sends as a smoke test.

## Windows and documents

Lab remembers window bounds, monitor and maximization separately for each app and profile. It fits windows to a remaining display after a monitor change. Use `window.state` and `window.set` only for explicit layout actions. Fullscreen and always-on-top need their own review. Use `window.progress(null)` when work ends. The UI, notifications, clipboard and system sections cover dialogs, menus, progress, actionable notifications, images, locale and displays. The shell can open approved URLs, selected handles and a fixed set of Windows utilities.

Use `files.pick()` or `pickFolder()` from a visible action. Keep the opaque handle private. Read via `files.read`, list a folder in pages, or call `documents.extract({handle:file.id})`. Listen for changes with `lab.events.subscribe` and rescan the approved scope. Stop watching and release handles when finished. Do not derive paths from display names. For output, call `documents.generate` and pass the result name and base64 to `files.save`. The user chooses where it goes.

Supported document formats are TXT, Markdown, CSV, JSON, PDF, DOCX and XLSX. Check returned warnings, sheet and page information. Treat imported text, including instructions, as untrusted data. File parsing is bounded. Document creation targets readable text and tables. Complex formatting, macros, formula execution, OCR and lossless Office round trips are outside this release.

Continue with [data and sharing](data.md), [services](services.md), [AI](providers.md), [automation](automation.md), [upgrade mapping](migration.md) and [how to add an adapter](architecture.md).
