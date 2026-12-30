# Changelog

## [4.1.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v4.1.0)

* Browse Examples in up to three columns on Desktop and in the browser. The gallery adjusts as the window narrows.
* Install the [browser app](docs/browser.md#install-the-browser-app) in Chrome or Edge. Reopen it from Start, use taskbar shortcuts and opt in to quiet Activity alerts.
* Return to the same local library during a live session. With the server stopped, use the reconnect screen or play three narrated lessons offline.

## [4.0.1](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v4.0.1)

* `npx artifacts-lab` opens the Library directly. Type `open` to reopen it. The manual connection check is available for independently opened tabs.
* Choose **Use my Copilot CLI** to build with the installed client. See the signed-in account, available models and quota. A draft can be saved before connecting.
* Open examples from an empty Library without an AI account. Submit local app forms by button or keyboard.
* [Browser setup](docs/browser.md) and [package contents](docs/browser-runtime.md) explain the two launch options.

## [4.0.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v4.0.0)

* Version 4 of the npm package runs in an existing browser using Node.js. The [Windows installer](https://github.com/ThomasRohde/artifacts-lab/releases/latest) runs Desktop. Both share Studio and SDK 2. Libraries are independent.
* Version 3 of the npm package remains available as `npx artifacts-lab@3`. See the [transition guide](docs/release-4.0.0.md).

## [3.1.1](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v3.1.1)

* Keep disconnected checkout names in Developer Pulse while their history remains. Local labels take priority.
* Recognize Node tests with loader flags before or after `--test` and report available summary counts.
* Try the updated Tune my PC example with Advisor, network checks, saved storage maps and right-click cleanup review.

## [3.1.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v3.1.0)

* Explore local storage in Tune my PC. Review verified candidates, recycle and restore items, compare actual disk space and inspect Windows diagnostics.
* Give SDK 2 apps optional [PC Access](docs/pc-access.md). Approve a program once or remember the exact reviewed operation. Use separate Windows elevation when necessary.
* Package scripts and helpers in Studio, compare updates, stream progress, stop jobs, revoke access and publish fixed reports with separate Gateway permissions.
* Keep the in-app Update & restart confirmation when upgrading a 3.x installation, including a build already present through npm.
* Try Process Lens and Toolbox from Examples, and use the new narrated Guide lesson. See the [release notes](docs/release-3.1.0.md) before granting native access.

## [3.0.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v3.0.0)

* Connect a selected repository to Developer Pulse. Explore sessions, failed tests, retries, tool timings and activity by day and hour. Start in practice mode or install your own copy.
* Give installed SDK 2 apps versioned queries, actions, events, resources and subscriptions. Lab runs declared operations without an open app window and stores events in that profile.
* Use the same scoped approvals for the Windows helper, npx, MCP over stdio, optional loopback HTTP and app-to-app access. Work starts closed.
* Try a synthetic event or a denied request in Studio. Follow another app with Build Journal. The offline guide adds a narrated lesson.
* Keep the independent registry install path. Setup users on earlier 2.x builds can update through 2.3.2.

## [2.3.2](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.3.2)

* Let Windows Setup installations offer the SDK-compatible 3.x release through Settings. You still decide when to download and install.
* Keep the signed installer checks and the independent registry update path for npm.

## [2.3.1](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.3.1)

* Fix an intermittent blank app window when opening an installed app from the Library or a running tray process on Windows.
* Use GitHub Trusted Publishing and npm provenance for both the Windows archive and launcher.
* Wait for indexed versions and downloads to become available on npm. Reject conflicting metadata or bytes before publishing the launcher.
* Test Work upgrades against the exact published 2.3.0 npm packages on an isolated Windows desktop.

## [2.3.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.3.0)

* Install through your approved npm registry. The exact Windows dependency includes the desktop and a signed runtime inventory.
* Open Work directly with `npx artifacts-lab --profile work`. Work skips discovery of prohibited agents.
* The npm Start entry and Settings follow the active profile and channel. Use your terminal to update npm copies. Windows Setup retains its own registration and signed GitHub updates.

## [2.2.2](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.2.2) · 29 December 2026

* Fixed a blank window when Windows starts an installed app from a shortcut and shows it later. The app now displays its content when the window becomes visible, without requiring you to resize it.

## [2.2.1](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.2.1) · 29 December 2026

* Stable Windows releases now publish the matching [npm launcher](https://www.npmjs.com/package/artifacts-lab) through GitHub Actions and npm Trusted Publishing. Each package identifies its source workflow and checks the signed Windows installer before use.
* Run `npx artifacts-lab@2.2.1` or use the Windows installer to open the same local apps and settings.

## [npm launcher 2.2.0](https://www.npmjs.com/package/artifacts-lab/v/2.2.0) · 29 December 2026

* Run `npx artifacts-lab` on Windows x64 with 64-bit Node.js 22 or later. The launcher verifies and reuses the Windows release. It downloads the installer on first use if needed. Your existing library and shortcuts work across both launch paths.

## [2.2.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.2.0) · 28 December 2026

* Select a warning in the Library, an app’s window or a Windows alert to open the corresponding issue. Cancellations are neutral. A successful retry clears only the matching issue.
* Review approvals, stop running work and filter recent history. Expand grouped checks or open Diagnostics for individual events and safe copies.
* Keep obsolete schedules paused in Settings, where they can be removed with confirmation.
* Add [`lab.app.attention`](docs/sdk.md#reporting-an-issue) for app-reported problems with fixed reasons, scoped consent and a recovery signal.

## [2.1.1](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.1.1) · 28 December 2026

* Give the Windows Start shortcut and taskbar window a consistent Artifacts Lab name, icon and identity from installation onward.
* Separate development and test windows from installed profiles. Intercept test notifications before Electron can register its own Start shortcut.
* Keep Work and portable notifications from changing the Personal launcher.

## [2.1.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.1.0) · 28 December 2026

* Connect installed Personal apps to supported paired devices. Remember sensor readings separately from reviewed controls. The first built-in headset driver supports OpenSwim Pro.
* Choose local audio, hear an excerpt and prepare verified numbered MP3s with optional quiet breaks. Save to a new folder or a selected removable drive.
* Read the Windows media timeline or request a position change on the same paused item with one-time approval. See [SDK examples and limits](docs/media.md).

## [2.0.2](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.0.2) · 28 December 2026

* Open older installed apps from Library or Start with a short update prompt. **Update & open** checks eligible private Personal apps locally, keeps their data and launches the updated app. **Preview first** remains available.
* Review connection changes and complex updates in Studio. Expand **Technical details** to inspect code issues. Drafting a request sends nothing.
* Keep errors from earlier versions in Activity and chat history without flagging the current app. Current failures, job issues and approvals stay visible.

## [2.0.1](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.0.1) · 28 December 2026

* Start a fresh Studio chat on an existing app. Return to earlier messages, attachments, drafts and paused work through **Session history**.
* Confirm the current Codex workspace when the original chat lacks a workspace identifier. A failed prompt can open as an unsent draft in the new session.
* Refresh recognized Windows launch shortcuts and combine the next 2.x download, verification, installation and relaunch in **Update & restart**. See [update instructions](docs/packaging.md#update-trust-and-the-major-boundary) for 2.0.0.
* Automatically prepare an isolated preview for eligible private 1.x Personal apps. Review the result before updating the installed app.

## [2.0.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.0.0) · 28 December 2026

### Breaking changes

* SDK v2 uses semantic operations with versioned schemas, stable errors and host-selected connections. The 1.x execution surface, including raw connector calls, provider-specific usage APIs, shared keys and legacy jobs, is retired. See [the mapping and recovery instructions](docs/migration.md).
* Back up a 1.x library before upgrading. Existing app source, private data and the pre-upgrade profile have distinct recovery paths. Review converted code in Studio before installation. Old grants and jobs confer no v2 authority.
* The 2.x updater stays within its installed major. The x64 installer has a distinct filename, so upgrading from 1.2.2 requires a manual installation. [Distribution details](docs/packaging.md#update-trust-and-the-major-boundary).

### Added

* [Capability Explorer](docs/reference.md), interactive examples, a [component gallery](docs/components.md), generated TypeScript, declaration checks, semantic diagnostics, repair guidance, isolated previews and smoke tests.
* Profile-scoped, revocable access to approved accounts, local snapshots, services and devices. AI model and usage discovery, cost provenance, managed tasks and distinct billing routes. [Provider support](docs/providers.md).
* Window and desktop controls, selected file and folder handles, text and image clipboard operations, seven document formats and offline document processing.
* [Typed collections](docs/data.md), transactions, indexing, full-text and semantic retrieval, migrations, backups, published datasets, bounded query actions and app navigation.
* [Automations](docs/automation.md) with schedules, events, reviewed background permissions, step history and interruption recovery.
* [Four installable apps](docs/applications.md), a fictional exercise pack and a fifth provider example. Six additional offline narrated lessons bring the Guide to nine demonstrations.

### Changed

* Studio selects agent context from the registry and checks code before advancing the working build. Failed changes leave a usable previous version. Handover and quota decisions preserve the selected route and queued work.
* The compact Library supports an expanded navigation option. Title bars and window placement follow the app. Approval controls stay accessible in narrow windows.
* The installer validates versioned files, offers repair, protects unexpected files and coordinates with the offline npm launcher. Both use the same per-profile source and data outside npm caches.
* Activity distinguishes provider readings, local measurements and estimates. Search scores are independent of records in other apps and previews. Restoring a window applies placement before showing its content.

Read the [release notes](docs/release-2.0.0.md), [verification matrix](docs/verification.md) and [security model](SECURITY.md) for availability and limits.

## 1.2.2

The [previous Windows release](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v1.2.2) introduced the compact title bar, navigation and Library density retained in 2.0.
