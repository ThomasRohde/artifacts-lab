# Windows verification

## Registry-only deployment from 2.3.0

Follow [the distribution checks](npm-release.md) for a signed pair. Run [the real npx and desktop harness](../tests/registry/check.ps1) once against the draft and once against verified public tarballs. Local loopback tests establish registry behavior. Only the separate hosted Windows test establishes external network isolation. It uploads registry, operating-system audit, timing and negative-control evidence. The online preparation job checks the previous release against [pinned archive digests](../tests/previous-npm.json) before passing it into the network-restricted VM. It runs the upgrade against the prior public package, preserving synthetic per-profile app data and permissions.

[The public 2.3.0 Windows run](https://github.com/ThomasRohde/artifacts-lab/actions/runs/52478745452) verified both public downloads, tested direct Work with an empty cache and exercised the fully offline path. The earlier baseline used for that first release was a synthetic 2.2.999. The 2.3.1 checks start from the published 2.3.0 build. Older results below describe their named releases.

## Public npm launcher 2.2.0

The [npm release](https://www.npmjs.com/package/artifacts-lab/v/2.2.0) is an 11,019-byte launcher for the original signed-checksum Windows build `2.2.0-e8181207af8f`. Its published tarball and local candidate matched byte for byte. The [launcher tests](../tests/npm-launcher.test.ts) cover signature checks, permitted redirects, short, oversized and modified downloads and temporary file cleanup.

When checking the original offline archive after launcher changes, fetch the matching Windows tag first with `git fetch origin tag v2.2.0`. The release test compares the archived launcher with the tagged source.

The [Windows switch test](../tests/package-switch.ps1) ran with a local candidate and again with the public registry on Windows x64, Node.js 25.9.0 and npm 11.21.3. It exercised an empty launch directory, new caches, the existing host, separate Work settings, a Studio build, the installer, an independent app shortcut and a saved app record. See [launcher packaging and verification](packaging.md#preparing-the-public-npm-launcher).

## 2.2.0 Activity and attention

Run `npm run build`, `npm test` and `npm run test:attention`. The [host tests](../tests/attention.test.ts) exercise cancellation, endpoint matching, escalation, recovery, transaction rollback, legacy reconciliation, notice limits, report permissions, 12,200 history entries and isolation. The [desktop journey](../tests/attention.mjs) creates fresh profiles and covers 100%, 125% and 150% display scaling, light and dark themes, keyboard and mouse review, native app chrome, history filters, expansion, a workflow approval, cancellation, restart, successful recovery, schedule retirement, app-reported warnings and cross-profile denial. Captures stay in `.local/attention` by default. Windows notices are intercepted inside the isolated process. The test drives their callbacks without registering a test executable in Start.

For a release, put the 2.1.1 public assets under `release\2.1.1`, build and sign the candidate, then run `npm run test:release` and `pwsh -NoProfile -File tests/patch-setup.ps1`. The selector and verifier used by the former come from the shipping 2.1.1 commit. The latter runs the installers against isolated Windows roots.

## 2.1.1 Windows Start and taskbar

Run `npm run build`, `npm test`, `npm run apps` and `npm run test:platform` on Windows. The [identity tests](../tests/launch-links.test.ts) cover distinct profiles, development roots and test directories. The desktop [recovery test](../tests/recovery.mjs) delivers two approved test notifications across a restart. It compares the real Electron and Lab shortcut hashes before and after the test without changing them.

Place the previous Windows installer, checksum and signature under `release\2.1.0`. After building and signing 2.1.1, run `npm run test:release` and `pwsh -NoProfile -File tests/patch-setup.ps1`. The release test checks every embedded executable icon against the packaged Lab artwork. The setup test checks the installed shortcut's Windows ID, icon, arguments and target before first launch in a clean root. A second root exercises the update from 2.1.0, including recognized Start and taskbar shortcuts, an unrelated Work entry, saved app data and an unsent draft.

On a normal installation, check that `Get-StartApps -Name 'Artifacts Lab'` lists `ArtifactsLab.Personal`, launch the entry from Start and check its taskbar icon. Test roots do not populate the real Start menu.

## 2.1.0 devices and media

Run `npm run build`, `npm test`, `npm run docs:check`, `npm run apps` and `npm run test:platform` from Windows x64. The SDK now contains 126 operations. [Media tests](../tests/listening.test.ts) exercise grants, revocation, source changes, target replacement, private scopes, continuity across recordings and review of a paused position. [Protocol tests](../tests/player-device.test.ts) use synthetic messages, exercise source and firmware guards and check cleanup when the index is invalid.

Separate local checks used an installed Personal test app, a paired OpenSwim Pro, a local unprotected audiobook, a Windows folder and a source-free Windows media timeline. They verified status and catalogue reading, repeated access, native MP3 encoding, readback of all tracks, quiet breaks, and a paused Windows position change. Control commands and the return trip from exported files used simulations. A real device transfer, listening in water, firmware variants and account synchronization are outside these results. No private device capture or recording is part of this repository.

For the 2.1.0 checkout’s upgrade check, place the 2.0.2 release assets under `release\2.0.2`, then build and sign the candidate and run `npm run test:release` followed by `pwsh -NoProfile -File tests/patch-setup.ps1`. The test extracts the previous updater and compares the embedded native hashes against the packaged helpers.

## 2.0 baseline

Tested locally on 28 December 2026 on Windows x64, OS build 26300, Node 25.9.0, npm 11.21.3, Electron 45.8.2 and TypeScript 5.9.3. Build `2.0.0-5ad83932dbd8`. The public baseline during these checks was `v1.2.2` at `c3e889662b4ee459ebdfb7f085d55cbb4af8440f`. See [Windows checks](https://github.com/ThomasRohde/artifacts-lab/actions/workflows/ci.yml) for public CI and [the Windows release](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.0.0) for the installer and signed checksum. The npm test package stays private.

## 2.0.2 launch and update checks

Run `npm run build`, `npm run test:migration` and `npm run test:sessions` on Windows. The migration test starts the actual 1.2.2 host under a temporary root. It exercises **Later**, **Update & open**, subsequent launch, **Preview first**, a connection change that needs review and restoration. It checks private data and settings, identity, approvals, historical errors and stale install requests. The session fixture distinguishes an earlier failure from a current one. Unit tests cover Work restrictions, a draft or queue change while testing and rollback on a simulated write failure.

For the release test, keep the 2.0.1 installer, checksum and signature in `release\2.0.1`. Build and sign 2.0.2, then run `npm run test:release` and `pwsh -NoProfile -File tests/patch-setup.ps1`. These use the previous updater and a temporary Windows install, respectively.

## 2.0.1 patch checks

After a Windows build, run `npm run test:sessions` with the isolated agent fixture and `npm run test:migration` with the pinned 1.2.2 sources. The session test uses a mock reply and checks the account prompt, draft recovery, history, a fresh chat and persistence across restarts. No prompt goes to a paid provider.

For release verification, retain the signed 2.0.0 installer and verification files in `release\2.0.0`, build and sign the candidate, then run `npm run test:release` and `pwsh -NoProfile -File tests/patch-setup.ps1`. The first checks the previous updater against controlled release metadata and authentic installer bytes. The second uses a temporary installation to test the one-click setup handoff, automatic relaunch, shortcut repair, profile separation and continuity of app data. This exercises the 2.0.1 handoff separately from 2.0.0's interactive wizard.

## Summary

* **102 automated tests passed** with zero skipped. Type checking, ESLint, a production build, reference consistency and all app exports passed. The same [Windows workflow](../.github/workflows/ci.yml) commands passed from a clean Git archive, a blank npm settings file and an empty dependency cache. A first run below a hidden folder appropriately denied a document fixture. Repeating in a regular build folder passed without changing the file policy.
* The generated SDK has **119 operations and 47 component examples**. The Studio worker checked their examples. The contract fixtures cover 15 named preview states. A test extracted the handbook's first project verbatim, compiled and installed it, edited a saved note and read it back after relaunch.
* Reviewed **112 desktop views** across four scale factors. All nine Guide lessons played offline. The six new voice tracks were synthesized with Codex Sound, auditioned and encoded locally. No external speech provider or network is needed for playback.
* Setup verified 77 runtime files. A clean install, repeat setup, repair, 1.2.2 upgrade, restored rollback, clean-cache offline launch, data continuity and removal passed in isolated roots. The published 1.x desktop and its user data were left alone. The publisher signature covers the installer checksum. There is no Windows Authenticode signature.

## How to read the evidence

| Status | Findings |
| --- | --- |
| Implemented and live-verified | Real Windows processes and shortcuts in test roots, local storage, file handles and search, Windows speech, Guide playback, Copilot account and model discovery, Codex generation, editing and runtime reply, Claude and Antigravity development replies, usage discovery and a public GitHub Issues read. |
| Implemented and fixture-verified | Synthetic calendars and documents, API translations, consent for external effects, a local Copilot endpoint, managed task outputs, metered media, interruption, device mappings and restricted Work policy. No synthetic service response establishes live entitlement. |
| Awaiting external authorization | An approved employer account and policy, delegated Microsoft 365 and Google data, most cloud writes, actual BYOK model requests, cloud media, real device actions and installation in a separate managed Windows account. |
| Unavailable or deliberately unsupported | Generic 1.x execution, arbitrary connector passthrough, arbitrary process creation, unattended access with unpinned identities, a bundled general language model, extraction of third-party sign-ins, guaranteed spending limits on unpriced routes and operation after the host fully exits. |
| Incomplete coverage | Full screen-reader certification, multi-machine corporate deployment, actual Windows login startup, background notification delivery to the real notification centre, public download reputation, every provider/model combination, very large corpora and independent security assessment. |
| Blocked | Native Copilot inference had no confirmed remaining allowance. Corporate verification needs an authorized environment. GitHub and npm distribution remain outside this candidate test. |

For finer distinctions see the [agent/model matrix](providers.md), [service and account matrix](services.md), [per-operation contract](reference.md) and [machine-readable catalogue](catalog.json). Each test used a disposable library. A test root does not revoke the signed-in user's access to other Windows programs, network services or paid allowances.

## Acceptance journeys

### A · From idea to installed app

[First app](../tests/first-app.mjs) used a fresh Personal profile. A short Codex prompt requested a new dark lap counter with a lime button, a simple track and stored count. A second prompt added Reset. Both passed TypeScript and preview checks on the first attempt. The test interacted with the result, installed it and reopened it independently after a full quit. Saved data, preference and placement persisted. The two checked drafts started with `e8af56ab3ba3` and `ef037d3bf971`. No special app implementation exists in the host.

[Studio repair](../tests/repair.test.ts) and [semantic checks](../tests/semantic.test.ts) separately exercised failure, scoped documentation lookup, missing declarations, invalid types, credential rejection, bounded repairs, queue preservation and failure without replacing the last working build. [Placement](../tests/placement.mjs) checked normal, maximized, minimized, reset and immediate close. [Window layout](../tests/window-layout.test.ts) covered monitor removal and changed work areas.

### B · Discovery and account changes

[The Windows calendar test](../tests/service-desktop.mjs) started with no source. The app requested the trusted chooser, cancelled it, imported a fictional recurring calendar, asked for access and read three occurrences. An explicit grant survived reopening. Revocation, denial, reconnection, a second account and disconnect all behaved as expected. The old permission did not follow the account. Local chooser and file picker responses were controlled. [Service tests](../tests/services.test.ts) also covered expiry and exact write review. A detected Google sign-in advertised Calendar and Gmail. No private mailbox or calendar was read. A live GitHub CLI read of a public repository succeeded.

### C · Agents, costs and runtime

| Client observed | Evidence |
| --- | --- |
| Codex 0.180.0 | Nine discovered models. Live Studio work, a short subscription runtime reply after explicit review, current allowance and historical activity. One reported window and 28 activity days in the read-only probe. No inference of absent limits. |
| Claude Code 2.1.358 | Three model aliases. Live Haiku session, text stream, completion and usage. Plan identified. No provider quota window was assumed. |
| Antigravity 1.6.4 | Eight session choices, four usage windows and a short low-effort Gemini reply with streaming and usage. Account identity was undisclosed. No automatic account binding. |
| Copilot CLI 1.0.130-12, SDK 2.0.16 | Five listed models and three reported quota windows. Direct sign-in detected, native allowance exhausted. The real client and SDK used a local Responses endpoint and a synthetic credential for three controlled calls covering streaming, cancellation and quota failure. Zero ambient tools. No paid fallback. |

The initial runtime assertion expected a different success label. Inspection of the disposable registry confirmed one completed call and zero saved grants. The assertion was corrected without resending the prompt. [Intelligence](../tests/intelligence.test.ts), [development](../tests/development.test.ts), [billing](../tests/meter.test.ts) and [Copilot](../tests/copilot-local.ts) cover routing, modality constraints, explicit metering, cancellation, revocation during a task, unavailable identity, held queues and separate development/runtime settings. [Offline desktop](../tests/offline.mjs) checked screenshot attachments, unsent drafts, history pagination and denial before a metered request. Live model capability outside the specific replies remains unverified.

### D · Four apps and a new contributor

[Quota](../tests/quota.mjs), [Morning Brief](../tests/brief.mjs), [Document Intelligence](../tests/document-app.mjs) and [Personal Dashboard](../tests/dashboard.mjs) were imported, compiled, previewed, installed and exercised in Electron. The tests used the public SDK. Fictional data included two overlapping meetings, a revised invoice and a second provider. Quota also completed a separate live read-only run with Codex usage, history, an explicitly approved background refresh and disconnect.

Dashboard used named publications and a bounded search action. Updates propagated while it was open. The provider window could close. A compatible change, revocation and removal all produced the expected result. The new Ferry board publication appeared without restarting. A once-only read expired. The [composition tests](../tests/composition.test.ts) verified revision checks, separate write grants, withdrawal, restoration and no escalation through other apps. [Try these steps with fictional records](applications.md).

### E · Automation and interruption

The [builder test](../tests/automation.mjs) saved and exercised a scheduled routine. [Workflow tests](../tests/automation.test.ts) covered user events, thresholds, invalid steps, permission scope and missed runs. [Morning Brief](../tests/brief.mjs) saved a new edition and updated selected shared data after its window closed. [The timer test](../tests/runtime.mjs) confirmed an authorized scheduled run from the tray with all windows closed, then a pause on revocation.

[Crash recovery](../tests/recovery.mjs) terminated the isolated host with two active runs. On reopening, both showed interruption. A repeated event was suppressed, and only the step that had not dispatched could retry once. Notifications were intercepted. This checks local duplicate prevention and conservative recovery. It cannot promise exactly-once delivery by a third-party service.

### F · Personal and Work

[Profile switching](../tests/profiles.mjs) paused queued Personal work while Work opened independently. A permitted background run finished under its original owner. Sixteen disallowed or cross-profile host requests were rejected. No Personal key, queue, app data, runtime selection, schedule or grant appeared in Work. [Core tests](../tests/core.test.ts) applied controlled policies to identity, model, tools, storage, files, package sources and background work. This provides no employer authorization or certification. See the [policy guide](profiles.md).

### G · Conversion and rollback

[Legacy fixture](../tests/legacy-host.mjs) built source from the pinned 1.2.2 commit. [Migration](../tests/migration.mjs) exercised a real v1 app plus a synthetic Quota with a different conversion path. Preview data stayed separate, a failed conversion preserved its original, review gated installation and rollback retained a recoverable v2 checkpoint. Five older source exports round-tripped. The packaged installer also upgraded and restored an independently populated 1.2.2 profile. No personal Quota database or source was used. A merge of arbitrary custom Quota histories remains a manual mapping decision.

### H · Actual Windows files and controlled updates

| Check | Result |
| --- | --- |
| [Portable startup](../tests/portable.ps1) | Three fresh profiles reached Library in 4.16, 1.69 and 1.89 seconds, including UI Automation polling, while the installer was compressing. |
| [Clean Setup](../tests/installer-clean.ps1) | Installed, verified all 77 files, repeated without replacing the shortcut, opened Connections and removed the app while preserving the database. Test mode disables real user registry writes. |
| [Interactive Setup](../tests/setup-flow.ps1) | Repeat setup offered Open. Interactive repair kept a recovery copy. Cancel and silent mode did not repair or cross a major. Running hosts, unrelated shortcuts and newer profiles were protected. The explicit upgrade kept 1.2.2 files and verified an independent rollback under the original host. |
| [Local offline npx](../tests/package-switch.ps1) | Fresh directory, isolated empty cache, private tarball, second cache, reuse, separate Work, saved Daybreak record, Studio rebuild, Setup, Start and Desktop links, three cold starts and a return to npx. IDs, content hashes, data, preferences and permission persisted. Tampering and attempted downgrades failed safely. |
| [Packaged windows](../tests/packaged-apps.ps1) | Initialized a new library with the candidate. A [fixture](../tests/packaged-apps.mjs) used its compiler and the exported apps with zero grants. Windows UI Automation found a control in each of the four app windows and the Guide. The end-to-end installation path is covered in D. An additional [local speech check](implementation.md#32--windows-speech-startup) verified WAV generation inside the packaged app. |
| [Update verifier](../tests/release.mjs) | Both original and candidate publisher signatures passed. Checked embedded installer equality, runtime hashes, all nine actual narration tracks, the reader, checker, model and SDK catalogue inside the ASAR. Controlled GitHub-shaped responses exercised redirects and verified a full download. A damaged signature, changed payload and a file changed before launch were rejected. Failed staging was cleared. |

The 1.2.2 selector **accepts a higher major under its original installer name**. It rejected the 2.0 x64 name. The 1.2.2 client handles that rejection as an update-check error. This prevents an automatic offer when 2.0 becomes Latest. This check ran against a controlled release fixture.

### I · Windows scale, content and accessibility

[Visual review](../tests/visual.mjs) exercised 28 views per display scale at 100%, 125%, 150% and 200% in Electron. These are forced device scale factors, not four separate physical monitors. Reviewed light and dark screenshots, compact and expanded navigation, split and wide Studio, Explorer, Playground, gallery, workflow controls, Guide, permission prompts, installed apps and native frames. Checked Lab at 930 × 660 and 1560 × 940, installed views at 360 × 320 and 1240 × 805. The 40-pixel title strip retains a separate border. Additional [geometry checks](../tests/scales.mjs) covered 20 placements. Browser-only screenshots omit native child surfaces, so the review included actual desktop captures.

Meaningful fixes included a blank guest on cold start, nested scrolling that could obscure approval actions, compact Dashboard layout, wrapped app names and a code example that could expose raw markup. [Guide checks](../tests/guide.mjs) verified audible playback, cue alignment, search, captions, replay, speed, mute, bookmarks, isolation, practice, F1 and progress across restarts. A large resize can still soften the still image behind a trusted prompt. The controls remain in the host.

## Bounded final review

| Perspective | What mattered | Evidence and result |
| --- | --- | --- |
| New user | Can I make something useful without a developer setup, get a meaningful Connect choice, trust what the app reports and recover from a failed edit? | Created Laplight by conversation, used the first app printed in the handbook, chose a calendar from an app and followed the fictional publishing exercise. Fixed cold-start blank content and access to review controls. Confirmed missing quota windows stay absent. |
| Developer | Can I add a source without changing every app, understand the types, find a component and reproduce an example? | Followed a contract from registry to adapter, editor, validator, public types and executable examples. A new dataset appeared in an existing consumer. Fixed the handbook's missing connection declaration, exercised the new fifth provider and removed a slow search plan. [Adapter instructions](architecture.md#extend-a-capability). |
| Administrator | Can a guest cross a profile, preserve a lost grant, retry a paid action or evade review by delegating? Can a user come back to 1.x? | Verified host checks, negative tests, revalidation after approval, propagation of lost dependencies to in-flight work, interrupted-run receipts and independent profile recovery. Strengthened credential redaction and key retirement. A local connector still runs with the Windows user's rights. No claims of comprehensive information-flow control. [Security scope](../SECURITY.md). |

### Performance sample

[Local harness](../tests/performance.mjs), one Windows system, 5,000 synthetic records, one text query shared by every row. Results include broker and validation costs for storage operations. Compilation times include the type worker and TSX transform. These observations are useful for regression checks, without a hardware-independent performance guarantee.

| Operation | Median | Runs |
| --- | ---: | ---: |
| Compile Quota with a fresh worker | 1,136 ms | 1 |
| Compile Quota with the worker available | 396 ms | 5 |
| First local 16-passage embedding batch, including model load and verification | 22 ms | 1 |
| Subsequent 16-passage batch | 0.84 ms | 11 |
| Insert 250 validated records in one transaction | 29 ms | 20 |
| Read 25 records from an indexed group | 1.34 ms | 21 |
| Group and sum 5,000 records | 6.36 ms | 11 |
| Search 5,000 matching records and return 20 snippets | 6.17 ms | 11 |

The earlier text query repeatedly scanned its posting list, taking 1,259 ms on the same dataset. The final implementation starts with matching row IDs and counts hits inside each record. The [regression test](../tests/collections.test.ts) checks that another app, a preview and a second collection do not change the result or score.

### Build identification

```text
264c61ea71530fa8508ebaed15637b45440150e5315338fe66be93e2cefe844c  Artifacts-Lab-2.0.0-Setup-x64.exe
000bf4a0f4bb559246b88f10cbae89724c692cb5e8836f03148dec85a0d06490  artifacts-lab-2.0.0.tgz
```

These hashes identify the installer and the private local test tarball for this build. New builds can differ. The app package source hashes begin with `1487c05826ec` (Quota), `cd61cace77cb` (Morning Brief), `7fb7fe6de71f` (Document Intelligence) and `a88131562e98` (Personal Dashboard). A digest alone does not establish a trusted origin.

## Reproduce the checks

Use a regular Windows x64 checkout outside hidden, system, Lab profile or credential folders. The document tests deliberately refuse those paths. Use a disposable Windows account for the strongest local separation. Keep Work policy intact. Installed clients may be discovered on startup. See [Contributing](../CONTRIBUTING.md) and [Setup](packaging.md). The first block corresponds to the Windows CI job. The fresh npm 11 run reported zero known vulnerabilities and warned about install-script approvals for esbuild and koffi. Vite emitted module-level directive warnings from the browser icon library. The bundle was exercised in Electron. No machine-wide approval settings changed. Production and full dependency audit runs also reported zero known vulnerabilities. These checks cover known advisories only.

```powershell
npm ci
npm run check
npm run lint
npm test
npm run build
npm run docs:check
npm run apps
```

The following tests use isolated Lab roots, local simulation or controlled responses. Run the desktop tests sequentially in an interactive session. Set `LAB_CIRRO` to your installed Cirro launcher if you also want native screenshots in the ignored `.local` directory. The migration test needs the original 1.2.2 commit in Git history. Do not run that test from an archive with no history.

```powershell
node --import tsx tests/performance.mjs
node --import tsx tests/handbook.mjs
npm run test:platform
node --import tsx tests/quota.mjs
node --import tsx tests/document-app.mjs
node --import tsx tests/brief.mjs
npm run test:flagships
npm run test:visual -- 200 125 150 100
npm run test:guide
npm run test:experience
npm run test:placement
npm run test:offline
npm run test:migration
node --import tsx tests/lifecycle.mjs
node tests/gallery.mjs
node tests/runtime.mjs
```

The separate `npm run test:copilot` and `npm run test:codex-connection` checks require the installed clients. The former directs inference to a local controlled endpoint. The latter uses actual discovery and an explicitly approved local word count. Real provider checks are opt-in. Review the [live client probe](../tests/agents-live.ts), [usage probe](../tests/usage-live.ts), [public service check](../tests/service-live.ts), [runtime test](../tests/runtime.mjs) and [first app test](../tests/first-app.mjs) before authorizing any account access or usage. Avoid real emails, calendar writes and credentials in fixtures.

On a prepared local distribution with matching `out/build.json` and `release` files, run the following. The upgrade test also requires the original `release\Artifacts-Lab-1.2.2-Setup.exe`. Signature verification requires the original manifest and signature under `release\1.2.2` as well as a signed 2.0 checksum. No signing key is needed to verify. No public release is created.

```powershell
pwsh -NoLogo -NoProfile -File tests/portable.ps1
pwsh -NoLogo -NoProfile -File tests/package-switch.ps1
pwsh -NoLogo -NoProfile -File tests/setup-flow.ps1
pwsh -NoLogo -NoProfile -File tests/installer-clean.ps1
pwsh -NoLogo -NoProfile -File tests/packaged-apps.ps1
npm run test:release
```

Local results live in the ignored `evidence` directory, including `windows-build.json`, `package-switch-2.json`, `setup-flow-2.json`, `installer-clean-2.json`, `shipped-2.json`, `perf-2.json` and `release-2.json`. Keep raw logs and screenshots private. Tests never need a public release or a real profile migration.

## Distribution and remaining checks

The Windows installer and signed checksum are distributed through GitHub. The [npm launcher](packaging.md#launch-from-npm) is public from 2.2.0. The offline test archive stays private. For a library created in 1.x, use [manual migration and recovery](migration.md).

Verify signed public downloads at publication. Outstanding checks include OS registration and login in a clean Windows account, approved live routes on representative accounts and organization-specific restrictions. Consider Authenticode signing.

Optional follow-ups include smoother resizing of the still behind approvals, more multilingual retrieval models, additional provider-specific account onboarding and broader physical-monitor coverage. None justifies silently changing an account, relaxing policy or publishing a major upgrade.
