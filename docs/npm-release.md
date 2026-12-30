# Windows and npm release procedure

> These instructions describe the 3.x Windows distribution. For 4.x use [the browser guide](browser.md) and [current release procedure](release-4.1.0.md).

Always release the same version and Windows build on both channels. The desktop source package and the single-archive engineering tarball stay private. Use a reviewed clean checkout, PowerShell 7.4 or newer, Node with TypeScript stripping, npm 11, 7-Zip, NSIS 3 and the build tools in [packaging](packaging.md). The **end user** needs only Windows and Node with npm for the registry path.

## Prepare and sign

1. Confirm the previous stable tag and the two public package versions. Update the source version, lockfile root, agent client identifiers and previous-updater fixtures. Keep the union of public installers, signatures and checksum files needed by `tests/release.mjs` under the matching `release\<version>` folders.
2. Set `tests/previous-npm.json` to the verified receipt for the prior public pair. Compare its SHA-512 entries to the two published archives before committing. `scripts/test-registry-pair.ps1 -Previous` fetches these pinned inputs on the online preparation machine. Only the two archives and their receipt go to the upgrade test.
3. Build the production payload. Verify the setup file, use `extractFiles` in `scripts/npm-release.mjs` to match its entire inventory to the staged Windows directory and embedded verifier, and review the diff before signing. Sign only on the publisher’s protected machine. Keep the build directory intact until verification finishes.

```powershell
npm ci
npm run check
npm run lint
npm test
node --test tests/npm-release.test.mjs
npm run build
node --import tsx tests/registry-seed.ts
pwsh -NoProfile -File scripts/test-registry-pair.ps1 -Previous
npm run package:github
pwsh -NoProfile -File scripts/sign-update.ps1
npm run test:release
npm run package:npm
```

`scripts/sign-update.ps1` uses the existing Windows-protected signing key outside the checkout. It authenticates the existing Setup checksum and the exact canonical npm manifest separately. Only the installer and three verification assets go to GitHub. Never upload keys, temporary package directories, synthetic fixtures, private tarballs, credentials or profile data as release assets.

The public packer verifies the signatures, extracts the NSIS archive with 7-Zip, checks its embedded runtime inventory, and recreates the exact signed list. It builds the platform package first, then the launcher. `npm pack --offline --ignore-scripts` runs in fresh directories. The packer checks both the npm and tar inventories, compares every file against staging, checks SHA-512 and saves a receipt. It deletes its temporary copies. No client has to install 7-Zip or access GitHub.

## Before publishing

Run the following checks, substituting the candidate name printed by the packer. Keep the evaluation desktop separate from real accounts. The loopback harness always creates its own npm user and global settings, home, caches, app profiles and program folders.

```powershell
pwsh -NoProfile -File tests/registry/check.ps1 -Candidate release\3.1.1\npm\candidate-B -Baseline out\previous-npm -Fixtures out\registry-fixtures
pwsh -NoProfile -File tests/patch-setup.ps1
pwsh -NoProfile -File tests/patch-setup.ps1 -Previous 2.3.2 -Preprovision
pwsh -NoProfile -File tests/package-switch.ps1
pwsh -NoProfile -File tests/gateway-distribution.ps1 -Candidate release\3.1.1\npm\candidate-B
```

The second Setup test needs the verified 2.3.2 bridge installer in `release\2.3.2`. It exercises a prior npm launch of the target build. Both Setup tests check the existing shortcuts, Studio draft, installed data, Work isolation and return to Personal with one update confirmation.

Push the reviewed commit and verify Windows checks. Create a **draft** for the exact commit and stable tag. Upload only `Artifacts-Lab-3.1.1-Setup-x64.exe`, `SHA256SUMS.txt`, `SHA256SUMS.txt.sig` and `npm-runtime.sig`. Dispatch [Test registry-only Windows deployment](../.github/workflows/registry-check.yml) on main with the draft’s numeric ID. Verify both archive digests against the local receipt before publication. A failing job or mismatched digest stops the release. Repeat for changed artifacts.

The hosted workflow stages the packages and synthetic data before testing. Its separate disposable Windows job has no checkout and no publish credential. It uses a loopback-only read-only npm mirror with an internal-style path. Windows outbound default deny leaves only the Actions control plane and DNS infrastructure. Positive TCP connections before the test and failed connections to the same IPs during and after it cover GitHub web, API, raw files, codeload, objects, release assets and public npm. Windows Filtering Platform denials and connection events provide independent evidence. A file-access canary checks Personal isolation. The test stops the mirror for the offline phase. Network configuration changes are guarded by hosted-runner checks. Never run the hosted network mode on a workstation.

Use the `network-evidence` artifact and the job log to review the two SHA-512 values, loopback registry requests, process and DNS observations, startup timing, offline operation, approval and corruption failures, host identity, app shortcuts, concurrent profiles, version conflicts, upgrade from the previous release and Setup interoperability. Rehearsal on a local machine does not establish network isolation.

## Publish and verify

[Publish npm distribution](../.github/workflows/publish-npm.yml) runs for stable public GitHub releases. The protected `npm` environment must permit the matching version tag. Both packages need an npm trusted publisher for `ThomasRohde/artifacts-lab`, workflow `publish-npm.yml`, environment `npm`, with publish permission. Only the final Windows publishing job can request OIDC tokens. It has no checkout or repository code execution. A first-ever package may require a one-time publisher sign-in and bootstrap. Create it only from the verified platform tarball after all pre-publication gates pass. Verify owner, integrity and the retrieved bytes, then configure its trust before publishing the Windows release. Never add a long-lived npm token.

The signed release is reconstructed and the pair is exercised again in isolation. The publishing job checks both archives, publishes or recognizes an identical platform version, downloads and verifies its registry bytes, then repeats for the launcher. npm can accept a publish several minutes before the full version appears. The archive may still return HTTP 404 after indexing. The workflow retries the metadata and file reads up to 80 times at 15-second intervals per package. A different digest or download URL stops the job immediately. On timeout, first check both the version and the tarball. Wait for a pending upload to settle before rerunning a job.

Exact versions are immutable. If the second publication fails, a retry can reuse a byte-identical platform package. Stop on any conflict. Do not replace a published tarball, move an older release over `latest` or roll back the Windows version marker. Older maintenance releases use `maintenance`. A manual tag dispatch of the publisher can test OIDC for existing versions without publishing.

After publication, independently check the live metadata, registry downloads, Windows updater and clean npx launch. Run `tests/package-switch.ps1 -Registry -NpmCandidate candidate-B` with the signed local build. Dispatch `registry-check.yml` again with `draft=public`. This replaces both freshly built archives with the verified bytes actually retrieved from npm and exercises them with external network access blocked. Retain the report and compare its digests to the release. For the bootstrap release also verify that the platform trust can be exchanged.
