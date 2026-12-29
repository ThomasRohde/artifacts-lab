# Verified upgrades through your npm registry

This patch brings the Windows package into the same GitHub Trusted Publishing workflow as the launcher. Each package can carry its own npm provenance. The release job waits for npm to serve the exact Windows archive before publishing the launcher.

This release also fixes a Windows issue that could leave an app blank when you opened it from Library or a running tray process.

The Windows upgrade test starts with the published 2.3.0 packages. It opens the saved app in Work and Personal and checks its data, settings, permissions and shortcut while GitHub and public npm are blocked.

Quit the profile from its tray menu before upgrading. In an empty directory on Windows x64 with 64-bit Node.js 22 or newer and npm, run the command for your profile.

```powershell
npx artifacts-lab@2.3.1 --profile work
npx artifacts-lab@2.3.1 --profile personal
```

**For administrators** — Approve both `artifacts-lab@2.3.1` and `@trohde/artifacts-lab-win32-x64@2.3.1` on your registry. Run `npm audit signatures` in a clean project with the packages installed to verify their attestations where your registry supports them. The runtime verifies Lab’s signed inventory without contacting GitHub.

**For Windows Setup** — Use the installer below or the update offered by a registered Personal installation. No Node installation is required. Lab verifies its publisher signatures independently of Windows. The installer has no Windows Authenticode certificate.

[Enterprise guide](https://github.com/ThomasRohde/artifacts-lab/blob/v2.3.1/docs/enterprise.md) · [Verification](https://github.com/ThomasRohde/artifacts-lab/blob/v2.3.1/docs/npm-release.md)
