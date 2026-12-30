# Artifacts Lab 4.0.0 release guide

Check the [release channel](https://github.com/ThomasRohde/artifacts-lab/releases) and your configured registry for availability. Desktop starts in Personal. Work runs in an existing browser. SDK 2 packages move between editions subject to capability checks. Personal applications, permissions and native hooks remain in the original Desktop library. Work uses a new root. [Review migration steps](work.md) before updating. An npm upgrade to 4 changes what the command starts. Use `npx artifacts-lab@3` only for the historical native launcher.

## Reproduce the candidate

Use a clean Windows x64 checkout. In a separate no-Desktop checkout run `npm start -- --no-open` with Node.js 24 and npm. Check first and repeated launches. For complete testing use the Desktop prerequisites from [packaging](packaging.md). Use only disposable test profiles.

```powershell
npm ci
npm run check
npm run lint
npm test
npm run build:desktop
npm run test:gateway
npm run test:platform
npm run test:pc:ci
npm run test:tune
npm run docs:check
npm run package:npm
npm run test:work
node tests/work-browser.mjs msedge --gateway --migration --guide --documents
node tests/work-browser.mjs chrome --gateway --guide --documents
node --import tsx tests/profiles.mjs
node --import tsx tests/guide.mjs
node --test tests/npm-release.test.mjs
```

Check the [ledger](editions.md) and live agent, hook, rollback, migration, security and browser evidence separately. The synthetic Studio test cannot establish account entitlement or real hook delivery. Use the hosted Work workflow for a fresh checkout, lifecycle-disabled starts, tarball checks and network-isolated Windows acceptance. Never run the network restriction script on a working machine.

## Release order

1. Preserve all 3.x npm versions. Verify Windows-only 3.1.2 against the 3.1.1 release, including a signed update and an installed patch test. Its workflow must skip npm publication. Keep the bridge visible on GitHub so old clients that filter major versions can find it. Never silently change an installed 3.x Work profile.
2. Build Desktop with `npm run package:github`. Verify the Windows payload, sign the checksum file using `scripts/sign-update.ps1` with the authorized release key, run the signed release checks in `tests/release.mjs` and the installed patch test in `tests/patch-setup.ps1`. Rebuild and re-sign if any shipped bytes change. Promote only after the release gates pass.
3. Publish the exact tested Git commit with its x64 installer, SHA256SUMS.txt and SHA256SUMS.txt.sig. Confirm the GitHub updater first sees the bridge from 3.1.1 and then 4.0.0 from 3.1.2. Verify installer hashes against a fresh download. Check application IDs, shortcuts, versions, permissions and history in isolation before any Personal update.
4. Only stable v4 release events trigger Work publication. The reusable Work workflow builds the consumer tarball, computes its SHA-512 and tests the same bytes in a checkout-free job. The npm environment job uses OIDC and provenance, consumes the tested artifact and checks its digest, package identity and existing registry tags before publishing. The Windows runtime package is not updated. Manual workflow dispatch on a stable tag rehearses publication with dry-run. Do not retry by moving tags.
5. Verify the public tarball, provenance and latest tag. Run the Work workflow again with the exact published version as input, forcing a registry fetch. Retain the dependency inventory, startup timings and network evidence. A failed gate leaves that release unverified.

See the [IT handout](work-it.md) for what runs on the workstation.
