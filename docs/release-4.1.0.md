# Artifacts Lab 4.1.0

[GitHub release](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v4.1.0) · [npm](https://www.npmjs.com/package/artifacts-lab/v/4.1.0) · [Browser guide](browser.md)

The Examples gallery now uses up to three columns and keeps its heading and close button in reach on smaller displays. Open any compatible example directly in Studio or install your own copy.

The browser version can be installed as a progressive web app (PWA). Run `npx artifacts-lab@latest` with Node.js 24+ and choose **Install Lab**. It uses the same local library. Reopen it from Start, jump to a new project or Examples from the taskbar, and opt in to quiet Activity alerts under Settings. Keep the Lab terminal running for your apps. The reconnect screen and three narrated guide lessons work even when the local server is stopped, once the offline guide is ready.

Desktop users can update from Settings or use the Windows x64 installer. Browser installation is independent of Desktop. No change of SDK, import, startup program or background service is required.

## Reproduce the checks

Use a clean Windows x64 checkout, Node.js 24 or newer, npm, Edge and Chrome. For Desktop use the [Windows build prerequisites](packaging.md#build-the-distribution). Keep test libraries and credentials separate. Run builds and tests sequentially because the source build generates the Studio type checker shared by both versions.

```powershell
npm ci
npm run check
npm run lint
npm test
npm run docs:check
node --test tests/npm-release.test.mjs
npm run build:browser
npm run test:browser
node tests/work-browser.mjs chrome --packed --gateway --migration --guide --documents
npm run package:github
npm run test:offline
npm run test:gateway
npm run test:pc:ci
```

Run `npm run test:pwa` after building to repeat only the PWA checks. Chrome and Edge use disposable profiles, including real standalone windows without creating shortcuts on the developer's PC. The tests check manifest errors, all icon and screenshot sizes, gallery layout and keyboard dismissal, document persistence, session isolation, shortcut navigation, cold offline launch, audio seeking, restart, revocation and temporary port conflicts. They use controlled notifications and badges to keep test messages off the Windows desktop. The Windows-hosted browser workflow also installs, launches and removes the app using Chrome DevTools in a disposable runner.

The browser tests use the real browser and SDK with simulated account and model responses. They check automatic launch, one-time use, disconnect, account changes, quota, explicit billing choices, saving a draft while offline, generating an app, adding notes in preview, and blocking direct form submissions. A synthetic turn cannot confirm the entitlement of a particular GitHub account.

## Ship the verified versions

1. Review the Desktop payload. Keep the 4.0.1 installer, checksum and signature in `release/4.0.1`. Use the existing release account and `scripts/sign-update.ps1` to sign the candidate checksums. Run `npm run test:release`. Check the update from the previous build in a disposable Windows environment. The 3.x bridge is documented in [the 4.0.0 release record](release-4.0.0.md).
2. Push the verified commit. Wait for Windows checks and the browser registry isolation workflow. Publish the exact tested commit as a stable `v4.1.0` release with the x64 installer, `SHA256SUMS.txt` and `SHA256SUMS.txt.sig`. Compare the public installer digest with the local file.
3. The [npm workflow](../.github/workflows/publish-npm.yml) rechecks the isolated archive and publishes that tarball via GitHub OIDC. It runs only for stable v4 releases. Verify the npm tag, provenance, SHA-512 and extracted inventory. The Windows package for version 3 stays at its historical version.
4. Dispatch [the browser workflow](../.github/workflows/work.yml) with the published version as input. It exercises the registry copy on a fresh Windows runner with a controlled local registry and outbound network restrictions. Run the network harness only in disposable CI infrastructure.
