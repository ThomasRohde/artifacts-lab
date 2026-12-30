# Artifacts Lab 4.0.1

[GitHub release](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v4.0.1) · [npm](https://www.npmjs.com/package/artifacts-lab/v/4.0.1) · [Browser guide](browser.md)

The Library opens directly in the browser. The installed Copilot CLI is now a one-click connection. Studio keeps prompts as drafts when no agent is connected. You can try local examples before connecting anything. The browser lets apps process forms locally while continuing to block network submission.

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

The browser tests use the real browser and SDK with simulated account and model responses. They check automatic launch, one-time use, disconnect, account changes, quota, explicit billing choices, saving a draft while offline, generating an app, adding notes in preview, and blocking direct form submissions. A synthetic turn cannot confirm the entitlement of a particular GitHub account.

## Ship the verified versions

1. Review the Desktop payload. Keep the 4.0.0 installer, checksum and signature in `release/4.0.0`. Use the existing release account and `scripts/sign-update.ps1` to sign the candidate checksums. Run `npm run test:release`. Check the update from the previous build in a disposable Windows environment. The 3.x bridge is documented in [the 4.0.0 release record](release-4.0.0.md).
2. Push the verified commit. Wait for Windows checks and the browser registry isolation workflow. Publish the exact tested commit as a stable `v4.0.1` release with the x64 installer, `SHA256SUMS.txt` and `SHA256SUMS.txt.sig`. Compare the public installer digest with the local file.
3. The [npm workflow](../.github/workflows/publish-npm.yml) rechecks the isolated archive and publishes that tarball via GitHub OIDC. It runs only for stable v4 releases. Verify the npm tag, provenance, SHA-512 and extracted inventory. The Windows package for version 3 stays at its historical version.
4. Dispatch [the browser workflow](../.github/workflows/work.yml) with the published version as input. It exercises the registry copy on a fresh Windows runner with a controlled local registry and outbound network restrictions. Run the network harness only in disposable CI infrastructure.
