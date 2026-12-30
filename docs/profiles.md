# Profiles in the 3.x Windows launcher

> These instructions describe the 3.x Windows distribution. For 4.x use [the browser guide](browser.md) and [current release procedure](release-4.0.1.md).

The upper-right profile picker starts or focuses the selected profile in a separate process. Check the profile, account and billing label before sending anything. A switch pauses the departing Studio queue. A previously authorized turn can finish there. Open applications and automations continue in their original profile. Switching back does not silently drain a paused queue. Use **Quit** to stop that profile.

Each profile owns a separate instance lock, shell state, SQLite registry, application stores, search indexes, publications, service accounts, credentials, permissions, conversations, sessions, queues, attachments, logs, checkpoints, backups and background runner. Shortcuts include the profile and app ID. No data moves on switch. The installer and local npm launcher share a profile only when they use the same Windows account, profile and root.

## Defaults

| Boundary | Personal | Work |
| --- | --- | --- |
| Root under `%LOCALAPPDATA%\Artifacts Lab\Profiles` | `Personal` | `Work` |
| Studio preference | Codex | GitHub Copilot when policy and identity permit |
| Authentication | Local user clients or an explicitly configured key | Separate Copilot home, pinned GitHub host and required login |
| External runtime AI | Eligible Codex or a separately chosen metered route | Off |
| Service accounts, websites, custom servers | Controlled in Settings and Connections | Off |
| Device readings | Subject to profile switches and permissions | Built-in vitals only if allowed |
| File pickers and clipboard for apps | Host controlled | Off |
| Local packages | Source JSON with integrity check and review | Off unless permitted, then directly inside the Work Exchange folder |
| Handover | Editable summary and review | Off |
| Everyday access | Enabled for Studio-built installs. Imported apps ask first | Off |
| YOLO | Optional, visible, temporary per installed window | Off |
| Background, sharing, attachments | Separate switches and permissions | Each off unless permitted |
| Lab telemetry | Off | Off |

## Choose the narrowest convenient permission

Open **Settings → App access** for Personal defaults. For a single app, open **Permissions** in its own title bar or manage it in Lab. Installation shows eligible operations and missing connections. The manifest itself cannot approve a request.

* **Everyday access** permits routine actions in an eligible focused window, including appropriate built-in readings, copying text and notifications. A trusted Windows picker authorizes the user's selection. The app cannot choose a path silently. Reading the clipboard or extracting a connected document is separately controlled.
* **Ask first** removes automatic approvals for that app. Explicit remembered decisions remain until you revoke them. A revoked Everyday action asks again before reuse.
* **Allow once** covers the displayed request. **Deny** stops it. A preview, an unconfirmed usage identity or a custom mapped operation can be limited to this choice.
* **Always allow** applies to this action for this profile, app, contract version, account, connection, resource and applicable route. A calendar read covers the chosen calendar. Date ranges may change. A website grant covers public GETs to the same exact host. A service write is bound to the reviewed input including its destination. Changing the recipient or contents needs a new review. A file read never grants permission to send that file to a model.
* **Metered access** requires a distinct decision. Confirming future charges for an eligible app, key, model and operation can authorize subsequent requests with different content. Inspect the billing label, recipient and data before choosing it. Revoking a grant cannot undo prior charges.
* **Background access** is separate and specific to the recipe and step. **Run now** uses the actual background rules. A workflow or connection change can pause work and invalidate dependent approvals. Review and resume deliberately in [Automations](automation.md).

Turn on **Offer YOLO mode** to make it available. Enabling it requires a second, explicit choice for an open installed app. It can skip eligible prompts including website requests and potentially external changes. Use it only with trusted source. It applies while that window is focused, remains indicated until switched off or the window ends, and can be revoked immediately. It never grants access to keys, other profiles, new billing routes, AI charges, publication, background work or operations excluded by the adapter. Policy still applies.

Check **Connections** for accounts, linked apps and shared content. Revoke a reader or withdraw a snapshot there. To retire a service, disconnect it and remove any saved credentials. Also review any data that was copied to an app, a publication or an external destination earlier. In-progress local requests are cancelled where possible. A previously delivered external action may still complete.

