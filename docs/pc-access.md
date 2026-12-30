# PC Access for SDK 2

> This guide describes Desktop unless stated otherwise. See [Work setup](work.md) for browser capabilities, client keys and policy differences.

An app can package a small Windows program alongside its UI. Lab reviews each request in a trusted window, starts an approved program and reports its progress. The same facility powers [Tune my PC](tune-my-pc.md), [Process Lens](../apps/processes) and [Toolbox](../apps/toolbox). No new SDK version or migration is required.

## Try it in Studio

> Build a Windows app that measures space used by a folder and its subfolders. Let me choose the folder. Show partial counts while it scans and add a Stop button. Skip links, cloud placeholders and inaccessible files, show omissions and disclose whether the size is logical or allocated. Don't change anything.

1. Ask Studio for the app. A recursive inventory needs PC Access. An ordinary document import should use a document picker.
2. Open the source editor. Read the operation's entry file, any helpers and the parameters the UI sends. Compare the changes during installation. A helper can do as much as the main script.
3. Preview normally to exercise the UI against fixtures. To run real code, use **Try one real operation** in the preview controls. Trigger the operation yourself. Review the real program, account and path and choose **Allow once** if appropriate. Use a disposable folder. A live test can affect Windows even though preview data is separate.
4. Install and repeat. Preview approval expires without granting installed access. **Always allow this operation** binds a new approval to this installation, build, program and exact inputs. A different folder asks again. A recursive call only needs one decision for the tree.
5. In **Permissions**, revoke an operation or turn off PC Access for the app. In **Activity**, stop a running operation. Review the recent outcomes in the app's permissions. Stopping cannot reverse work already done.

**Trust the code before running it.** A program runs with your Windows account's rights. Even code labelled “Inspect” could change files, access other data readable by the account or use the network. The folder picker supplies a path. Windows does not confine the process to it. Refuse unexplained command strings, imported executables and programs that fetch code to run. Use separate Windows accounts for separate OS trust boundaries.

## Add a named operation

This fragment fits the [SDK 2 manifest](sdk.md). In a source folder place `count.ps1` in `pc/`. In a portable artifact its contents go in `source.native["count.ps1"]` along with the UI source. The build hashes the entire source. Check [the export format](../src/shared/project.ts) before hand-authoring an archive.

```json
{
  "capabilities": {
    "required": ["pc.execute", "pc.pickFolder"],
    "optional": ["pc.runtimes"]
  },
  "pc": {
    "operations": [{
      "id": "count",
      "purpose": "Count files at the top level of the chosen folder",
      "runtime": "powershell",
      "file": "count.ps1",
      "access": "read",
      "timeoutMs": 60000,
      "inputSchema": {
        "type": "object",
        "properties": { "path": { "type": "string", "minLength": 1, "maxLength": 4096 } },
        "required": ["path"],
        "additionalProperties": false
      }
    }]
  }
}
```

```powershell
$folder = [string]$LabInput.path
Write-LabProgress 0 'Counting top-level files'
$total = 0
foreach ($file in [IO.Directory]::EnumerateFiles($folder)) {
    $total++
}
Write-LabResult @{ files = $total }
```

Use the app's own controls to start a request and abort it. Check `simulated`, the exit code and the data shape before showing results.

```ts
async function countFiles(signal: AbortSignal, show: (text: string) => void) {
  try {
    const path = await lab.pc.pickFolder()
    if (!path || signal.aborted) return
    const r = await lab.pc.execute('count', { path }, {
      signal,
      timeoutMs: 60000,
      onProgress(e) {
        if (e.type === 'progress' && e.text) show(e.text)
      }
    })
    if (r.simulated) return show('Preview sample')
    const data = r.data as { files?: number } | null
    if (r.exitCode !== 0 || r.truncated || !Number.isSafeInteger(data?.files))
      return show('No complete count. Check folder access.')
    show(String(data!.files) + ' files')
  } catch (e) {
    const err = e as LabError
    show(err.code === 'CANCELLED' ? 'Stopped' : err.message)
  }
}
```

