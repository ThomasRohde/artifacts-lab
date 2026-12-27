# Personal and Work

The profile picker in the upper right launches or focuses a second Windows process. Each profile holds its own single-instance lock, shell storage, SQLite registry, application stores, checkpoints, backups, logs, attachments, queues, permission broker, sessions, connections and job runner. The scoped root is shown in Settings. Startup defaults to Personal. Shortcuts include an explicit profile and artifact ID.

A switch pauses the departing profile’s queue. An already authorized active turn can finish there. Open apps and enabled schedules stay there. Switching back does not silently drain a paused queue. Use **Quit** to stop that profile. No data migration occurs on switch.

## Defaults

| Boundary | Personal | Work |
| --- | --- | --- |
| Storage | `%LOCALAPPDATA%\Artifacts Lab\Profiles\Personal` | `%LOCALAPPDATA%\Artifacts Lab\Profiles\Work` |
| Development preference | Codex | GitHub Copilot when permitted |
| Account | Supported local CLI logins, optional explicit OpenAI key | Separate Copilot directory, pinned organization-approved host and login required |
| Runtime AI | Codex by default, configurable, explicitly selected metered option | Off |
| YOLO | Confirmed foreground window only, may include writes and public website requests | Off |
| Handover | Confirmation and editable summary | Off |
| Packages | Local source-only JSON with integrity check and user review | Off unless enabled, then only directly inside Work’s Exchange directory |
| Everyday access | Enabled for Studio-built installs. Imported apps ask first | Off |
| Public websites | HTTPS data by exact hostname, subject to permission | Off |
| Connections | Built-in device vitals, Codex usage, supported read-only Codex services and explicitly trusted local servers | No custom executables. Only explicitly allowed built-in vitals |
| Native files and clipboard | Brokered | Unavailable to artifacts |
| Background, sharing, attachments | Available subject to grants and context | Individually off unless enabled |
| Lab telemetry | Off | Off |

## Changing access

Use **Settings → App access** for the Personal defaults and **Permissions** in a running window for one app. The switch to offer YOLO only controls availability. Enabling it in a window needs a separate confirmation. Switching a Personal app to **Ask first** clears automatic grants and pauses dependent jobs. Previously chosen **Always allow** decisions stay in place until revoked. A revoked everyday action asks again even if the global default is still on. Disabling a capability in Settings overrides existing grants and suspends dependent work. Re-enable paused jobs deliberately in Activity.

An installed app’s **Always allow** applies to an individual action, such as reading clipboard text or calling one service tool. Future inputs can differ. A website grant covers GET requests across the same exact HTTPS hostname. New sites, other apps and previews do not inherit it. A background schedule needs the corresponding tool permission. **Allow once** on a schedule approves that particular schedule. **Always allow** on it covers future schedules for that action. A specific reading immediately followed by its built-in interval refresh can use Everyday access. Background work cannot inherit a foreground window’s YOLO session. In the foreground, YOLO can allow external writes, AI subscription use and public web requests. It grants no access to keys or unrestricted operating-system APIs.

**Local data & policy** opens the Personal folder and offers 30, 60, 90 or 365 days for automatic history, and 7, 14, 30 or 90 days for unused preview copies. Cleanup runs on launch. Current installed data, manual saves and the previous release remain protected. Lab telemetry stays off.

## Machine policy

Work reads a machine-owned `REG_SZ` value named `WorkPolicy` at `HKLM\SOFTWARE\Artifacts Lab`, 64-bit view, on startup. A missing, malformed or unrecognized document fails closed. There is no user-writable policy override. Restart the Work host after a policy change. The schema is in [policy.ts](../src/core/policy.ts).

This example uses a fictional identity. Only an authorized administrator should configure Work.

```json
{
  "providers": ["copilot"],
  "copilotHost": "github.com",
  "copilotLogin": "example-work",
  "tools": [],
  "localPackages": false,
  "attachments": false,
  "sharing": false,
  "background": false
}
```

An organization can permit `lab-device/vitals` in the tools array. Storage is fixed under the profile root. Package paths outside the approved exchange folder and links are refused. No other development provider can currently be enabled for Work. Adding one would first require an independently isolated and verifiable sign-in route.

The Work Copilot integration uses `Work\Copilot` for its base, `Work\Account` for its process home, a separate cache and an empty GitHub CLI configuration path. A managed sign-in must be provisioned under the organization’s approved process. Native sign-in availability in this isolated directory has not been validated on a corporate device. The client also requires enabled model policy and verifiable included usage. A Desktop session, a Personal key or a matching username in a sample file cannot establish enterprise approval.

## Protection limits

Profile separation is enforced by this application. It does not create separate Windows accounts, protect against an administrator or prevent intentional copying by the signed-in user. SQLite stores ordinary project data locally in cleartext. Only user-supplied API secrets use [Windows-backed Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage). Treat profile directories and exports as private. External CLIs, registered MCP programs and their own services remain separate trust boundaries. Provider sign-in, network traffic, telemetry settings and retention are also governed by those services and organization policy.

Use only approved providers and do not send confidential work to Personal. There is no enterprise certification, remote device management, DLP, online policy sync or cross-profile import. [The profile transition test](../tests/profiles.mjs) uses synthetic inputs and a locally blocked Work profile. Additional controlled tests exercise an allowed login, mismatches and invalid policy without changing the machine registry.