## Native approvals

In **Permissions**, inspect the Windows program, scope, runtime and recent decisions. Revoke a single operation to change its scope on the next request, or turn off PC Access to clear the app’s native grants and stop active PC jobs. An app update invalidates remembered native grants for its previous build. Preview and installed decisions are separate. **YOLO** has an additional, explicit Personal opt-in for native programs in the current window. Read [PC Access](pc-access.md) before enabling it.

## Data retention

**Local data & policy** shows the storage location. In Personal choose 30, 60, 90 or 365 days for automatic history and 7, 14, 30 or 90 days for unused previews. Cleanup runs on launch. Current installed data, manual saves, protected upgrade originals and the previous release have separate protection. Review [backup and recovery](migration.md) before deleting a project.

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

## External clients

The Gateway starts disabled. Each profile has its own registrations, Windows helper, pipe, optional loopback instance, protected retry files and local history. Registrations use install IDs and contract fingerprints. Changing profiles never moves a client. A repository hook names its originating profile explicitly. Open that profile's **Connections → Gateway** to review access.

Work starts with no allowed Gateway clients. See the [example policy](enterprise.md#local-development-activity) for the client type, repository, collection, operation, retention and transport limits. Enabling one app's query leaves unrelated apps and the agent's own MCP tools unchanged. Work never enables Gateway YOLO. A user cannot widen a machine policy in the app.

## Native code in Work

PC Access starts disabled. A managed Work installation can enable reviewed named programs with the optional `pc` property of its existing machine policy. This example deliberately grants nothing. Configure through the organization’s normal change process.

```json
{
  "pc": {
    "enabled": false,
    "applications": [],
    "elevated": false,
    "background": false,
    "locations": [],
    "audit": "minimal",
    "retentionDays": 7
  }
}
```

To allow a build, the administrator must enable PC Access and provide a matching entry in `applications`. Each entry has an `app` UUID, a full installed build `hash`, a list of named `operations`, approved `runtimes` and an `executables` array of lowercase SHA-256 digests of the resolved Windows programs. Use separate entries for different combinations. Verify source and digests independently. Pinning an interpreter alone cannot restrict the script it runs. The app ID and hash must match too. Plan for reapproval when the app or interpreter updates. Review the [policy schema](../src/core/pc-spec.ts).

Work never grants PC YOLO, inline programs or the Personal native picker. The ordinary policy and separate PC switches must both permit background execution. Elevation also requires a fresh Windows decision. A nonempty `locations` restriction denies all current PC programs. Programs run as the user, and the host cannot establish an enforceable directory boundary for general programs. An empty list means no path confinement. Keep PC Access disabled if process isolation, network limits or file access controls are required and the organization has not independently enforced them.

Recent native history is capped at 500 operations per profile. Personal keeps up to 30 days. Work allows 1–90 days, default 7. Summary records contain an app ID, operation, runtime, timing, outcome, execution context and elevation. Minimal mode replaces operation and runtime with generic labels. This concerns the broker’s native history. App-owned records, Windows event logs, developer source and ordinary Activity have separate lifetimes. Native processes can reach anything readable by the Windows account, including other same-user profile files. Use separate Windows identities where that would be unacceptable.

## Protection limits

Profile separation is enforced by this application. It does not create separate Windows accounts, protect against an administrator or prevent intentional copying by the signed-in user. SQLite stores ordinary project data locally in cleartext. User-supplied service credentials and API secrets use [Windows-backed Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage). Treat profile directories and exports as private. External CLIs, registered MCP programs and their own services remain separate trust boundaries. Provider sign-in, network traffic, telemetry settings and retention are also governed by those services and organization policy.

Use only approved providers and do not send confidential work to Personal. There is no enterprise certification, remote device management, DLP, online policy sync or cross-profile import. [The profile transition test](../tests/profiles.mjs) uses synthetic inputs and a locally blocked Work profile. Additional controlled tests exercise an allowed login, mismatches and invalid policy without changing the machine registry.