Create an `AbortController` for the job and pass its `signal`. Call `abort()` on Stop or component cleanup. Don't quietly start another scan after a denial. Use `lab.pc.runtimes()` for availability hints. It reports discoverable runtimes, without testing their execution or confirming permission.

## Runtimes and packaging

| Runtime | Entry and input |
| --- | --- |
| `powershell` | System Windows PowerShell, `.ps1`. Lab provides `$LabInput`, `Write-LabProgress` and `Write-LabResult`. Use `$PSScriptRoot` for helpers. |
| `pwsh` | PowerShell 7 when installed. Same script contract. |
| `node` | `.mjs`, `.cjs` or `.js`. Read one UTF-8 JSON object from standard input until EOF. Use relative imports from the entry file. Requires a local Node executable. |
| `python` | `.py`. Use `json.load(sys.stdin)`. Lab requests UTF-8, unbuffered I/O, no bytecode writes and no user site. Requires an actual Python installation. |
| `executable` | Use `executable` with a local absolute Windows `.exe` path or name. Supply separate `args`. Review the resolved file and SHA-256. |

The default working directory is a disposable job folder. For named operations `workingDirectory` can be a literal local folder or `{"parameter":"path"}`. Do not rely on the current directory for library loading. For executable arguments use individual strings or a scalar parameter reference, such as `["--format","json",{"parameter":"file"}]`. Lab passes Windows arguments without invoking a shell. The target program still interprets its own options. Validate each value for its intended use. Keep dynamic values out of script text. An interpreter with command options can run arbitrary code.

Source packages support up to 48 operations and 36 uniquely named plain-text files, including scripts, helper source such as C#, modules and configuration. Put them directly under `pc/`, with no subfolders or paths in the manifest file field. The [validator](../src/core/pc-spec.ts) limits each to 300,000 characters and their combined JSON to 600,000. See the [extension list](../src/contracts/pc.ts). Lab does not ship opaque binaries inside an artifact or install dependencies on demand. An installer or application owner can provide local programs separately. All required files, including helper changes, travel with Studio drafts, checkpoints, installation and export. Never embed credentials.

For Personal foreground work, declare `pc.run` to request a separately reviewed inline operation. This example only asks for the version of a locally installed program.

```ts
const version = await lab.pc.run({
  runtime: 'executable',
  executable: 'node.exe',
  args: ['--version'],
  purpose: 'Show the installed Node.js version',
  access: 'read'
})
```

For an inline script supply `script` and JSON `parameters` in place of `executable` and `args`. Prefer named operations for reusable tools, reviews and updates.

## Progress and results

Use UTF-8 output. One JSON object on stdout is enough for a small result. For progress or mixed output emit one frame per line in this format. JSON-encode values and batch updates.

```text
::lab::{"type":"progress","percent":30,"text":"Checking folders","data":{"files":3100}}
::lab::{"type":"result","data":{"files":10000}}
```

PowerShell's two helpers produce these frames. `onProgress` also receives `started` with the process ID, `stdout` and `stderr` messages. A second result or malformed frame fails the request. The final object includes `exitCode`, `elapsedMs`, `stdout`, `stderr`, `truncated`, `data` and `simulated`. A program may exit with an error after some work succeeded. A broker error rejects with a [LabError](sdk-v2.d.ts). Show partial results as partial, provide a retry and recheck targets before editing anything.

The host accepts at most four concurrent jobs per profile and two per app. One supervised job has at most 48 processes, 1.5 GiB job memory, 30 minutes and 16 MiB combined output. The broker bounds progress at 24,000 frames. Keep each structured update within 262,144 serialized units and the final data within 2,800,000, subject to the SDK JSON limits. Each plain stream retains up to 524,288 characters. Use shorter timeouts for interactive checks. Workflows and Gateway clients can impose shorter deadlines.

