# Windows builds

Build on Windows x64 with PowerShell 7, x64 Node.js, npm and NSIS 3. The local toolchain was Node 25.9.0, npm 11.21.3 and NSIS 3.12. Run these commands from a new checkout.

```powershell
Get-Command makensis.exe
npm ci
npm run package
Get-Content .\release\SHA256SUMS.txt
Get-FileHash .\release\*.exe, .\release\*.tgz -Algorithm SHA256
```

Packaging installs the pinned Electron runtime if needed, builds the UI and host, embeds ASAR integrity information and bundles the compiler and licence notices. NSIS creates the installer, then npm packs a private launcher containing that exact installer. Internet access may be required to populate the dependency and Electron caches. Generated files belong under `dist`, `out` and `release`. Keep them out of source control.

Builds are unsigned. The checksums help detect changes after a trusted local build. They do not authenticate the publisher. Follow Windows and workplace policy. Test installers in a disposable Windows account before distributing a build.

## Choose a launch method

- **Setup** — Run `release\Artifacts-Lab-1.1.1-Setup.exe`. Setup is per-user. It adds a Start menu entry and an uninstaller. Setup checks the current shortcut, registration and runtime before offering an action. No administrator access is requested by the installer.
- **Portable** — Keep `release\Windows` intact. Run `Artifacts Lab.exe`. A shortcut created here points to this copy, so keep it in place. A stable installed or npm version is preferable for long-lived shortcuts.
- **Local npm** — Use the private tarball below. The package is named `artifacts-lab` and contains a single bin. Only the explicit tarball command is available from this project. A bare `npx artifacts-lab` could resolve an unrelated public package.

```powershell
$tgz = (Resolve-Path .\release\artifacts-lab-1.1.1.tgz).Path
npx.cmd --yes --offline "--package=$tgz" artifacts-lab
```

The local tarball intentionally carries its Windows payload. It is about 130 MB. The small dependency-free Node launcher has no lifecycle scripts. On first run it checks the setup SHA-256, asks setup to provision a versioned runtime with `/S /ProvisionOnly` and checks every unpacked file against its manifest. It also checks the runtime before reuse. An incomplete, changed or unexpected runtime is rejected. There is no remote fetch, public registry dependency or automatic repair of unknown files. These checks assume the package itself is trusted. The executable and setup are unsigned. Compare the local files with `release\SHA256SUMS.txt` before copying them elsewhere.

## When you run setup again

| What setup finds | What to do |
| --- | --- |
| Your current version | Choose **Open Lab** to open your library or bring the existing window forward. **Close** leaves the installation untouched. |
| A recognised older installation | Quit Lab from the system tray. Choose **Update** to install alongside the previous runtime and switch the Start shortcut and uninstaller. **Cancel** retains the old version. |
| An npm runtime without a Start entry | Choose **Add to Start** to register that copy without extracting it again. |
| A newer registered version | Open the installed version. Setup skips the older payload. |
| A newer Personal library without a compatible shortcut | Reopen the host you used most recently. Setup blocks the downgrade. |
| An unrelated shortcut, incomplete runtime or unrecognised installation | Check the Start shortcut and Windows Installed apps. Setup stops before replacing anything. |

A silent repeat of the current registered build exits successfully without reopening the app. A registered upgrade requires the interactive **Update** button. An unattended upgrade attempt, an unverified installation or a protected profile exits with code 3. The npm launcher's `/S /ProvisionOnly` path remains independent of Start and uninstall registration.

## State, versions and uninstall

Setup and npm use `%LOCALAPPDATA%\Programs\Artifacts Lab\Versions\<version>-<digest>`. Staging and rename keep half-extracted builds out of the selected runtime. npm supplies no path used by app shortcuts. Each app has a versioned executable target, a durable icon, a distinct Windows AppUserModelID, and explicit profile and artifact arguments. The Lab rebases its own known app links when a new versioned host opens the profile. A portable launch does not rewrite versioned shortcuts.

One process owns a profile. Repeated launches focus it. Quit an older host from its tray menu before opening a different version. The host records the highest release version per profile to refuse an older packaged writer. Do not copy a newer database into an older release. Keep a backup before upgrade. Upgrade through the interactive installer or a newer trusted npm tarball. GitHub installations support in-app update checks.

Libraries, settings and app data live under `%LOCALAPPDATA%\Artifacts Lab\Profiles`. npm cache changes do not remove them. Close the Lab using **Quit** before uninstall. Setup removes its shipped runtime and main Start shortcut, leaving user data. Remove unwanted individual apps from the Library before uninstall to clear their shortcuts. If a matching runtime is removed, an app shortcut needs the runtime again. Reprovision the same trusted tarball or reinstall. Clearing npm caches is unnecessary.

## GitHub updates

Use the [official release page](https://github.com/ThomasRohde/artifacts-lab/releases/latest) for the initial download. Compare the output of `Get-FileHash .\Artifacts-Lab-1.1.1-Setup.exe -Algorithm SHA256` with the matching line in `SHA256SUMS.txt`. The update signature is separate from Windows Authenticode. The installer has no Authenticode signature.

When the GitHub build owns the Start shortcut, Personal checks the public GitHub API for the latest stable version on startup when due and roughly daily while running. GitHub receives the network request and Lab updater user agent. The request includes no project data, account credentials or profile ID. A pending update can be checked again after restarting. Turn off **Check automatically** in **Settings → Lab updates** to use manual checks only. Work, development, portable and provision-only copies have no update controls.

Select **Update Lab** to review a newer version. Downloading requires a click. The host checks a signed SHA-256 manifest against the embedded [publisher key](../src/core/update-key.ts), checks GitHub asset digests and verifies the downloaded file again before launch. Close installed apps and finish active tasks, save any unsent work and quit Work if open. Choose **Quit & open setup**, then **Update** and **Open Lab**. A cancelled installer leaves your current version in place. If verification fails, Lab keeps running. Retry later or visit the official release page.

### Preparing a stable release

1. Bump the application version, run the checks in [Contributing](../CONTRIBUTING.md) and build with `npm run package:github`. This embeds the GitHub channel flag and skips npm packing. Ordinary `npm run package` builds stay outside this channel.
2. On the publisher's Windows account, run `pwsh -NoProfile -File .\scripts\sign-update.ps1`. The dedicated Windows-protected RSA key is kept outside the repository. Never include a private key in source, a build or a release. Retain the publisher account and protected key for future updates. Rotate keys through a release authenticated by the previous key. Losing access requires a manual installation to establish new trust.
3. Test the installer and publish a stable release tagged `vMAJOR.MINOR.PATCH` with exactly the matching setup executable, `SHA256SUMS.txt` and `SHA256SUMS.txt.sig`. Keep the staged assets together. Verify the published download and latest-release metadata.

## Test a package

After building, run `pwsh -NoProfile -File .\tests\installer-clean.ps1` for a fresh installation test or `pwsh -NoProfile -File .\tests\package-switch.ps1` for app continuity between setup and local npm. Use an interactive Windows test desktop. The scripts use isolated temporary roots. The upgrade test in `tests/setup-flow.ps1` also needs a trusted previous setup executable supplied via `-Previous`. Old binaries are excluded from this repository.
