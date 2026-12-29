# Install, test or package Lab on Windows

## Pick the right launch path

For a first installation, download the [Windows x64 installer](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.2.0) and choose **Install**. The portable directory and local npm tarball are developer build outputs. Only the installer and its verification files are distributed on GitHub. Use a dedicated test account or the isolated test root below when evaluating it beside 1.x. A normal launch of **any** of them uses the real profile.

| Entry | Requirements | What happens |
| --- | --- | --- |
| `Artifacts-Lab-2.2.0-Setup-x64.exe` | Windows x64, standard desktop and .NET Framework 4.8 | Per-user setup, Start entry, uninstaller and eligible GitHub update checks. No Node installation needed. |
| `npx artifacts-lab` | Windows x64, x64 Node.js 22+ and npm | Verifies the exact build and downloads it from GitHub when needed. |
| `Windows\Artifacts Lab.exe` | Keep the entire Windows directory together | Starts directly. Keep that folder in place if you create shortcuts from it. |
| Private offline test archive | Windows x64, x64 Node.js 22+ and npm | Includes the installer for disconnected local tests. |

**For manual verification**, get the installer, `SHA256SUMS.txt` and its `.sig` from a trusted source. Check the digest. The updater verifies the detached signature against its pinned public key. For the local tarball use `LOCAL-SHA256SUMS.txt`. A checksum by itself cannot authenticate the publisher. These binaries have no Windows Authenticode certificate. Follow your Windows and workplace policies. The update signature does not remove Windows reputation warnings.

```powershell
# From the checkout. If you have only the copied release folder, set $bundle to its full path.
$bundle = (Resolve-Path .\release\2.2.0).Path
$setup = Join-Path $bundle 'Artifacts-Lab-2.2.0-Setup-x64.exe'
$tgz = Join-Path $bundle 'artifacts-lab-2.2.0.tgz'
Get-FileHash -LiteralPath $setup -Algorithm SHA256
Get-Content (Join-Path $bundle 'SHA256SUMS.txt')
if (Test-Path -LiteralPath $tgz) {
  Get-FileHash -LiteralPath $tgz -Algorithm SHA256
  Get-Content (Join-Path $bundle 'LOCAL-SHA256SUMS.txt')
}
```

## Launch from npm

Use Windows x64, 64-bit Node.js 22 or later, and npm with npx. You can run this from an empty directory.

```powershell
npx artifacts-lab
```

If PowerShell blocks the script wrapper, use `npx.cmd artifacts-lab`. To request an explicit version use `npx artifacts-lab@2.2.0`. Use `npx artifacts-lab@latest` for the latest npm release.

