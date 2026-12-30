# Artifacts Lab

Describe a tool you need, try it in Studio and keep the result as an app. You own the source, the data and the version history. Run Artifacts Lab in a browser or install it on Windows.

## Open in your browser

On Windows with Node.js 24 or newer, npm and Chrome or Edge, run

```powershell
npx artifacts-lab
```

Your Library opens in the default browser. Lab runs on your PC using the Node.js and browser you already have. The npm package includes the editor, compiler, examples and a local search model. There is no separate installer or bundled browser.

**Prefer an app window?** Choose **Install Lab** in the Library or Settings and confirm in your browser. Open Artifacts Lab from Start and right-click its taskbar icon for shortcuts. Keep the terminal running for your apps. The [offline guide](docs/browser.md#install-the-browser-app) also works when the terminal is closed.

**Try it in a minute.** Choose **Library → Examples → Document Intelligence**, open a document and search it locally. Try **Developer Pulse** to explore a coding session, or open any example in Studio to see how it works. These steps need no AI account.

**Build with GitHub Copilot.** If you already use [Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli), choose **Use my Copilot CLI** beside the prompt. Lab shows the account and available models. Try this in Studio.

> Build a reading tracker. Let me enter a title, page number and a short note. Remember my books, sort by most recently read and show where I left off.

Try the preview, ask for a change and choose **Install**. Your new app opens in its own tab. Reopen it from the Library or a bookmark. Use **Open in Studio** to change it again.

Leave the terminal running while you use Lab. Type `open` there to reopen the Library. Press **Ctrl+C** to stop. After stopping, run `npx artifacts-lab@latest` to update. [Browser guide and troubleshooting](docs/browser.md)

## Choose where to run your apps

| | Browser | Desktop |
| --- | --- | --- |
| Start | `npx artifacts-lab` | [Windows x64 installer](https://github.com/ThomasRohde/artifacts-lab/releases/latest) |
| Use an app | Tabs, bookmarks or an installed web app | Independent windows, Start shortcuts and system tray |
| Studio | Live preview, source editing, Copilot CLI and configurable Codex | Codex, Claude Code, Copilot and Antigravity |
| Documents | Pick files, search locally and download results | Choose files and folders, work with local devices |
| Automations | Run while the terminal is open | Run while Lab is open or in the tray |
| Integrations | Shared datasets, Gateway, MCP and repository events | Also local HTTP and Windows tools |
| Native operations | Use the browser file picker and app SDK | PC Access, PowerShell, devices, Windows audio and elevation |
| Updates | Your npm registry | GitHub Releases |

Both versions use SDK 2 and the same app format. Each has a separate library. Export source from one and open it in the other to check compatibility. The [3.x npm launcher](docs/enterprise.md) remains available with `npx artifacts-lab@3` for older Windows installations.

## Desktop on Windows

Install **Artifacts Lab** from [GitHub Releases](https://github.com/ThomasRohde/artifacts-lab/releases). Desktop opens your Windows library directly. You can run it without Node.js. The updater verifies the publisher signature over the installer checksum. The installer does not have an Authenticode certificate.

Choose **Settings → Check for updates → Update & restart**. Upgrading from 3.1.1 goes through the Windows-only 3.1.2 bridge before 4.0. Each step requires your update decision. Keep the 3.x runtime and the recovery copy until you have checked your library. See [migration from 1.x](docs/migration.md) for early installations.

![Desktop library](docs/images/library-2.png)

## Find out what's slowing Windows down

Open your installed copy of **Tune my PC** or look under **Library → Examples**. The [2.0 artifact in this checkout](docs/tune-my-pc.md) adds **Advisor → Quick check**. Repeat a familiar task, inspect CPU, memory and storage together, then recheck after one change. **Network → Inspect local link** works without test traffic. Optional comparisons show the destinations before you approve them. Local advice works without an AI account. Older installers can include an earlier example.

In **Storage**, reopen a saved map or choose a folder to scan. Drill into a project and check which outputs you can rebuild. Right-click a single file or folder to review a move to the Recycle Bin. **History** shows what happened, measured changes in free space and available restores.

Try **Process Lens** for a Windows process snapshot or **Toolbox** to check installed developer tools. To make your own, ask Studio to “show me how much space each project uses, with a folder picker and a Stop button.” [PC Access](docs/pc-access.md) lets the app package reviewed Windows operations alongside its interface.

**Only run code you trust.** Even an inspection script runs with your Windows account’s rights. Choose **Allow once** for a first run. Installation never grants native execution. [What Tune checks and protects](docs/tune-my-pc.md) · [Permissions](docs/profiles.md)

## See a development session as it happens

Open **Library → Examples → Developer Pulse**. Try the practice workspace without connecting a repository. For a live session, exit practice and choose **Integrations → Connect repository → Codex**. Review the fields and select one Git checkout. Use Codex’s own hook review before starting a new session. Pulse pairs tool calls, shows gaps and records a failing test and its recovery when the runner reports both.

![Developer Pulse in practice mode with fictional repositories and a timeline of tool calls](docs/images/developer-pulse-practice.png)

The **Gateway** lets each installed app offer selected queries, actions, events and resources to other apps and tools. Choose **Connections → Gateway** to approve a client. Give a command-line client just the summary, then try this in PowerShell on Desktop. For a browser library, use the [Node.js client](docs/browser-integrations.md#developer-pulse-gateway-and-mcp).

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
3. Choose **Install**, review the requested access and confirm. Open Daybreak from Start or the browser Library. The installed notebook starts empty. Save a brew and reposition the window. On Desktop, quit Lab from the system tray and reopen Daybreak to check the saved position.
4. To change it, press **Ctrl+E** in the Desktop app or choose **Open in Studio** in the browser. Studio opens with a separate preview. Changes stay there until you install an update.

You can run local examples without an AI account. For conversational development, sign in with a supported local client, open **Connections** and refresh. Choose the agent and model beside the prompt. For example, try this request.

> Make a reading log with title, author, date and one memorable sentence. Add a searchable table, an undoable archive and a chart of completed books per month. Keep everything on this PC. Include a small-screen layout and test creating an entry.

Review the route and billing before sending. Studio shows the agent's progress, checks the code and opens a preview. Queue follow-ups, attach a screenshot, or select an element to edit. The runtime AI setting controls what an installed app may request separately.

### Start a fresh conversation

Choose **New session** in Studio to keep the current app files and start a clean chat. **Session history** restores an earlier conversation, its draft and its queue. Returning to a session keeps queued prompts paused. All sessions edit the latest files. Use version history to restore older code.

If an old Codex conversation needs account confirmation, choose **Open prompt in new session**, review the connection, then **Start new session**. You can edit the recovered prompt before you press **Send**.

## Find out what this PC can do

![Explorer showing a read-only calendar snapshot and the scope of a future approval](docs/images/explorer-2.png)

In **Explorer**, choose a capability and open **Playground**. Try a simulated connection failure. Select several capabilities and start a Studio draft. In **Components**, interact with the controls and copy their TSX examples.

A calendar request can use an approved account or an imported snapshot. An app only needs to know how to ask for calendar events. It gets an opaque reference and a typed response. Lab finds the provider, checks permissions and handles credentials. An existing sign-in can make a connection available. Granting access to a particular app is a separate choice.

To see how apps work together, try [Morning Brief and Personal Dashboard](docs/applications.md). Publish a briefing and its upcoming meetings, authorize Dashboard to read them, then close Morning Brief. Lab can still query that selected snapshot. Withdraw it in **Connections** to stop new reads.

## Run from source

```powershell
git clone https://github.com/ThomasRohde/artifacts-lab.git
cd artifacts-lab
npm start
```

`npm start` installs the locked browser development dependencies under `work/` with optional packages and lifecycle scripts disabled. It rebuilds when inputs change. To install explicitly, run `npm ci --prefix work --ignore-scripts --omit=optional` and `npm run build:browser`. Use `npm run dev:browser` to launch. These development tools are separate from the prebuilt npm product.

For Desktop and the complete test suite use Windows x64 with the Windows packaging prerequisites. Run `npm ci`, `npm run build:desktop` and `npm run dev:desktop`. Set `ARTIFACTS_LAB_TEST_ROOT` to a new temporary directory named `ArtifactsLab-test-<unique suffix>` before starting an isolated Desktop fixture. Use `ARTIFACTS_LAB_WORK_HOME` for a separate browser library. Run `npm run test:desktop` and, after building the browser version, `npm run test:browser`. Use `npm run apps` to generate importable examples.

## Learn more

| Task | Read |
| --- | --- |
| Use Windows programs and scripts | [PC Access](docs/pc-access.md), [Tune my PC](docs/tune-my-pc.md), [Browser dependencies](docs/browser-runtime.md) |
| Give an app a local API or a Codex feed | [Programmable apps](docs/programmable-apps.md), [Gateway](docs/gateway.md), [Developer Pulse](docs/developer-pulse.md) |
| Connect an account, choose a model, understand the bill | [Agents and AI](docs/providers.md) and [services](docs/services.md) |
| Review permissions and data storage | [Profiles and permissions](docs/profiles.md) and [security](SECURITY.md) |
| Connect a headset, prepare MP3s or match a player position | [Devices and media](docs/media.md) |
| Build, check and package an app | [Developer guide](docs/sdk.md), [capabilities](docs/reference.md), [types](docs/sdk-v2.d.ts), [gallery](docs/components.md) |
| Use private data, publish a view or run on a schedule | [Data and composition](docs/data.md) and [automations](docs/automation.md) |
| Understand and extend the host | [Architecture and adapters](docs/architecture.md) and [machine-readable contracts](docs/catalog.json) |
| Test a release and understand its limits | [Contributing](CONTRIBUTING.md), [verification](docs/verification.md), [release notes](docs/release-4.1.0.md) and [changelog](CHANGELOG.md) |

## Privacy and licence

Lab needs no Lab account or hosted backend. Browser and Desktop store their libraries separately. Lab telemetry is off. Ordinary project data, conversations and backups are local and readable by the Windows user. Desktop protects saved API keys with Windows. The browser version keeps optional API keys in memory for the session. Approved external connections, model requests and GitHub update checks can contact their respective providers. Provider terms, costs and retention apply.

Artifacts Lab uses the [MIT licence](LICENSE). Third-party software, the [offline model](models/NOTICE.md) and connected services have their own terms.
