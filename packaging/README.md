# Artifacts Lab

Build a Windows app by describing it. Try it in Studio, refine it with a coding agent, then install it with its own window, data and Start shortcut.

```powershell
npx artifacts-lab
```

Use **Windows x64**, **64-bit Node.js 22 or later** and npm with npx. If PowerShell blocks the script wrapper, run `npx.cmd artifacts-lab`. Approve npm’s package prompt on the first run.

[Windows installer](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v{{version}}) · [Getting started](https://github.com/ThomasRohde/artifacts-lab#start-with-an-app-you-can-use) · [SDK](https://github.com/ThomasRohde/artifacts-lab/blob/v{{version}}/docs/sdk.md) · [Report an issue](https://github.com/ThomasRohde/artifacts-lab/issues)

![Artifacts Lab Library with sample Windows apps](https://raw.githubusercontent.com/ThomasRohde/artifacts-lab/v{{version}}/docs/images/library-2.png)

## Try it

1. Press **F1** for the narrated guide or try a [sample app](https://github.com/ThomasRohde/artifacts-lab/tree/v{{version}}/examples/v2) with **Import an app**. You can run local examples without an AI account.
2. To create your own app, open **Connections** and choose a supported local client. Lab supports Codex, Claude Code, GitHub Copilot and Antigravity. Check the selected model, account and billing before sending a request.
3. Preview your app, review its requested access and choose **Install**. Press **Ctrl+E** in the running app to edit it again.

## What npx does

This is a dependency-free launcher with no installation scripts. It checks for the exact desktop build and downloads the Windows x64 installer from GitHub Releases on first use if needed. Allow about 140 MB for that download. The launcher checks the signed checksum, verifies the installer, extracts the app for the current Windows user and checks the runtime files before starting Lab. The Windows executable has no Authenticode certificate.

The installer and npx use the same local library for each profile. Your apps, settings and shortcuts live outside npm’s cache. Only use this on a PC where you trust the publisher. Follow your organization’s installation policies.

- Use `npx artifacts-lab@latest` to request the latest npm release, or `npx artifacts-lab@{{version}}` for this version.
- For a Lab Start entry, Windows uninstall support and in-app update checks, run the [matching installer](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v{{version}}) and choose **Add to Start** if offered.
- **Upgrading from 1.x?** Back up your library and read the [migration guide](https://github.com/ThomasRohde/artifacts-lab/blob/v{{version}}/docs/migration.md) before launching.

[Profiles and permissions](https://github.com/ThomasRohde/artifacts-lab/blob/v{{version}}/docs/profiles.md) · [Source and MIT licence](https://github.com/ThomasRohde/artifacts-lab)