The [npm package](https://www.npmjs.com/package/artifacts-lab) contains a small launcher, its release manifest, README and licence. It has no dependencies or installation scripts. When the exact build is absent, it downloads about 140 MB from the matching GitHub Release. It verifies the publisher signature on the checksum, checks the installer digest, runs setup in provision-only mode and removes the temporary download. Every launch checks the full runtime file list and hashes. If any file is unexpected, the launcher stops. Use the matching installer to repair the build.

Lab keeps your profile and apps outside npm’s cache. The normal launcher uses Personal. You can switch to Work inside Lab. For a registered Lab Start entry, an uninstaller and in-app update checks, open the matching Windows installer and choose **Add to Start** if offered. The installer uses the same library. The isolated test root described below also applies to npx.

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

The launcher is small and dependency-free. The offline tarball is about 140 MB because it includes the exact installer. It checks the payload digest, uses `/S /ProvisionOnly` for extraction if needed, verifies the runtime file set and hashes before launch, then detaches. It strips temporary npm executable paths and sensitive environment variables. User data is independent of every npm cache. If verification fails, use a trusted installer to investigate. The launcher leaves unexpected content intact.

## Windows setup and continuity

Search for **Artifacts Lab** in Start. Setup writes the executable icon and `ArtifactsLab.Personal` [Windows application ID](https://learn.microsoft.com/en-us/windows/win32/shell/appids) into the staged shortcut before activating it. The host and the Guide use that same identity. Installed apps have separate identities for each profile and app. Lab only refreshes existing, recognized shortcuts and never pins itself.

With `npm start` or `npm run dev`, the development library and shortcut files live under `%LOCALAPPDATA%\Artifacts Lab\Development` unless a temporary test root is set. Development and test roots have separate taskbar groups. The installed Personal host can use Windows toasts. Work, development and unregistered copies use their own tray icons. Test notifications stay inside the main process because [initializing the Windows toast presenter can register a shortcut](https://github.com/electron/electron/blob/v45.8.2/shell/browser/notifications/win/windows_toast_activator.cc#L223-L307).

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

To remove the program, quit both profiles and use Windows Installed apps. Uninstall retains user data. Remove unwanted apps through the Library first to remove their individual links. A shortcut pointing to a removed runtime needs a trusted reinstallation. Keep any earlier version required for recovery.

## Build the distribution

Build on Windows x64 with PowerShell 7, Git, Node and npm as above, NSIS 3 (tested 3.12) on PATH and the 64-bit .NET Framework compiler in `%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319`. Internet access may be required for dependency and Electron downloads. The GitHub build command is local. It enables the update channel in the payload and packs a **private** test archive.

```powershell
Get-Command makensis.exe
npm ci
npm run package:github
npm run apps
```

For developer builds with the GitHub updater disabled use `npm run package` instead. Generated outputs live under `dist`, `out`, `release\2.2.0` and `release\Applications`. A signed candidate is protected from routine repackaging. Preserve the whole signed set together before rebuilding elsewhere. The Windows build embeds ASAR integrity metadata and a pinned compiler, guide assets, the document reader, model and licence notices. The media, player and device helpers use Windows system components. Each helper hash is bound to the app archive. The setup verifier holds the expected runtime file list. Inspect [the build](../scripts/assemble.mjs), [packaging](../scripts/package.mjs), [verifier](../packaging/VerifyRuntime.cs) and [launcher](../packaging/launcher.cjs) together.

## Preparing the public npm launcher

Publishing a stable Windows release starts [Publish npm launcher](../.github/workflows/publish-npm.yml). Create the release from a commit containing this workflow. Give it a stable `vX.Y.Z` tag matching `package.json`, attach the installer and both checksum files to the draft, then publish it on GitHub. A tag push, pull request, draft or prerelease cannot publish to npm. Use a maintainer account for the release. GitHub suppresses follow-on events from releases created with the default Actions `GITHUB_TOKEN`.

The Windows packaging job checks the public asset URLs, sizes, digests and publisher signature. It uses 7-Zip to extract the verified installer without executing it, hashes the runtime files and checks them against the embedded verifier. It builds and inspects a six-file package. The source project and offline archive stay private. The Windows signing key stays on the build PC.

The [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for `artifacts-lab` is GitHub Actions, owner `ThomasRohde`, repository `artifacts-lab`, workflow **`publish-npm.yml`**, environment **`npm`**, with direct `npm publish` enabled. Keep the environment restricted to version tags (`v*.*.*`). Only the registry job has OIDC access. It checks the transferred archive, publishes with provenance and verifies the registry integrity and tag. It needs no stored npm token. Never add an account token to this workflow.

New stable versions advance `latest`. A backport below `latest` uses `maintenance` so it cannot downgrade npx. Repeated notifications with identical package integrity are safe. A conflicting archive stops the run. After a temporary failure, rerun **all jobs** on the original release event. Check [the Actions history](https://github.com/ThomasRohde/artifacts-lab/actions/workflows/publish-npm.yml) and the registry before announcing the release.

### Rehearsal and local checks

**Run workflow** is a rehearsal only. On a branch it reconstructs the package for the version in the checkout and compares it with npm. On a permitted tag with an identical published package it also tests the OIDC exchange using npm's dry run. The workflow never publishes on manual dispatch.

On Windows with Node 26.15.1, npm 11.21.3 and 7-Zip, use `npm run package:npm -- --from-github` for the same reconstruction from public assets. A release developer with the original signed files, runtime directory and `out/build.json` can instead use `npm run package:npm`. Both commands only write a candidate and receipt under `release\2.2.0\npm\candidate-*` for version 2.2.0.

For the full desktop checks on the original build machine, use the printed candidate folder name. The first Windows test uses the local archive and downloads the public installer. The second uses a blank npm configuration and runs the unqualified public command after checking that the registry’s latest integrity matches the receipt. Both use temporary profiles and new npm caches.

```powershell
$candidate = 'candidate-REPLACE_WITH_PRINTED_SUFFIX'
pwsh -NoProfile -File tests/package-switch.ps1 -NpmCandidate $candidate
npm view artifacts-lab@latest version dist.integrity --registry=https://registry.npmjs.org/
pwsh -NoProfile -File tests/package-switch.ps1 -NpmCandidate $candidate -Registry
```

The registry may take a few minutes to finish processing a new version. Wait for the correct version and integrity before launching. Never add the npm tarball to the Windows updater assets.

## Update trust and the major boundary

Only a GitHub-channel build registered at the installed Personal shortcut can offer updates. The setting controls daily checks. To move from 2.0.0, use **Settings → Check for updates → Download update → Quit & open setup** and choose **Update → Open Lab**. From 2.0.1 onward, **Update & restart** starts the download and reopens Lab after a verified in-app update. If work starts during download, the verified file stays ready. Finish the work and click again. Opening the installer separately keeps the regular setup wizard. The updater waits for outstanding work, validates the exact repository and asset metadata, verifies the signature on the one-line checksum, streams a bounded download, checks the digest and verifies the file again before starting setup. A failure leaves the running version in place.

The stable Windows release is distributed through GitHub **Latest**. Keep the exact `Artifacts-Lab-2.2.0-Setup-x64.exe` filename. The 2.x updater looks at up to 50 [public releases](https://docs.github.com/en/rest/releases/releases#list-releases), chooses the newest stable tag in its own major and rejects mismatched metadata.

The 1.2.2 updater checks GitHub Latest for the old `-Setup.exe` filename. When it sees only the x64 installer, it reports a failed update check and leaves the installation untouched. Never add a copy under the old name, which would allow an incompatible upgrade offer. For a 1.x library, follow the [manual migration and recovery steps](migration.md).

The publisher runs `pwsh -NoProfile -File .\scripts\sign-update.ps1` only on a reviewed GitHub-channel build, using the existing Windows-protected RSA key outside the repository. Never include private signing material in a checkout, package, test fixture or release. Rotate through a release authenticated by the previous key. A lost key requires a manually trusted installation.

See [verification](verification.md) for controlled update, repair, migration and clean-cache tests. The public updater set is exactly the matching installer, `SHA256SUMS.txt` and `SHA256SUMS.txt.sig`. Keep local test packages, raw evidence, source folders and the tarball out of release assets.
