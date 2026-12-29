# Artifacts Lab 2.0 implementation ledger

Development and validation of [2.0.0](https://github.com/ThomasRohde/artifacts-lab/releases/tag/v2.0.0) from the public `v1.2.2` baseline, commit `c3e8896`. The milestones below describe the work before publication.

## Decisions

* One semantic contract registry, one v2 application surface. The host chooses only reviewed adapters. Discovery and manifest declarations confer no authority.
* Keep the sandbox, isolated profile roots, encrypted keys, source history, compact frame and Windows launcher. Restrict every sensitive operation in the host, including composition, scheduled runs and AI data transfers.
* Preserve v1 source verbatim and back it up with data before conversion. Require explicit review of unresolved calls. No compatibility runtime.
* Exercise the vertical path through Quota first. Use isolated roots for verification. Distinguish tested live routes, local fixtures and unavailable dependencies throughout.

## Delivery and acceptance

| Work | Evidence required | Progress |
|---|---|---|
| Baseline | Verify local and public commit, tag and release files | Confirmed clean checkout. GitHub main and v1.2.2 resolve to the same commit. All three asset digests match. |
| Contracts and host | Typed SDK, runtime validation, grants, safe discovery, Quota reading | Targeted tests and live readings passed |
| Native and data | Windows, scoped handles, documents, indexed transactions, recovery | Targeted tests and regression passed |
| Studio and Explorer | Semantic checks, repair, components, live reference, preview scenarios, new application | Live A, Explorer, components and scenarios passed |
| AI and connections | Routing, quota, costs, cancel, managed tasks and useful service adapters | B passed. C includes live reply checks and controlled quota and key tests |
| Composition | Published contracts, bounded invocation, datasets, events and durable workflows | Journeys D and E passed with controlled effects |
| Applications | Four independent source packages, cross-app dashboard and real desktop review | Installed tests and visual review passed |
| Preservation and delivery | Migration, offline narrated guide, references, isolated installer, upgrade and npm launch | G and H passed. The local release is signed and verified. |
| Final review | User, developer and administrator passes, acceptance journeys A–I and regression evidence | [Completed with external limits](verification.md) |

## Release boundary

The installer uses GitHub Latest. The independent [npm channel](enterprise.md) resolves both packages from the configured registry. The launch targets fresh installations and does not depend on a 1.x rollout. Keep the distinct x64 filename and manual backup and conversion path. See [the verified path](packaging.md#update-trust-and-the-major-boundary).

## 01 · Contracts and first vertical slice

The registry now supplies 24 validated operations, generated declarations, portable v2 intent, review text and simulated outputs. A single broker gates the isolated bridge, scope, profile, grants, cancellation and adapter dispatch. Preview data starts blank. The 1.x job executor is disabled. Local activity counts successful Lab turns separately.

* `npm run check` and `npm run build` passed. Five `tests/contracts.test.ts` groups passed, including denial, cross-account change, revoke during read, native device measurement and Work policy.
* `node --import tsx tests/usage-live.ts` read signed-in CLIs without inference. Codex reported one window and 28 activity days, Copilot three windows despite exhausted allowance, Antigravity four windows without stable identity, Claude a plan only. No account data is in the fixtures.
* `node --import tsx scripts/apps.ts` and `node tests/quota.mjs` imported, exercised and installed Quota in isolation. Visually inspected the simulated 1012 × 834 desktop preview. Composition, scheduling, account recovery and full regression conversion still pending.
* At this intermediate commit 1.x examples, tests, connection labels and Studio instructions still describe removed methods. Continue on this branch before packaging.

## 02 · Local records and retrieval

Typed collection builders lower to generated private record contracts. SQLite stores versioned JSON, secondary field indexes, FTS5 text and embedding-space-specific vectors. Private checkpoints include rows and indexes are rebuilt on recovery. Caches expire and stay out of backups. New limits are 50,000 rows, 96 MB and 32 collections per app and scope.

`npm run check` and three collection test groups passed. The tests exercise the expense example, rollback on schema failure, revisions, field validation, multi-app separation, FTS5, cosine ordering and invalidation, recovery and migration. Live external embedding generation is a separate integration gate.

## 03 · Windows and offline documents

The host now owns window state, safe system actions, notifications, text and PNG clipboard, scoped file handles, monitoring and document import and creation. No guest receives an OS path. PDF.js, fflate, xmldom and Papa Parse load only in a dedicated local reader with no privileges. npm production audit reported zero known issues.

`npm run check`, `npm run lint` and three document test groups passed. `node --import tsx tests/document-desktop.mjs` round-tripped TXT, Markdown, CSV, JSON, XLSX, DOCX and PDF on Windows, rendered a PDF page, resized the window and saved, read and revoked a temporary file. Corrected Windows append-mode truncation by committing a finished sibling file. Tests cover links, replacement, cancellation, preview isolation and folder change delivery. Complex Office layout, formulas and scanned page OCR are outside the local text reader.

## 04 · Composition and datasets

Installed apps can publish selected rows and computations with versioned contracts. A host projection with validated parameters and an optional aggregate operates on a published snapshot. It works while the provider is closed. Invoking a publication cannot run arbitrary code, trigger other capabilities or inherit grants. Installation and Connections explain publication and control access.

`npm run check` and `npm run lint` passed. All 13 contract, collection, document and composition groups passed. The two composition groups cover field selection, queries, revocation, cycle checks, compatible upgrades, missing providers, explicit write review and conflicting revisions. Full desktop composition through the four apps remains open.

## 05 · Automations and execution controls

The tray now dispatches bounded recipes interpreted by the host. Triggers cover local schedules, app open, Lab startup, optional Windows sign-in, wake, unlock, app events, manual runs and polling for changes or threshold crossings. Polling compares the selected result of the first approved read at a chosen interval. A missed schedule runs at most once or can skip. Fully quitting stops this profile.

The background grant identifies the workflow version. Step inputs reference prior results as data only. Conditions, complementary branches, per-step timeouts, an explicit paid-call cap and safe read retries are supported. Dispatch receipts last 90 days. The host writes an effects marker before dispatch and does not retry such runs. Interrupted executions pause for review. A user can always deliberately start a new run.

`npm run check`, `npm run lint`, three automation test groups and five broker groups passed. `node tests/automation.mjs` created a three-step routine in the desktop editor, ran it with Quota closed, inspected the approval and run, paused, resumed, revoked access, then verified an app event and duplicate suppression. Windows notification display was intercepted. Inspected builder, approval and history at 1280 × 890. Removed a duplicate modal for background requests. Sign-in registration stays off in tests. Real Windows sign-in and employer policies are unverified.

## 06 · Studio validation and first application

Studio ranks catalogue entries using the request and existing project. It includes availability without account details, capability signatures, examples, permission semantics and component usage. One extra catalogue lookup is supported for non-key builds. A memory-limited worker uses an embedded, file-system-free TypeScript compiler host. React, SDK calls, literal arguments, declared intents and interaction selectors are checked before accepting a draft. Non-literal or deliberately type-erased calls still face host validation. Error handling suggestions are advisory. A failed repair preserves the old draft.

* `npm run check`, `npm run lint`, `node --import tsx --test tests/semantic.test.ts tests/repair.test.ts` and `node tests/quota.mjs` passed after corrections. The new checker found a missing account selection declaration in Quota.
* Journey A passed live with two short Codex ChatGPT turns using low effort, no external tools, no API key. `node tests/first-app.mjs --authorized-codex` is opt-in. Studio generated an unseen counter from a natural language brief and added reset on request. Both builds passed without repair. Exercised preview and installed buttons, quit Lab and reopened to verify saved value, preference and native placement. Inspected Studio and standalone screens. Other providers need their own verification.
* Remaining gates include managed AI tasks, services, Explorer and components, flagship completion, conversion, documentation, package tests and full regression review.

## 07 · Runtime intelligence and account controls

Runtime AI now supports text and images on eligible Codex sessions, an explicitly chosen Copilot plus OpenAI key text route, grounded summarization, extraction, classification and host-validated structured output. The host can collect up to six fixed unmetered readings for a task. Two-pass work keeps the draft ephemeral, rechecks route and permission, records progress and never executes model-proposed actions. Sessions are isolated and do not claim remote resumability. Review failures explicitly. An unknown price fails a requested hard cost ceiling.

The API connection for images, transcription and embeddings is separately saved through Windows secure storage. Embeddings identify the vector space. Local WAV uses plain text with the Windows voice. Work blocks Personal external processing. Added individual disconnection and stronger ChatGPT workspace binding.

`npm run check`, `npm run lint` and all 12 groups across contracts, intelligence and automations passed. A real Windows voice returned WAV. Fixtures verified selection, account changes, quota, cancellation, structured and two-pass output, hostile evidence, scopes, attachments, fixed media endpoints and no key fallback. Paid media and contract-specific corporate entitlements remain unverified. Service account UI, live runtime checks and desktop account recovery tests follow.

## 08 · Connected services and recovery

119 registered operations. Calendar, mail, contacts, tasks, team chat, repository issues, reviewed service and device mappings and opaque credential references use stable semantic contracts. Service Access is off in Work. Host-only account selection supports local Google and GitHub sign-ins, purpose-bound tokens and offline calendar, vCard and Lab JSON snapshots. Foreground review binds a specific resource and exact write. Custom connectors require a closed input contract, typed output, stable fingerprint and per-call approval. No generic transport reaches apps. Workflows can pass a local date and tomorrow to a calendar read.

* `npm run check`, `npm run lint` and all 13 groups across services, automations and contracts passed. `node --import tsx tests/service-desktop.mjs` passed Journey B in an installed test app. Imported recurring events, approved access, closed and reopened, revoked, denied and reconnected. A second source needed new review. Visually inspected Connections.
* `node --import tsx tests/service-live.ts --public-read` confirmed one Google CLI sign-in with calendar and mail services and read issue metadata from this public repository through GitHub CLI. No messages or calendars were read or changed. Google, Microsoft Graph, Teams, issue creation and custom hardware remain fixture-tested. Google and Microsoft OAuth tokens are user-supplied and expire. No third-party app credentials are extracted. Outlook support uses Graph or an exported snapshot.
* Account changes return CHANGED until the user reconnects. A guard for single accounts caught a stale expectation in the tests. Updated the test to require explicit reconnection before review. No external writes tested.

## 09 · Discovery, simulation and interface components

Explorer uses the same 119 contract definitions, connection state and permissions as Studio and the broker. Live playground trials are limited to allowlisted free reads, require foreground approval and never create remembered grants. A multi-selection starts an unsent Studio draft. Previews have 15 named conditions and explicit one-operation review. The React kit ships with 47 tested examples. A build step produces trusted examples and formatted TypeScript for copying. Rich Markdown and syntax highlighting load locally on demand.

* TypeScript, lint, build and all 16 component, contract, Explorer, semantic and service tests passed. Every simulated result is checked against its schema. Corrected stale device availability, preview confirmations, an overlapping footer and local gallery audio playback.
* `node --import tsx tests/explorer.mjs` exercised the real Electron UI including a one-time system reading, a simulated expired session, 47 interactive examples, tab keyboard navigation, audio decoding, sort and edit fields, unsent Studio context, a new preview scenario and installed isolation. Inspected light 1290 × 878 and dark 920 × 650 plus the SDK viewer in an app window.
* Next deliver the four installable applications, then v1 conversion and the productization gates.

## 10 · Quota

Quota offers a reviewed background interval, local observation history and threshold crossings. Unpinned identities are manual only. A selected overview excludes account IDs and prompts. Publishing a UTC day lookup is a separate choice. Each consumer needs authorization. Disconnect removes Quota’s refresh schedule for that source, its saved observations and its grants. Previously published summaries have their own withdrawal controls in Connections.

* Rebuilt SDK and package, type-checked and ran `node tests/quota.mjs`. The isolated preview and installed copy passed.
* `node tests/quota-live.mjs --read-allowance` passed in a disposable profile with real authorized Codex readings, no inference. Verified current usage, history, reviewed action and dataset, tray refresh while closed, persisted local trend after relaunch and disconnect cleanup. No actual usage figures or identities were captured.

## 11 · Morning Brief

A daily reading view combines individually selected events, tasks, email previews and short excerpts. It flags calendar conflicts and supports local drafts. Remote mailbox draft creation is an explicit action. Optional summaries show the active route and billing. An app can now select named fields when passing a list between workflow steps. The published agenda leaves out record IDs, meeting locations and descriptions, task notes, mail and excerpts. An optional published AI digest can contain sensitive material and needs its own review.

* Four automation groups, type check, lint, packaging and `node tests/brief.mjs` passed. Read a synthetic organizer and Markdown file through the installed app, saved a draft on disk, published a dataset and action, ran the weekday schedule manually with the window closed, approved each background step and reopened to verify the edition, field selection and draft. Verified a conflict drill-down and visually inspected the reading and delivery views.
* OS notifications intercepted. Live mailbox actions, external AI on meeting content and real calendars deliberately untested.

## 12 · Offline semantic search

The default embedding route is local in Personal. The compact 7,956,031-byte English model uses 256-dimensional static embeddings with a distinct versioned space. The build and loader both check the data digest. Provenance, license and regeneration are in `models/NOTICE.md`. A separately metered route requires an explicit ID. Disabling external processing does not block the local operation.

* Upstream data pinned to [MinishLab’s model revision](https://huggingface.co/minishlab/potion-base-8M/tree/bf8b056651a2c21b8d2565580b8569da283cab23). Checked the source against its published SHA-256 before quantizing. No executable model downloaded.
* Type check, lint, embeddings and intelligence tests passed. All three synonym queries ranked the expected passage first. Verified cancellation, corrupt data rejection, a synthetic configured key with local-only processing and an incompatible explicit destination. This is static English retrieval. It cannot infer an answer or guarantee relevance.

## 13 · Document Intelligence

Installed app with folder change review, local type and fact extraction, source citations, PDF pages, Word comparison, keyword and offline vector search. Optional AI analysis and answering disclose the route and document scope before sending. Publishing metadata and full-text search require separate approval. Search hides very weak matches and shows the threshold. Simulation now exposes a clearly labelled local example index and one vector per text. Corrected a false credential match on a locally rendered page without removing JWT and key checks.

* Type check, lint, build and nine access and document groups passed. `node tests/document-app.mjs` used six synthetic documents, compared matching PDF and Word content with a changed amount and payment date, ranked the invoice first for an indirect question, published a search and dataset, detected a seventh file and verified persistence after restart. Inspected overview, comparison and meaning search at 980 × 702. External document analysis remains fixture-only.

## 14 · Personal Dashboard and cross-app composition

Four independent, editable v2 packages in `release/Applications`. The dashboard has no mail, document, task, calendar or quota integration. Readers choose each publication. The app persists a provider reference and layout, never a copy of the readings. Widgets support drag, keyboard reorder, visibility and width. A new dataset or action works without a dashboard upgrade. View links accept only publication names for that provider and do not dispatch launch routines. Unattended refresh uses `ifGranted`, which cannot open an approval or make a metered request.

* TypeScript, lint, all seven composition and broker groups and `node --import tsx tests/dashboard.mjs` passed. Journey D twice in disposable profiles. Installed all four apps, consented to published views, inspected alerts, changed a synthetic usage figure, observed refresh, saved and restored a different layout, searched invoice text while the provider was closed, deep-linked to the search field, upgraded Quota, revoked and reconnected, archived the provider. A new ferry app appeared immediately. Its one-time grant expired on close with no prompt.
* Inspected setup, source and arrangement dialogs, full board, removal and query results. Adjusted narrow query rendering, table overflow and initial text contrast. Device readings were live. All account and document examples in these screenshots are synthetic. Next focus on migration and recovery.

## 15 · Review and recovery

Set the local package version to 2.0.0 without a tag. Older apps stay inert. Each has a protected checkpoint with the draft, installed source and private data. Studio can convert recognized calls in an isolated TypeScript worker. Unresolved expressions retain diagnostics. Assistance starts as an unsent draft. Installation requires a successful preview, reviewed source hash and compatible data version. Restoring the original saves the converted app first. Old permissions and schedules do not transfer. Before upgrading a production or packaged profile the host requires explicit consent, backs up the full SQLite library and verifies integrity and the saved digest before updating the profile guard. OS-protected keys remain in their original profile.

* TypeScript, lint and 16 profile, migration and Studio tests passed. Rebuilt 1.2.2 from the public revision with `node tests/legacy-host.mjs`. Journey G, `node --import tsx tests/migration.mjs`, passed in disposable Electron profiles including the rebuilt 2.0.0 host. A Daybreak brew, private preferences and synthetic Quota history survived. Exercised failure, deliberate manual conversion, review, rollback and export. Inspected both review states. No installed copy used.
* Seven existing core tests still assume the retired v1 broker protocol. Next, preserve their intent through the v2 boundary, update desktop regression journeys and test the packaged profile prompt.

## 16 · Desktop regression and provider checks

Retained five real v1 source packages in examples and added five installable equivalents under `examples/v2`. Ported end-to-end harnesses and the seven old protocol tests to the public v2 surface. Missing runtime routes explain what changed. A metered approval requires a second, explicit choice before remembering it.

* TypeScript, lint and all 86 tests passed. Offline, experience, placement, scales, profiles, lifecycle and gallery desktop journeys passed. At 100, 125, 150 and 200 percent the preview and title bar aligned within one logical pixel. Verified edits, simulated metered key removal, permissions, no endpoint traffic during denied access, links, rollback, profile-specific credentials, held queue and 16 denied requests. A real Windows tray schedule ran after all windows closed and paused on revocation.
* Journey C. Read-only discovery via `node --import tsx tests/agents-live.ts` found Codex 0.180.0 (9 models), Claude Code 2.1.358 (3 aliases), Antigravity 1.6.4 (8 session choices, undisclosed identity), Copilot 1.0.130-12 (5 models, exhausted quota). Short replies from Claude Haiku and Gemini Neon low returned streamed text and usage. Runtime Codex subscription returned READY after a denial then one-time approval. The test originally asserted the wrong success label. Verified one completed call and zero saved grants in the disposable database, then corrected the assertion without another inference. The actual Copilot CLI and SDK 2.0.16 ran against a controlled Responses endpoint with synthetic credentials including streaming, quota denial and cancellation. No corporate authorization, live metered key or real Copilot inference claimed.
* Journey F. Synthetic restrictive Work policy, isolated profiles, background operations, queues and denial after an account change passed. Next focus on the offline Guide, platform review and release qualification.

## 17 · Lab Guide 2.0

Added six illustrated lessons to the three original journal demos. They cover Explorer and Quota, Morning Brief and Automations, local invoice search, sharing an agenda with Personal Dashboard, AI billing and SDK conversion. The handbook now searches through narration and steps, too. Existing profile progress and bookmarks retain their indices. All practices are simulations without a host bridge.

* Created new Codex Sound narration with the original Guide voice. Captions and pointer beats follow the audio clock. Auditioned the six originals and the encoded Opus files through their ends, removed a short leading sound and matched levels. All six final tracks measure between −19.8 and −18.7 LUFS, with peaks below −2.7 dBFS. Only the offline copies and transcripts ship.
* `npm run build` and `node --import tsx tests/guide.mjs` passed. Real Electron playback reported audible for all nine, including 1.25×. Checked 36 caption and focus positions, transcript seeking, all nine practices, search, F1, one window per profile, isolation from Lab IPC, no external requests, restart, mute, bookmarks and Work separation. Inspected the rendered lessons. Next, security review and the final visual matrix.

## 18 · Trust boundaries and recovery

The host now retains the exact approved connections through managed reads, AI passes and workflow steps. It checks them before dispatch, on acceptance of a pending dialog and on revocation. Removing a source or restoring an older dataset invalidates shared permissions and pauses dependent work. Account loss leaves a disconnected preference so a different account requires an explicit selection. Removed keys stop active Studio work and hold unsent prompts. Window failure cancels the capability session. Tightened validation and redaction, removed prompt excerpts from Activity and distinguished model origin from the agent and billing identity.

* `npm run check`, `npm run lint` and `npm test` passed, 92 tests. Focused integration tests include account changes during approval and discovery, service rejection, loss of a source used once before a downstream action, an interrupted managed read, revocation between AI passes, withdrawn exports on recovery, protected queues and diagnostic redaction. No live charges, credentials or external writes in these tests.
* As elsewhere, cancellation cannot reverse a request already delivered to a service. Remembered permissions do not prove that user-written code treats data safely after an authorized read. Keep these limits visible in the documentation. Next, inspect dense and wide desktop surfaces at four scale factors.

## 19 · Windows visual review

Installed the four apps in a disposable profile for Journey I. The new `tests/visual.mjs` collects browser and native views, checks the title bar exclusion area, horizontal overflow, preview alignment, access to the decision buttons and scrolling. In the native frame the review details now scroll without hiding the decision controls. The gallery shows plain code during syntax loading. Long names wrap on Library tiles.

* 112 checks at 100%, 125%, 150% and 200% in Electron, including 930 × 660 and 1560 × 940 Lab windows, 360 × 320 and 1240 × 805 installed apps, light and dark themes. Visually inspected actual frames, split views, approvals, Explorer, gallery, Guide, workflow editor and all four apps. Inspected selected native windows using Cirro. Account aliases and local captures stay out of version control.
* Retested 28 shell views at 100% and 200% after improving the Library labels. `npm run test:experience` passed scope, keyboard, YOLO confirmation, review, Markdown and restart checks. `npm run check` and `npm run lint` passed. Next, Windows distribution and release gates.

## 20 · Distribution boundary

The shipped 1.2.2 selector follows GitHub Latest and compares the full numeric version. It would offer a 2.0 installer using the old name. The new selector reads the [public release list](https://docs.github.com/en/rest/releases/releases#list-releases), accepts stable tags on its own major only, and uses an x64-specific installer name that the old client cannot select. It checks all three asset identities before download and the signed single-file manifest before running setup. It also waits for active workflow steps. Publishing 2.0 as Latest does not require an in-app migration offer in 1.2.2.

* Four update suites passed with release lists, other majors, pre-releases, invalid signatures, malformed assets, changed files, bad redirects and an off-Latest release. TypeScript and lint passed. Next, complete setup UX, signed local payload and switch-path tests.

## 21 · First paint and interrupted runs

On a repeat shortcut launch in an isolated 2.0 candidate, the native title bar appeared while Daybreak was blank. Resizing restored the saved record. Installed windows now ignore unusable client sizes and measure their actual client area on show, restore and focus. Repainting never reveals content hidden for an approval.

* `npm run test:placement` recreated stale child bounds, checked the saved record on show, and passed normal, maximized, minimized and opted-out layouts. `npm run test:experience` kept the guest hidden through hide and show during review. Repeat packaged shortcut launches remain a final gate.
* `node --import tsx tests/recovery.mjs` interrupted two real workflows by exiting the test host with pending approvals. Both paused after reopening. Lab blocked retry after a dispatched effect and ignored the repeated event. A pre-dispatch retry completed once. Windows notification calls were intercepted. Journey E includes this restart check.

## 22 · Developer reference

`npm run docs` generates the typed interface, machine-readable catalogue, capability reference and UI examples from the contracts. CI checks for drift and builds the four installable app packages. Operation descriptions now distinguish local work from linked accounts and clarify provider limitations.

* `npm run docs:check`, `npm run check` and `npm run lint` passed. The reference, contract and component tests checked all 119 examples through the actual semantic worker and 47 gallery components without executing example requests. Next, complete the distribution rerun, user and operator manuals and final review.

## 23 · Native launch and approval review

The packaged desktop check reproduced an empty client area again even with the bounds repair. A two-pixel resize exposed the existing saved record, confirming a presentation problem. The Windows host now first places and shows the frame, then attaches and lays out its hidden child, revealing it only if there is no pending review. No window resize or reload is required.

* A disposable portable build completed twelve launches through the Library and four cold launches. Native accessibility found the same saved brew on each attempt. Placement and permission suites passed again. The packaged shortcut run will also require this result.
* Automatic grants cannot meet a confirmation requirement. Leaving fullscreen or unpinning the window uses a distinct binding from enabling the mode. All six contract suites, type checking and lint passed.

## 24 · Usage fidelity

A review of each runtime route found that completed Copilot API turns lost their SDK usage event. BYOK activity and direct media requests now get separate local meters bound to the specific key. Read approvals retire when that credential is removed, including during discovery. CLI context size is excluded from billable activity. Quota labels the [Claude client cost estimate](https://code.claude.com/docs/en/agent-sdk/cost-tracking) independently of provider-reported cost. Missing token or estimate coverage suppresses the day's total.

* All 17 focused contract, SDK reference, usage and intelligence tests passed, including signed-out BYOK activity, account replacement, incomplete reporting, earlier-schema preservation, client estimates, and controlled image, audio and embedding responses. No paid route was used. Rebuilt all four packages. Type checking and lint passed.
* Both production and whole-lockfile `npm audit` reported zero known advisories. This is a point-in-time check.

## 25 · Reproducible app exercises

The four production sources compile to unchanged package hashes. `npm run apps` now also creates fictional practice files for the local day. The importable Ferry board in examples is the additional provider in the desktop suite. Its waiting time is editable. [Try the exercise](applications.md) to connect new data from a previously unknown contributor.

* The suite passed all 99 tests at this milestone, including import, compile and source round trips for Ferry board. `npm run test:flagships` passed again through the new provider’s installation, once-only read and removal. The fresh scale run passed all 112 views and the offline Guide played all nine tracks again.

## 26 · A tested handbook

[SDK guide](sdk.md), [data and composition](data.md) and [automation](automation.md) connect the generated reference to installable code. The handbook tests extract the printed files and code fragments directly. The checker caught the need to declare `connections.connect` in the optional connection example. The example and first app now pass Studio's real compiler. The ledger, publication and workflow examples pass semantic checks.

* `node --import tsx tests/handbook.mjs` installed the printed first app in a disposable Windows library. Its input and click smoke checks passed. Saving a different note and reopening restored exactly the entered text. No account or inference was needed.
* All desktop regression commands in the verification plan passed again, including isolated Work, offline, scale and placement, 1.2.2 migration and the local Copilot endpoint. The Codex connector test made two explicitly approved local word counts and no model request.

## 27 · Desktop performance

A 5,000-record test found a 1,259 ms median text search when all records contained the word. The query plan scanned the same FTS posting list once per row. A [fixed join order](https://www.sqlite.org/optoverview.html#manual_control_of_query_plans_using_cross_join) now starts with the matching row IDs. Record-local hit counts replace corpus-wide scores. Other apps, other collections and previews cannot influence a score.

* The same query took a median 6.17 ms over eleven runs on this PC. `node --import tsx tests/performance.mjs` also checks 250-row batches, indexed pages, sums, cold and warm compilation of Quota and the local embedding model. These are measurements, not guaranteed timings.
* Four collection tests passed, including rank independence, accent folding, deletes, updates, rollback, restored records and semantic retrieval. Type and lint checks passed.

## 28 · Connection review and platform handbook

The calendar journey now starts inside a newly installed app with no connection. It cancels, imports a fictional .ics file through the trusted chooser and selects a second source through the same flow. The SDK guide allows connection setup for a missing account.

* Journey B passed four consecutive runs, then again with the complete platform suite. It checks recurrence, remembering and withdrawing permission, denial, reconnecting and a fresh approval for the second account. No live calendar was read or written. Navigation, document round trips, task interruption and all four flagship applications passed again after the search change.
* The [architecture](architecture.md), [service matrix](services.md), [AI routes](providers.md), [profiles](profiles.md), [security model](../SECURITY.md) and [migration](migration.md) describe actual boundaries and known limitations. Existing sign-ins and new paid connections stay separate.

## 29 · Candidate and updater

Built `2.0.0-5dc34813634e` with `npm run package:github`. The setting is baked into the local build. No upload took place. Setup verifies 77 versioned files, offers repair and keeps unknown files intact. Silent setup will not cross the major boundary. The offline npm tarball has the same installer and a dependency-free launcher. It is private.

* Clean install, duplicate install, provisioned runtime registration, busy process, cancellation, repair, downgrade refusal, Start launch and removal passed in isolated Windows roots. Full registry and Windows login registration stay disabled in test mode. First access to Library took 1.31–1.56 seconds for the initial build on this PC, including UI Automation polling.
* The official 1.2.2 fixture preserved its database on Later, created a verified backup on acceptance and reopened an independent restoration under 1.2.2. The project, source hash, record, permission and preference survived. No installed user copy participated.
* Clean offline npx, fresh caches, a separate Work host, launch via Setup, three independent cold-start shortcuts and return to npx preserved the same record in Personal. The launcher refused a higher profile version and an extra payload file.
* Signed the checksum locally. `npm run test:release` verified the pinned publisher, identical installer bytes inside the local tarball, prior 1.2.2 selection, controlled redirect and streaming download, rejected tampering and cleaned failed downloads. The old selector accepts a higher major under the old filename. Retain the distinct x64 name. [Packaging and channel rules](packaging.md).

## 30 · Packaged desktop verification

The Windows test lets the delivered executable create the profile and version marker before seeding the closed, disposable test database. Starting with an unmarked database correctly triggered migration review, so that setup was discarded. No permission grants were seeded.

* `pwsh -NoLogo -NoProfile -File tests/packaged-apps.ps1` opened every exported app and the Guide using the exact candidate executable. Windows UI Automation found Today, Search library, Customize, Compare and Lessons inside the corresponding native windows. The separate Studio journeys test the interactive import and permission flow.
* `npm run test:release` verified that the application archive matches the build digest, contains the actual nine narration recordings and the matching SDK registry and offline model, and includes the checker and PDF reader without test-only files. Read-only inspection found the public default branch still at `c3e8896`, Latest at `v1.2.2` and no public offer for the candidate.

## 31 · Final review

[Verification and limits](verification.md) records the user, developer and administrator reviews, journeys A–I, hashes, performance sample and reproducible commands. [Release notes](release-2.0.0.md) and [changelog](../CHANGELOG.md) describe the compatibility break before the feature list. [Migration](migration.md) covers app-level recovery and restoring a whole library.

* The regular checkout and a fresh archive with isolated npm settings and dependency cache passed the Windows workflow commands. All 102 tests passed. Handbook examples, 119 operations, 47 interactive components and four compiled package digests matched. A clean checkout under a hidden path was correctly denied a file handle. Repeating from a normal path passed without a policy change.
* The release contains the Windows installer, checksum and publisher signature. The offline npm tarball stays private. External account, enterprise and machine-registration checks are explicitly separated from the verified local behaviour.

## 32 · Windows speech startup

The first Windows CI runs timed out in the offline synthesis test. With an installed voice and both audio services running, loading the speech assembly through PowerShell still took longer than the 20-second test limit on hosted Windows Server images. Loading the framework assembly by its full name and constructing the synthesizer directly produced a WAV in 4.17 seconds on Windows Server 2022 and 3.74 seconds on Windows Server 2025 on a cold start. Repeat requests took under 0.3 seconds on those runners. The service preparation step was removed. The test and production time limits are unchanged.

The release build is `2.0.0-5ad83932dbd8`. A separate installed SDK app generated a local WAV through the broker, verified its origin, header and minimum length, and discarded it without playback. The main process bundle was the only file inside the app archive that changed from the initial candidate. The four application hashes are unchanged.
