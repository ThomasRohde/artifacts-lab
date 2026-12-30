# Artifacts Lab

Build a Windows app by describing it. Try it in Studio, install it with its own window and Start shortcut, then let other apps use the pieces you choose to share.

[Download for Windows x64](https://github.com/ThomasRohde/artifacts-lab/releases/download/v3.1.0/Artifacts-Lab-3.1.0-Setup-x64.exe) · [npm](https://www.npmjs.com/package/artifacts-lab) · [Release notes and checksums](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v3.1.0) · [Upgrade from 1.x](docs/migration.md) · [Example apps](docs/applications.md) · [SDK v2](docs/sdk.md) · [MIT licence](LICENSE)

![The compact Library with four installed apps and a prompt for the next one](docs/images/library-2.png)

## Install on Windows

Run the [3.1.0 installer](https://github.com/ThomasRohde/artifacts-lab/releases/download/v3.1.0/Artifacts-Lab-3.1.0-Setup-x64.exe), choose **Install**, then **Open Lab**. No Node installation is needed. The updater verifies a signed checksum. The installer has no Windows Authenticode certificate. For a terminal launch with **64-bit Node.js 22 or later** and npm, run one of these commands on Windows x64.

```powershell
npx artifacts-lab                       # Personal by default
npx artifacts-lab --profile work
npx artifacts-lab --profile personal
npx artifacts-lab@3.1.0 --profile work
```

npm resolves [artifacts-lab](https://www.npmjs.com/package/artifacts-lab) and [@trohde/artifacts-lab-win32-x64](https://www.npmjs.com/package/@trohde/artifacts-lab-win32-x64) at the same exact version from your configured registry. The Windows package includes the entire desktop, about 140 MB compressed. Installation works with lifecycle scripts disabled and requires no GitHub connection. Start shortcuts and profile data live outside the npm cache.

For an npm update, quit the profile from the tray and use `npx artifacts-lab@latest --profile work` or `--profile personal`. Your registry controls what is available. You can reopen a cached installation with `npx --offline artifacts-lab --profile work` or use the **Artifacts Lab · Work (npm)** Start shortcut. See [enterprise deployment, offline prerequisites and troubleshooting](docs/enterprise.md).

**Moving from 1.x?** Back up your library and read the [migration guide](docs/migration.md) before running setup. Apps from 1.x need a manual installation and conversion.

**Updating from 2.x or 3.0?** SDK 2 apps keep working. Choose **Settings → Check for updates → Update & restart**. On older builds, accept **2.3.2** first, then check again for **3.1**. On **2.0.0**, choose **Download update → Quit & open setup → Update → Open Lab**. You can also run the [3.1 installer](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v3.1.0) directly after quitting Lab.

When you open an older app from Library or Start, Lab checks it on this PC. Choose **Update & open** if offered to keep using your app with the same data and settings. Choose **Preview first** to try it in Studio. Apps that need a new connection or a manual change offer **Review in Studio**.

## Find out what's slowing Windows down

Open your installed copy of **Tune my PC** or look under **Library → Examples**. The [2.0 artifact in this checkout](docs/tune-my-pc.md) adds **Advisor → Quick check**. Repeat a familiar task, inspect CPU, memory and storage together, then recheck after one change. **Network → Inspect local link** works without test traffic. Optional comparisons show the destinations before you approve them. Local advice works without an AI account. Older installers can include an earlier example.

In **Storage**, reopen a saved map or choose a folder to scan. Drill into a project and check which outputs you can rebuild. Right-click a single file or folder to review a move to the Recycle Bin. **History** shows what happened, measured changes in free space and available restores.

Try **Process Lens** for a Windows process snapshot or **Toolbox** to check installed developer tools. To make your own, ask Studio to “show me how much space each project uses, with a folder picker and a Stop button.” [PC Access](docs/pc-access.md) lets the app package reviewed Windows operations alongside its interface.

**Only run code you trust.** Even an inspection script runs with your Windows account’s rights. Choose **Allow once** for a first run. Installation never grants native execution. [What Tune checks and protects](docs/tune-my-pc.md) · [Permissions](docs/profiles.md)

## See a development session as it happens

Open **Library → Examples → Developer Pulse**. Try the practice workspace without connecting a repository. For a live session, exit practice and choose **Integrations → Connect repository → Codex**. Review the fields and select one Git checkout. Use Codex’s own hook review before starting a new session. Pulse pairs tool calls, shows gaps and records a failing test and its recovery when the runner reports both.

![Developer Pulse in practice mode with fictional repositories and a timeline of tool calls](docs/images/developer-pulse-practice.png)

The **Gateway** lets each installed app offer selected queries, actions, events and resources to other apps and tools. Choose **Connections → Gateway** to approve a client. Give a command-line client just the summary, then try this in PowerShell.

```powershell
$lab = Join-Path $env:LOCALAPPDATA 'Artifacts Lab\Profiles\Personal\Gateway\LabGateway.exe'
& $lab query developer-pulse development.summary --json
```

An approved observer can keep working when you close the dashboard and leave Lab in the tray. No repository connects on installation. You can pause, inspect and remove each integration. See the [Pulse walkthrough](docs/developer-pulse.md), [client setup](docs/gateway.md) and [Studio recipe](docs/programmable-apps.md) and [downloadable app files](examples/gateway). **Build Journal** in Examples can follow a Pulse topic and read its summary with separate permissions.

## When an app needs you

Select a warning beside an app in the Library or in its title bar. [Activity](docs/activity.md) opens the exact issue. Review requests, stop running work or check recent results. Routine monitoring is grouped. A cancelled operation leaves a neutral record and a successful retry clears the matching issue.

## Start with an app you can use

1. Open Lab and press **F1** for the narrated, offline guide. It includes practice exercises, captions, searchable transcripts and remembered progress.
2. In **Library**, use **Import an app** next to Search. Try [Daybreak](examples/v2/Daybreak.artifact.json), a coffee journal. The editor builds the source on this PC. Record a brew in the preview.
3. Choose **Install**, review the requested access and confirm. Open Daybreak from Start. The installed notebook starts empty. Save a brew and reposition the window. Quit Lab from the system tray and reopen Daybreak to see both again.
4. To change it, press **Ctrl+E** in the running app. Studio opens with a separate preview. Changes stay there until you install an update.

You can run local examples without an AI account. For conversational development, sign in with a supported local client, open **Connections** and refresh. Choose the agent and model beside the prompt. For example, try this request.

> Make a reading log with title, author, date and one memorable sentence. Add a searchable table, an undoable archive and a chart of completed books per month. Keep everything on this PC. Include a small-screen layout and test creating an entry.

Review the route and billing before sending. Studio shows the agent's progress, checks the code and opens a preview. Queue follow-ups, attach a screenshot, or select an element to edit. The runtime AI setting controls what an installed app may request separately.

### Start a fresh conversation

Choose **New session** in Studio to keep the current app files and start a clean chat. **Session history** restores an earlier conversation, its draft and its queue. Returning to a session keeps queued prompts paused. All sessions edit the latest files. Use version history to restore older code.

If an old Codex conversation needs account confirmation, choose **Open prompt in new session**, review the connection, then **Start new session**. You can edit the recovered prompt before you press **Send**.

## Find out what this PC can do

![Explorer showing a read-only calendar snapshot and the scope of a future approval](docs/images/explorer-2.png)

In **Explorer**, choose a capability and open **Playground**. Try a simulated connection failure. Select several capabilities and start a Studio draft. In **Components**, interact with the controls and copy their TSX examples.

A calendar request can use an approved account or an imported snapshot. An app only needs to know how to ask for calendar events. It gets an opaque reference and a typed response. Lab resolves the provider, checks policy, requests permission and handles credentials. An existing sign-in can make a connection available. Granting access to a particular app is a separate choice.

To see how apps work together, try [Morning Brief and Personal Dashboard](docs/applications.md). Publish a briefing and its upcoming meetings, authorize Dashboard to read them, then close Morning Brief. Lab can still query that selected snapshot. Withdraw it in **Connections** to stop new reads.

## Run from source

Use a Windows x64 development machine, Git, PowerShell and Node.js with npm. The tested toolchain is Node 25.9.0 and npm 11.21.3. Source builds use a separate development library and Windows identity by default. To start fresh and intercept notifications inside Lab, use a temporary test root. Personal can still discover installed clients. Use a separate Windows test account to isolate those too.

```powershell
npm ci
npm run build
npm run apps
$env:ARTIFACTS_LAB_TEST_ROOT = Join-Path ([IO.Path]::GetTempPath()) ("ArtifactsLab-test-review-" + [guid]::NewGuid().ToString("N"))
npm start
```

Keep the same environment variable to reopen that library. The importable application packages are in `release\Applications`. The [installation guide](docs/packaging.md) also covers a portable copy, the per-user installer and offline npx testing. For normal installations, quitting a window leaves the profile running in the tray. Use **Quit** to stop its apps and automations.

## Learn more

| Task | Read |
| --- | --- |
| Use Windows programs and scripts | [PC Access](docs/pc-access.md), [Tune my PC](docs/tune-my-pc.md), [Work controls](docs/profiles.md#native-code-in-work) |
| Give an app a local API or a Codex feed | [Programmable apps](docs/programmable-apps.md), [Gateway](docs/gateway.md), [Developer Pulse](docs/developer-pulse.md) |
| Connect an account, choose a model, understand the bill | [Agents and AI](docs/providers.md) and [services](docs/services.md) |
| Approve an operation or manage a Work profile | [Profiles and permissions](docs/profiles.md) and [security](SECURITY.md) |
| Connect a headset, prepare MP3s or match a player position | [Devices and media](docs/media.md) |
| Build, check and package an app | [Developer guide](docs/sdk.md), [capabilities](docs/reference.md), [types](docs/sdk-v2.d.ts), [gallery](docs/components.md) |
| Use private data, publish a view or run on a schedule | [Data and composition](docs/data.md) and [automations](docs/automation.md) |
| Understand and extend the host | [Architecture and adapters](docs/architecture.md) and [machine-readable contracts](docs/catalog.json) |
| Test a release and understand its limits | [Contributing](CONTRIBUTING.md), [verification](docs/verification.md), [release notes](docs/release-3.1.0.md) and [changelog](CHANGELOG.md) |

## Privacy and licence

Lab needs no Lab account or hosted backend. Personal and Work have separate libraries. Lab telemetry is off. Ordinary project data, conversations and backups are local and readable by the Windows user. Explicit API secrets use Windows protection. Approved external connections, model requests and GitHub update checks can contact their respective providers. Provider terms, costs and retention apply.

Artifacts Lab uses the [MIT licence](LICENSE). Third-party software, the [offline model](models/NOTICE.md) and connected services have their own terms.
