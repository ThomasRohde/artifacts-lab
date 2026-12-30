# Install, test or package Lab on Windows

> These instructions describe the 3.x Windows distribution. For 4.x use [the browser guide](browser.md) and [current release procedure](release-4.1.0.md).

## Pick the right launch path

Choose [npm](#launch-from-npm) or download the [Windows x64 installer](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v3.1.1) and choose **Install**. The portable directory and local npm tarball are developer build outputs. Only the installer and its verification files are distributed on GitHub. Use a dedicated test account or the isolated test root below when evaluating it beside 1.x. A normal launch of **any** of them uses the real profile.

| Entry | Requirements | What happens |
| --- | --- | --- |
| `Artifacts-Lab-3.1.1-Setup-x64.exe` | Windows x64, standard desktop and .NET Framework 4.8 | Per-user setup, Start entry, uninstaller and eligible GitHub update checks. No Node installation needed. |
| `npx artifacts-lab@3` | Windows x64, x64 Node.js 22+ and npm | npm resolves the complete Windows dependency from your configured registry. The launcher checks the signature and installed runtime. |
| `Windows\Artifacts Lab.exe` | Keep the entire Windows directory together | Starts directly. Keep that folder in place if you create shortcuts from it. |
| Private offline test archive | Windows x64, x64 Node.js 22+ and npm | Includes the installer for disconnected local tests. |

**For manual verification**, get the installer, `SHA256SUMS.txt` and its `.sig` from a trusted source. Check the digest. The updater verifies the detached signature against its pinned public key. For the local tarball use `LOCAL-SHA256SUMS.txt`. A checksum by itself cannot authenticate the publisher. These binaries have no Windows Authenticode certificate. Follow your Windows and workplace policies. The update signature does not remove Windows reputation warnings.

```powershell
# From the checkout. If you have only the copied release folder, set $bundle to its full path.
$bundle = (Resolve-Path .\release\3.1.1).Path
$setup = Join-Path $bundle 'Artifacts-Lab-3.1.1-Setup-x64.exe'
$tgz = Join-Path $bundle 'artifacts-lab-3.1.1.tgz'
Get-FileHash -LiteralPath $setup -Algorithm SHA256
Get-Content (Join-Path $bundle 'SHA256SUMS.txt')
if (Test-Path -LiteralPath $tgz) {
  Get-FileHash -LiteralPath $tgz -Algorithm SHA256
  Get-Content (Join-Path $bundle 'LOCAL-SHA256SUMS.txt')
}
```

## Launch from npm

Use Windows x64, 64-bit Node.js 22 or later, and npm with npx. From an empty directory choose one launch command.

```powershell
npx artifacts-lab@3
npx artifacts-lab@3 --profile personal
npx artifacts-lab@3 --profile work
npx artifacts-lab@3.1.1 --profile=work
```

The default is Personal. Work uses its own profile from startup. npm downloads the matching Windows package through your configured registry. No external binary fetch, post-install script or GitHub account is needed. The first launch prepares and verifies the desktop. Later launches verify and reuse it.

For an update, quit that profile from the tray. Run `npx artifacts-lab@3 --profile work` or `--profile personal` in your approved npm context. See [enterprise deployment](enterprise.md) for registry requirements, offline operation, performance, network policy and error recovery.

## Packaging an app with native operations

Add one optional flat `pc/` folder next to `manifest.json`, `app.tsx` and `styles.css`. Both build paths use the [same source loader](../scripts/source.mjs). Generated `.artifact.json` files carry the text under `source.native`. Review it before installation. No grants, runtime data, programs installed on the developer's machine or credentials should accompany it. See [PC Access](pc-access.md#runtimes-and-packaging).

The Windows payload for Setup and npm includes the same verified `LabPc.exe` broker, Guide lesson and source examples. The native worker needs no npm download and starts only on an approved request. Keep the broker with its matching host. Local PowerShell policy and installed runtime availability still apply.

## Connecting a local client

Studio, Developer Pulse and Build Journal use the same SDK 2 on both distribution channels. An approved client can use the [CLI and MCP bridge](gateway.md) from the matching profile's `Gateway\LabGateway.exe`. The app and helper run outside npm's cache. Use this helper for repository hooks. The npm launcher verifies the matched desktop and forwards CLI commands. Supplying `--profile work` never selects a Personal registration. Lab must be available unless the user has explicitly enabled supported tray wake. A hook never starts the desktop.

## Try a clean library without touching an installed copy

Use one PowerShell session for the steps below. This test environment redirects Lab's database, simulated installation, uninstaller, Start links and Desktop shortcuts. It skips machine registration, login registration and scheduled update checks. It does **not** isolate the Windows account, installed CLI sessions, real external providers, clipboard or files you choose. To test offline, import a local example, use the Guide or try an Explorer simulation. Send no prompts or external requests.

```powershell
$trial = Join-Path ([IO.Path]::GetTempPath()) ("ArtifactsLab-test-review-" + [guid]::NewGuid().ToString("N"))
$env:ARTIFACTS_LAB_TEST_ROOT = $trial
New-Item -ItemType Directory -Path $trial | Out-Null
& (Join-Path $bundle 'Windows\Artifacts Lab.exe')
```

For the isolated Setup path, quit that host in the tray, keep the same variable, run `& $setup` and choose **Install → Open Lab**. The trial's main shortcut is under `$trial\Start Menu\Artifacts Lab`. In a separate PowerShell session the variable will be absent. Avoid opening a trial shortcut outside this test environment. Keep the trial root while testing. Quit both profiles when finished.

## Private offline npm test without a checkout

Set `$tgz` to the absolute path of the trusted tarball. For an isolated trial, set `$trial` and the environment variable above first. The following commands need no prior Lab install or source checkout. The tests used Node 25.9.0 with npm 11.21.3.

```powershell
$env:npm_config_userconfig = Join-Path $trial 'blank.npmrc'
$env:npm_config_update_notifier = 'false'
New-Item -ItemType File -Path $env:npm_config_userconfig -Force | Out-Null
$launch = Join-Path $trial 'clean a'
New-Item -ItemType Directory -Path $launch | Out-Null
Push-Location $launch
try {
  npx.cmd --yes --offline --cache (Join-Path $trial 'cache a') "--package=$tgz" artifacts-lab
} finally {
  Pop-Location
}
```

For the second launch use new folder names `clean b` and `cache b` in the same trial. Try saving a record, quitting, then starting through Setup. Run npx again with another new cache to verify the same record. Do not clear existing npm caches. Use the explicit local tarball for this offline test.

This private, single-archive engineering fixture has a disposable test signature and includes the installer. Both public packages use the production verification key and the separately signed inventory. Never publish this fixture.

## Windows setup and continuity

Search for **Artifacts Lab** in Start. Setup writes the executable icon and `ArtifactsLab.Personal` [Windows application ID](https://learn.microsoft.com/en-us/windows/win32/shell/appids) into the staged shortcut before activating it. The host and the Guide use that same identity. Installed apps have separate identities for each profile and app. Lab only refreshes existing, recognized shortcuts and never pins itself.

With `npm run dev:desktop`, the development library and shortcut files live under `%LOCALAPPDATA%\Artifacts Lab\Development` unless a temporary test root is set. Development and test roots have separate taskbar groups. The installed Personal host can use Windows toasts. Work, development and unregistered copies use their own tray icons. Test notifications stay inside the main process because [initializing the Windows toast presenter can register a shortcut](https://github.com/electron/electron/blob/v45.8.2/shell/browser/notifications/win/windows_toast_activator.cc#L223-L307).

For a normal installation, run the installer in a regular Windows session with no test variable. Quit any running Lab instances from the tray first. **Read the [migration guide](migration.md) before updating from 1.x.**

| Setup result | Action |
| --- | --- |
| New profile | Choose **Install**, then **Open Lab**. |
| Same recognized build | **Open Lab** starts or focuses it. **Close** leaves it alone. |
| Recognized npm copy | **Add to Start** registers it without re-extracting. |
| Older registered build | **Update** installs alongside the previous runtime, switches Start and preserves the previous files. The 1.x transition has an extra disclosure and separate library consent. |
| Damaged registered build | **Repair** restores the known file set and keeps the displaced folder marked `before-repair`. |
| Newer version or library | Open the matching or newer host. Setup refuses a downgrade. |
| Unknown files, link or registration | Check Installed apps, the Start shortcut and the program location. Do not force replacement or erase the profile. |

Each entry point uses `%LOCALAPPDATA%\Artifacts Lab\Profiles\<profile>`. Installed and npm runtimes live in `%LOCALAPPDATA%\Programs\Artifacts Lab\Versions\<version>-<digest>`. Setup stages changes before switching the owned shortcut. A single host owns each profile. A second launch focuses the same profile or asks you to quit the other version. App links carry the profile and app ID and target a durable executable. A versioned host refreshes its recognized links when that profile opens. Work stays separate until opened. Portable launches leave existing versioned shortcuts alone.

To remove the program, quit both profiles and use Windows Installed apps. Uninstall retains user data and any runtime also used by npm. Remove unwanted apps through the Library first to remove their individual links. A shortcut pointing to a removed runtime needs a trusted reinstallation. Keep any earlier version required for recovery.

## Build the distribution

Build on Windows x64 with PowerShell 7, Git, Node and npm as above, NSIS 3 (tested 3.12) on PATH and the 64-bit .NET Framework compiler in `%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319`. Internet access may be required for dependency and Electron downloads. The GitHub build command is local. It enables the update channel in the payload and packs a **private** test archive.

```powershell
Get-Command makensis.exe
npm ci
npm run package:github
npm run apps
```

For developer builds with the GitHub updater disabled use `npm run package` instead. Generated outputs live under `dist`, `out`, `release\3.1.1` and `release\Applications`. A signed candidate is protected from routine repackaging. Preserve the whole signed set together before rebuilding elsewhere. The Windows build embeds ASAR integrity metadata and a pinned compiler, guide assets, the document reader, model and licence notices. The media, player and device helpers use Windows system components. Each helper hash is bound to the app archive. The setup verifier holds the expected runtime file list. Inspect [the build](../scripts/assemble.mjs), [packaging](../scripts/package.mjs), [verifier](../packaging/VerifyRuntime.cs) and [launcher](../packaging/launcher.cjs) together.

## Preparing the public npm distribution

Follow the [release procedure](npm-release.md). The repository root stays private. The packer builds two allowlisted packages in separate staging folders and validates the packed bytes. The release workflow requires an isolated, blocked-network test before the Windows package can be published. It retrieves and verifies the Windows archive before publishing the launcher.

## Update trust and the major boundary

Only a non-npm launch from a registered GitHub Personal installation offers GitHub updates. The setting controls daily checks. To move from 2.0.0, use **Settings → Check for updates → Download update → Quit & open setup** and choose **Update → Open Lab**. From 2.0.1 onward, **Update & restart** starts the download and reopens Lab after a verified in-app update. If work starts during download, the verified file stays ready. Finish the work and click again. Opening the installer separately keeps the regular setup wizard. The updater waits for outstanding work, validates the exact repository and asset metadata, verifies the signature on the one-line checksum, streams a bounded download, checks the digest and verifies the file again before starting setup. A failure leaves the running version in place.

The stable Windows release is distributed through GitHub **Latest**. Keep the exact `Artifacts-Lab-3.1.1-Setup-x64.exe` filename. Windows Setup checks up to 50 [public releases](https://docs.github.com/en/rest/releases/releases#list-releases), chooses the newest stable tag on its supported track and rejects mismatched metadata. Version 2.3.2 also accepts 3.x, which retains SDK 2. Earlier 2.x installations are offered 2.3.2 first.

The 1.2.2 updater checks GitHub Latest for the old `-Setup.exe` filename. When it sees only the x64 installer, it reports a failed update check and leaves the installation untouched. Never add a copy under the old name, which would allow an incompatible upgrade offer. For a 1.x library, follow the [manual migration and recovery steps](migration.md).

The publisher runs `pwsh -NoProfile -File .\scripts\sign-update.ps1` only on a reviewed GitHub-channel build, using the existing Windows-protected RSA key outside the repository. Never include private signing material in a checkout, package, test fixture or release. Rotate through a release authenticated by the previous key. A lost key requires a manually trusted installation.

See [verification](verification.md) for controlled update, repair, migration and clean-cache tests. The updater uses the matching installer, `SHA256SUMS.txt` and `SHA256SUMS.txt.sig`. The fourth release asset, `npm-runtime.sig`, authenticates the npm runtime list. Keep local test packages, raw evidence, source folders and the tarball out of release assets.
