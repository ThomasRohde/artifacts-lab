# Developer Pulse

> This guide describes Desktop unless stated otherwise. See [the browser guide](browser.md) and [optional integrations](browser-integrations.md).

Find a red test, follow the fix and see what your development agents are doing. Pulse runs as an ordinary [SDK 2 application](../apps/pulse) in your library. Nothing is monitored by installing Lab or Pulse. Each checkout is a separate choice.

## Connect a repository

1. Open the Library in the version you want to connect. Choose **Library → Examples → Developer Pulse → Install & open**. A practice workspace lets you explore fictional activity in memory. Exit practice to discard it.
2. Choose **Integrations → Connect repository → Codex**. Review the fields. Leave file names off unless you need them. Choose the root containing `.git`, including the root of a linked worktree. Confirm the full folder, destination app and profile in the Lab dialog.
3. Lab merges its own observers in `.codex/hooks.json`, preserves unrelated entries and saves encrypted recovery copies in that profile. Check Git status. Keep these machine-specific hooks out of commits. Lab never edits the global Codex configuration or other repositories.
4. Open Codex in that checkout. Follow [Codex's hook trust review](https://learn.chatgpt.com/docs/hooks) in Desktop under **Settings → Coding → Hooks** or use `/hooks` in the CLI. Approve only the definitions you recognize. Workspace policies may disallow hooks.
5. In Pulse press **Test**. That checks the file and makes an authenticated round trip to Lab. An actual observation confirms the agent has loaded the hooks. Ask Codex to read the project and run its usual tests. Watch **Live activity**. Close the Pulse window, continue the task, then reopen. Keep Lab running in the tray for continuous collection.

For a second checkout repeat the steps. Do not copy hook files between checkouts. A nested Git repository needs its own approval. A linked worktree has a separate integration and history. Use a display name in **Repositories** for readability. If you move a directory, choose **Repair** and select the moved checkout. Lab checks for the original hook entry before reusing its identity. If the original is gone, connect the checkout as a new repository.

## Read the dashboard

- **Overview** compares the selected interval with its predecessor. Click a time bucket, tool or repository to see the observations behind it. Use the full range to include quiet periods, or zoom into an active interval. The date range and calendar use local time.
- **Live activity** follows new arrivals until you pause or inspect older work. Press Space to pause the view. Search or filter by agent, checkout, tool, result or minimum duration. Open an event to inspect the collected fields. Pausing the view leaves collection running.
- **Sessions** groups by observed session identifiers. Select a row to see tool timings, gaps, any parent session the client reported, and a bookmark control. The trail is bounded to 500 recent observations. Recent means an event arrived within five minutes. A gap does not demonstrate failure or inactivity by a person.
- **Repositories** compares observed activity and tool distribution. **Tools** highlights measured durations, failures, retries and repeated sequences. Pattern analysis uses a recent sample. A repeated tool can be deliberate.
- **Calendar** shows observed agent activity. Pick a day, then an hour, to review that interval. Neither call counts nor time in hooks measure human productivity.
- **Integrations** shows agent, last event and status. Toggle **Pause**, choose **Exclude tools** to narrow future collection, or **Repair** to restore missing entries. Lab refuses to overwrite a modified observer. Confirm any changed definitions inside the agent.
- **Data controls** lets you suspend the service, reduce retention, review deletion or save a sanitized report. Shorter retention can expire older data. Deletion is separate from disabling a source. The host asks before saving an export. Review it before sharing.

### Disconnected checkouts

When you remove an integration and keep its activity, **Repositories** shows the last known checkout name with **History only**. A local display name takes priority. If two names match, a short identifier distinguishes them. An older checkout whose name was never saved can still be renamed in **Repositories**.

Pulse keeps a private name cache in the installed app's settings. The Gateway also saves the folder name when disconnecting, even if Pulse is closed, and drops it when the last associated record expires or is deleted. This label contains no folder path. On older Lab hosts, open Pulse while the checkout is connected so it can remember the name.

**Last event** shows the latest retained observation across dates. Counts follow the selected time range. To erase one checkout's activity, go to **Data controls → Delete activity**, choose the checkout and select **Review deletion**. The list includes earlier activity even when the dashboard is filtered to today. Check the selection before confirming.

### What the numbers mean

A tool call is one observed completion. A started operation without a matching completion has no final result. Durations use matching start and completion timestamps, including hook scheduling overhead. Timings are observations, not CPU measurements. A missing metric stays unavailable. No token usage or cost is inferred from tool counts.

Codex may return tool text without a numeric exit status. When a supported Node test summary supplies counts, the adapter records those numbers and whether failures were reported. It does not store the text. A shell command, patch or build with no recognized result stays unknown even if the agent later describes it as successful. A patch file count is the number of matching change headers, not verified unique files on disk. A category such as Read or Tests is classified locally from the tool type and command shape.

The local adapter accepts agent payloads transiently. It keeps allowlisted times, event kinds, pseudonymous session, turn and operation references, tool families, categories and available outcome evidence. Optional Codex file references are limited to eight short file names with supported extensions in Personal. File names can still be sensitive. No prompts, terminal text, patch bodies, source code, environment variables, reasoning or credentials are stored in the event stream. The host keeps the checkout location separately to manage the integration. Configuration backups can include pre-existing settings and are protected using the Windows user context.

## Ask another tool

Approve only the needed operations in **Connections → Gateway**. See [client setup](gateway.md). With a default command-line registration, try these PowerShell commands.

```powershell
$lab = Join-Path $env:LOCALAPPDATA 'Artifacts Lab\Profiles\Personal\Gateway\LabGateway.exe'
& $lab apps --json
& $lab capabilities developer-pulse
& $lab query developer-pulse development.summary --json
$start = [DateTimeOffset]::new((Get-Date).Date).ToUnixTimeMilliseconds()
@{from=$start} | ConvertTo-Json -Compress | & $lab query developer-pulse development.toolStatistics --stdin --json
'{"limit":10}' | & $lab query developer-pulse development.failures --stdin --json
```

| Purpose | Capability names |
| --- | --- |
| Totals and recent activity | `development.summary`, `development.activity`, `development.failures` |
| Grouped views | `development.sessions`, `development.repositories`, `development.agents`, `development.categories`, `development.toolStatistics` |
| Time | `development.durations`, `development.buckets`, `development.calendar`, `development.hours` |
| Connections and snapshot | `development.integrationHealth`, `development.snapshot` (resource) |
| Write or run | `bookmarks.create`, `integrations.test`, `reports.generate` |
| Incoming data | `development.event` |
| Changes | `session.started`, `session.completed`, `build.failed`, `tool.completed`, `integration.disconnected`, `threshold.exceeded` |

The threshold emits on every fifth matching failure per repository. Session completion uses SessionEnd. An external report returns structured aggregates. The user chooses where to save files. Use **Build Journal → Find sources** to follow a Pulse completion topic and read its summary with separate grants. A report reader does not need a raw event grant.

## Coverage by client

| Adapter | Scope | Validation |
| --- | --- | --- |
| [Codex](https://learn.chatgpt.com/docs/hooks) | `.codex/hooks.json` | Real Windows CLI 0.180.0 sessions and the Desktop-bundled 0.180.0-alpha.5.1 engine. Interactive Desktop behavior can vary. |
| [Claude Code](https://code.claude.com/docs/en/hooks) | `.claude/settings.local.json` | Preview. Local configuration merge, removal and synthetic payloads with the native helper. |
| [GitHub Copilot](https://docs.github.com/en/copilot/reference/hooks-reference) | `.github/copilot/settings.local.json` | Preview. Local configuration and synthetic success/failure formats. |
| [Antigravity CLI](https://antigravity.google/docs/hooks/?tab=cli) | `.agents/hooks.json` | Preview. Local configuration and synthetic event mapping. |

Codex hook review recognized all 14 configured kinds. The live test observed SessionStart, UserPromptSubmit, PreModelRequest, PostModelRequest, PreToolUse, PostToolUse, Stop and SessionEnd. PermissionRequest, SubagentStart, SubagentStop, Interrupt, PreCompact and PostCompact were registered but not witnessed. No matching filters are required for Codex. Tool events are paired by call ID when supplied. Lab's own named MCP calls are excluded. Do not expect every externally available operation to appear as a Codex hook.

The real test covered a controlled Node test failure, a patch, a successful rerun and a build. A second build ran with the dashboard closed. CLI, local HTTP and an authorized MCP client queried the same retained observations. The other three adapters have no live model verification in this release. In the browser, use the [Codex project integration](browser-integrations.md#developer-pulse-gateway-and-mcp). No adapter approves tools, alters tool requests or makes a model call for logging.

## Stop or remove

Choose **Integrations → Remove** for the selected repository. Decide whether to retain or delete recorded history. Lab withdraws its credential and removes just its own hook definitions. If nothing else changed, it restores the original file byte for byte, or deletes the new file it created. If another tool edited the file, Lab preserves unrelated entries. A missing checkout or a modified command may require manual cleanup after revocation. Check Git status and restart any client that cached the old configuration.

**No incoming events?** Confirm the active profile and repository root. Check the first observation separately from the helper test. Review project trust, tool exclusions, and background policy. Inspect **Connections → Gateway** for suspension, expiry, an outdated declaration or a full queue. If Lab was quit, open the same profile to drain eligible observations. [Delivery and retry limits](programmable-apps.md#receipt-window) explain when an event can be lost.
