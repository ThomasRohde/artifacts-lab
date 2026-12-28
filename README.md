# Artifacts Lab

Build a Windows app with a coding agent, try it in a live preview and pin it to Start. When you want a change, select the part of the running app you want to improve. Studio opens with the source, selection and screenshot ready for review.

**[Download the Windows x64 installer](https://github.com/ThomasRohde/artifacts-lab/releases/latest)** · [Run from source](#run-from-source) · [Examples](examples) · [SDK](docs/sdk.md) · [MIT licence](LICENSE)

![Artifacts Lab Studio previewing Daybreak, a coffee journal with a ratio calculator and a private brew notebook](docs/images/studio.png)

*Daybreak running in Studio with the conversation panel collapsed. Press Ctrl+B to bring the conversation back.*

## Learn inside Lab

Press **F1** or choose **Lab Guide** in the sidebar, tray or a running app’s Lab menu. The guide opens alongside your work. No import, sign-in or AI request is needed. It includes three offline narrated simulations, practice exercises, captions, searchable help and bookmarks. The walkthroughs illustrate the Personal profile. Work availability depends on machine policy.

Progress, playback preferences and bookmarks are local to the active profile. An earlier imported Lab Guide remains a separate app with its own progress. The built-in guide updates with Lab. Narration was generated using Codex Sound.

## Install on Windows

On the [latest release](https://github.com/ThomasRohde/artifacts-lab/releases/latest), open **Assets** and download the file ending in `-Setup.exe`. No Node.js installation is needed. The executable has no Windows publisher certificate. Follow your device policy and verify the checksum before running it.

Choose **Install**, then **Open Lab**. Already using an older version? Quit Lab from the system tray and choose **Update**. The installer keeps your apps and data.

Starting with 1.1.0, registered GitHub installations check for stable releases in Personal. Use **Settings → Lab updates** to check manually or disable automatic checks. When an update is available, choose **Download update**. Lab verifies the publisher signature and the installer before offering **Quit & open setup**. Finish in the Windows installer. [How updates work](docs/packaging.md#github-updates)

## Run from source

Use Windows x64, PowerShell and x64 Node.js with npm. The tested toolchain is Node 25.9.0 with npm 11.21.3. In the repository root, run

```powershell
npm ci
npm run build
npm start
```

The first launch can download Electron. After installing dependencies, `npm run dev` builds and launches in one step. A normal source launch shares the installed Lab's profile. If you already use Lab, quit it from the tray first. For an independent test, see [desktop checks](CONTRIBUTING.md#desktop-checks).

## Try an app without an AI account

1. Choose **Import an app** in the Library. Open [Daybreak.artifact.json](examples/Daybreak.artifact.json).
2. In the preview, enter **23 g** of coffee at **1:16**. The calculator should show **368 g** of water.
3. Choose **Install → Install on Windows**. Open Daybreak from Start, name a brew and save it. Preview changes stay separate from the installed notebook.
4. In Daybreak, press **Ctrl+Shift+E** and select a heading. Studio shows the selection before you send anything. To try a live edit, connect an agent and ask it to add a copper underline to that heading.

Other examples include [Typecase](examples/Surprise.artifact.json) for offline label design, [Lookout](examples/Lookout.artifact.json) for local device readings and [Margin](examples/Margin.artifact.json) for an approved AI rewrite. Imports create new drafts without data, chat history or permissions.

## Pick up where you left off

Lab and installed apps remember their window size, monitor, position and maximized state separately for each profile. If a monitor is disconnected, the window reopens on the primary display. Turn off **Lab → Settings → Remember window size and position** in an installed app to forget its layout and use the default on the next launch.

Ask Studio to remember preferences such as units, filters or a compact view. The [settings API](docs/sdk.md#remembering-preferences) stores those choices locally. Existing apps get window memory automatically. In-app choices depend on what the app saves.

## Build your own

Open **Connections** to check a local Codex, Claude Code, Antigravity or GitHub Copilot client. Sign in through the provider's supported client. Press **Ctrl+N**, choose an agent beside the prompt and describe the app. Check the model, account and billing source before sending.

> Build a small reading journal. Let me enter a title, author and a one-line note. Save entries on this PC and filter them as I type.

- **Iterate in Studio.** Queue follow-up prompts, inspect activity, compare versions and review what gets handed over when switching agents. Your installed version keeps running until you choose **Update app**.
- **Keep the source.** Each app has a manifest, React component and stylesheet. Export them as a single artifact file. Lab hosts installed apps in their own windows with separate local storage and shortcuts.
- **Choose what apps can do.** Review sensitive actions, allow one request or save a grant for that action. Use the window's **Permissions** shield to revoke access. Imported apps start in **Ask first** mode.

## Local data and billing

Lab keeps projects under `%LOCALAPPDATA%\Artifacts Lab\Profiles`. Closing the window leaves the tray process and permitted jobs running. Quit the profile before backing up its folder. Work has a separate library and requires machine policy.

AI requests can send prompts, source and attachments to an external provider. Development access and AI inside an app are separate. Copilot with a Personal OpenAI key uses metered API billing. Running out of subscription quota never switches you to that key automatically.

| Guide | What's inside |
| --- | --- |
| [Connections](docs/providers.md) | CLI setup, agent capabilities, sign-in and billing |
| [Profiles and permissions](docs/profiles.md) | Personal, managed Work, saved approvals and temporary YOLO |
| [Architecture](docs/architecture.md) and [app SDK](docs/sdk.md) | Electron host, sandbox, storage, tools and background jobs |
| [Windows builds](docs/packaging.md) | Installer, portable build, local npx tarball and upgrades |
| [Contributing](CONTRIBUTING.md) and [security](SECURITY.md) | Testing, trust boundaries and private reporting |

## Licence

Artifacts Lab is available under the [MIT licence](LICENSE). Third-party software and connected services have their own terms.