## What a decision covers

| Decision | Consequence |
| --- | --- |
| Standard app | No native execution without a declared PC capability. Choosing a folder never grants execution. |
| Allow once | Just this invocation, in the chosen profile. |
| Always allow | Exact app, build, operation, sources, resolved executable digest, arguments, working directory, inputs and calling context. A build or program update asks again. |
| YOLO | The separate **Include PC Access** opt-in applies to eligible foreground calls in this Personal app window. Use it only with software you would trust to run directly. It can change or delete data without another prompt. |
| Fresh review | `alwaysReview: true`, `access: "remove"` and `elevated: true` require a fresh decision. Those labels tell Lab what to ask. They cannot constrain what code actually does. |
| Administrator | A fresh decision plus Windows elevation for a single job. Lab stays unelevated. Declining or changing to a different Windows identity prevents execution. |

A regular YOLO decision does not opt into PC Access. The host checks policy and identity even when a grant matches. Directories, data accessible at runtime, dynamic libraries, network responses and executable dependencies can change between calls. A remembered decision trusts the reviewed code to handle those changes safely. Reserve it for predictable jobs.

Lab starts `LabPc.exe` over private streams. The runner verifies the program and temporary sources, holds them open, clears the inherited environment and supplies system locations, user folders and a small set of runtime settings. No inherited provider keys, user PATH, package manager or agent variables are needed. A [Windows job object](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) tracks ordinary descendants for cancellation, timeout and parent exit. It cannot reverse completed work or prevent use of other services. Applications can access Windows data and credentials available to the account. Never put secrets in source files, command lines, parameters, logs, screenshots or results. Secret detection is incomplete.

Windows decides which programs and scripts can run. Check installed tools, [PowerShell execution policy](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_execution_policies) and organization controls if a script fails. Some policies require signed scripts or prohibit runtime compilation. Leave those controls intact. Launch Lab normally. If the host itself is elevated the worker will refuse to start. Lab uses [Windows runas](https://learn.microsoft.com/en-us/windows/win32/shell/launch) for an approved administrator job. It retains no elevation token.

## Background and Gateway

A scheduled operation requires `background: true` on both the app and the named operation, profile permission and a separate [workflow](automation.md) review. Elevation, inline scripts and remove operations require the foreground.

For a fixed report, see [Tune's manifest](../apps/tune/manifest.json) and [capacity.ps1](../apps/tune/pc/capacity.ps1). The app explicitly publishes `storage.capacity` as an action with `handler: "pc"`, `operation: "capacity"`, `sensitivity: "sensitive"` and a closed `resultSchema`. The Gateway service must also declare background availability. The action only accepts an empty object, uses an inspection operation without elevation or dynamic arguments and returns a validated result. It cannot proxy a script, an arbitrary executable, process output or user-selected paths. Lab requires a separate native approval scoped to that registration. The app can remain closed. Gateway YOLO cannot bypass either sensitive review.

In **Connections → Gateway** enable the service and approve only that action for a **Command line** client. Run this with the host running. Substitute the stable app ID from Connections when multiple installations share a title. With multiple clients supply the intended `--client` ID.

```powershell
$lab = Join-Path $env:LOCALAPPDATA 'Artifacts Lab\Profiles\Personal\Gateway\LabGateway.exe'
& $lab capabilities tune-my-pc --json
& $lab invoke tune-my-pc storage.capacity --json --timeout 45000
```

Review the client name, app and program in Lab. A successful response contains only `volumes`, `capacity` and `available` (bytes for sizes). To stop access, revoke the client. Disable PC Access in the app's permissions to stop native work and clear its PC approvals.

Work starts disabled and requires a [machine policy](profiles.md#native-code-in-work) pinning the program, app and build. See the [security model](../SECURITY.md) for what profile separation can guarantee.
