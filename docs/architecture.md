# How Lab runs an app

> This guide describes Desktop unless stated otherwise. See [the browser guide](browser.md) and [optional integrations](browser-integrations.md).

An app describes a capability such as reading calendar events. The host chooses how to implement it in the current profile. A contract describes the operation. A connection identifies a particular source or destination. A grant authorizes a particular use. These are three separate decisions.

## Providing a capability

An optional [PC Access adapter](../src/core/pc.ts) validates named operations and binds an approval to an exact build, executable, arguments, helpers and context. [LabPc.exe](../packaging/WindowsPc.cs) starts a supervised job with private streams. The guest renderer never gets Node access. A user who approves native code trusts it with their Windows account. [Decision 004](decisions/0004-pc-access.md) describes the boundary and [the SDK guide](pc-access.md) covers authoring.

[The Gateway](gateway.md) routes a request in the opposite direction. A reviewed app declares typed storage operations in the [manifest](programmable-apps.md). Installation records a stable app ID and the normalized declaration. The active profile owns one registry, event store, authenticated pipe and optional loopback listener. CLI, MCP, HTTP, hooks and cross-app requests enter the [same router](../src/gateway/router.ts). Transport adapters cannot ask the host to run arbitrary code.

The broker verifies the credential, profile policy, installed declaration fingerprint, requested version, operation, grant, optional checkout and service state. A read can select only a declared source. Larger analytic reads run on demand in a bounded read-only worker. A storage write commits the receipt and derived notices together. A declared native action uses a second, client-specific Windows approval. Native effects are outside the storage transaction and cannot be rolled back by the Gateway. No app needs a hidden Electron window. A closed window, suspended service, revoked client, disabled interface and missing host have distinct recovery paths. [Decision 003](decisions/0003-programmable-apps.md) records the alternatives.

## Activity and attention

The [broker](../src/core/broker.ts) supplies trusted operation metadata to the [classifier](../src/core/classify.ts). The profile’s [activity store](../src/core/activity.ts) indexes the sanitized event and updates current issues in the same SQLite transaction. A history query reads a bounded page in the host. Pending approvals join current issues from the broker at read time. No approval is reconstructed from history. [Notice delivery](../src/core/notices.ts) consumes the same list and can withdraw a notice without changing the underlying event. [Activity and diagnostics](activity.md) describes the user actions, correlation, retention and limits.

## Process and trust boundaries

```mermaid
flowchart TB
  launch["Windows shortcut, Setup or npx"] --> host["Main process for one profile"]
  shell["Trusted Library, Studio, Settings and Explorer"] <-->|"typed shell commands"| host
  host --> windows["Window owner and trusted approvals"]
  windows --> view["Untrusted app or preview in an isolated view"]
  view -->|"SDK v2 request through narrow preload"| broker["Broker in main process"]
  host --> broker
  broker -->|"operation, binding, policy and grant"| adapters["Host adapters"]
  adapters --> db["Profile database and scoped storage"]
  adapters --> native["Windows, files and document reader"]
  adapters --> provider["Approved service, AI or local CLI"]
  host --> studio["Agent gateway and compilation worker"]
  studio -->|"validated bundle and checks"| view
  flows["Durable workflow and task runner"] --> broker
  broker --> flows
```

* [Main](../src/desktop/main.ts) selects a profile, validates its storage and coordinates its instance. [Lab](../src/desktop/lab.ts) owns the registry, agents, service connections, broker and windows. A shortcut retains its originating profile even when the other profile is open. See [policy and profile storage](profiles.md) and [Windows distribution](packaging.md).
* The trusted local shell has its own preload. An installed app has a host-owned native frame, its own focused view, a fresh in-memory session and an app origin. The [guest host](../src/desktop/guest.ts) denies browser permissions, pop-ups, arbitrary navigation and direct network access. The CSP also blocks subframes, workers and external media. The preload exposes the SDK transport and a small set of event channels. There is no guest API for Node, Electron, an agent shell, another window or a raw service transport.
* [Windows](../src/desktop/windows.ts) restores placement and validates it against the current displays before showing the app. The title colour comes from a validated override or a sample of the top surface. The host chooses contrasting controls. An approval hides the interactive guest behind a trusted review. A still of the app for this review stays inside the host.
* The document reader uses its own restricted context for PDF parsing, rendering and print. Content in documents, messages, external responses and generated apps is untrusted. A signed-in CLI and a third-party connector are separate local programs with their own permissions. See the [security boundaries](../SECURITY.md).

## Follow one call

1. The [catalogue](../src/contracts/catalog.ts) indexes the [definitions](../src/contracts/definition.ts) by semantic ID. It checks paths, argument names, examples and result fixtures. [Runtime construction](../src/sdk/api.ts) creates `lab.calendar.events` for `calendar.events.read`. [Reference generation](../scripts/reference.ts) supplies the TypeScript declarations, Studio's type environment, component examples and machine-readable contracts. A typed collection or dataset wrapper ultimately uses these same operations.
2. On discovery the host reports applicability, policy, declaration, connection, permission and limitations. A missing source can lead to the trusted Connect chooser. In a foreground installed window the user may select a discovered sign-in, choose a file or cancel. A remembered selection that goes away stays unavailable. No provider switch is inferred from absence. See [services](services.md).
3. The guest sends the ID, arguments, request number, timeout and optional quiet-read flag. The host looks up the sender by WebContents ID and checks its main frame, exact URL and lifetime. It derives application, scope, window, source hash, activation and cancellation from host state. The guest cannot supply those values.
4. The [broker](../src/core/broker.ts) checks that the current draft or installed build still matches the caller, enforces policy and the manifest, and validates bounded JSON against the input schema. Checks use synthetic values. Previews keep private data separate and simulate external operations by default. Studio can arm one eligible live request. Explorer uses its own allowlist and isolated caller. Neither can silently grant installed access.
5. The matching adapter supplies connections and a plan. The broker binds approval to the profile, app, contract and version, account, adapter-specific binding, resource, cost and workflow. Preview, foreground and background decisions have different lifetimes. An ordinary permission may be remembered. Metering, one-use actions and policy have additional rules. See [consent and revocation](profiles.md) and [AI and billing](providers.md).
6. The broker checks again after an approval and before returning a result. It tracks dependencies for downstream tasks and workflows, aborts affected calls on revocation, and validates output against the same contract. The SDK returns a typed result or a stable error code with recovery guidance. Sensitive audit entries identify the app, operation and outcome. They omit the response body and permission details. Cancellation cannot recall data already sent.

Request limits include 150 bridge entries per second per window, a 1,100,000-character IPC argument envelope, at most 24 in-flight operations per app, 120 seconds by default and a 300-second timeout ceiling. Returned JSON has a 4,500,000-character safety ceiling. [Individual contracts](reference.md) and data stores impose tighter limits. `ifGranted` is only for quiet, unmetered reads. A permission-free discovery result gives no other authority.

## From brief to installation

Studio stores the draft brief, attachments, selected route and queue in the originating profile. A [development agent](providers.md) receives selected source and context in a controlled workspace. The [prompt builder](../src/core/prompt.ts) chooses the relevant capability and component guidance. A session supplies source, never installation commands. The app package contains a manifest, TSX, CSS and an integrity digest. A source digest detects corruption but cannot identify its author.

[Validation](../src/core/build.ts) checks the source, manifest, forbidden imports and possible credentials. A [separate worker](../src/core/semantic.ts) checks TypeScript against the bundled declarations and the declared operations. It has a 384 MB old-generation ceiling and an 18-second check deadline. It is reused briefly between edits. A fixed compiler reads code from stdin with a 12-second timeout. Apps cannot provide dependencies, build scripts or compiler options. An isolated mount exercises declared smoke checks. A failed edit leaves the previous working build intact. Review a proposed repair before committing metered work.

The registry stores content-addressed snapshots and keeps the selected draft, preview data and installed build separate. Installation promotes a checked hash. Data backup, source history and returning to a previous version are different operations. Upgrading a 1.x profile requires a verified recovery copy. Old source is quarantined for review and cannot run as a v2 guest. See [migration and recovery](migration.md).

## Data and background work

[Registry](../src/core/registry.ts) uses one SQLite database per profile with a write-ahead log. Source blobs, project metadata, grants, sessions, workflow history and recovery points live here. Private records have app and preview or installed scope. [Collections](../src/core/collections.ts) add typed changes, indexes, [FTS5](https://www.sqlite.org/fts5.html), vectors and recovery. Windows-protected credentials have a separate purpose and profile. Ordinary app data and backups need their own filesystem protections.

[Publications](../src/core/publications.ts) project selected rows into named, versioned snapshots. A consumer reads a dataset or invokes a bounded query after authorization. No consumer gets another app's database handle or executable code. [Workflows](../src/core/automations.ts) run in the profile host even with the owner's window closed. Each step uses the broker. An effect receipt records dispatch before the call. An uncertain result requires human review. See [data and composition](data.md) and [automation recovery](automation.md).

## Extend a capability

Choose the smallest extension point. Publishing an app-owned dataset or query works without a host change. Mapping an approved service action uses Connections. For a service that supplies a known operation, implement the existing semantic contract. Reserve a new contract for a new operation. Only reviewed host code registers adapters. There is no downloadable plugin loader.

### Another source for an existing operation

Follow `calendar.events.read` through [service contracts](../src/contracts/services.ts), [the dispatcher](../src/core/services.ts), [provider translations](../src/core/productivity.ts) and [the chooser](../src/desktop/services.ts). The calendar app's SDK call should stay the same.

1. Establish a supported identity, entitlement and least-privilege scope. Add a profile-specific source with a stable opaque ID. Expose a useful provider and account label, exact supported operations, availability and recovery. Keep expired sources distinguishable. Use the host credential vault for a new purpose. Do not copy tokens from an unrelated agent.
2. Extend the offers and execution paths in that dispatcher. Derive a grant binding from the actual service, tenant or account, endpoint, credential revision, operation and destination. Treat a replacement, a price change or a wider scope as a new decision. Never pick another account on failure.
3. Translate bounded inputs into the fixed provider operation. Use [the host transport](../src/core/http.ts) with an approved HTTPS destination, a fixed verb, cancellation, bounded responses and no credential forwarding on redirects. Validate the response shape, convert time zones, enforce limits and return only contract fields. Map failures to recovery codes. Never log headers, bodies or tokens.
4. Exercise success, missing identity, expired access, denial, account replacement, cancellation, quota, changed scopes and malformed responses using controlled transport fixtures. Use [desktop connection tests](../tests/service-desktop.mjs) to check trusted selection and revocation. Test with authorized live accounts separately. Record the distinction in [service support](services.md).

### A genuinely new operation

1. Add a `define` entry to the appropriate module under [contracts](../src/contracts/). Supply a stable ID, consumer-facing name and description, input and output [schemas](../src/contracts/schema.ts), a valid example and, where useful, a realistic result fixture. Specify `access`, `effect`, `sensitivity`, `policy`, `scope`, `authentication`, `billing`, `implementations`, `offline`, limits, allowed modes and any SDK path override. Defaults suit private reads only. Bump the contract version for an incompatible authority change. Update the migration map for an incompatible app-facing change.
2. Include a new module in the catalogue. Review manifest rules, browser compatibility, simulation, Explorer and automation eligibility. A background operation must have safe closed-window semantics. Managed tasks have a separate allowlist of reviewed read inputs. Do not add a generic “run a command” escape hatch.
3. Implement an [Adapter](../src/core/adapter.ts) or extend the right existing adapter. `connections` describes sources, `defaultConnection` resolves an explicit preference, `plan` prepares the trusted review without side effects, and `execute` does the work. `simulate` can provide operation-specific scenarios. For a new dispatcher, register its factory in the broker's startup list. Unknown or double-registered IDs fail. See [usage](../src/core/usage.ts) for several implementations behind one operation.
4. Derive the plan's binding, resource, label and review details from verified host information. Set metering, one-time, confirmation, write and YOLO restrictions as needed. Only a genuine OS selection qualifies as a trusted picker. Revalidate retained input dependencies before a downstream transfer. Respect `caller.signal`, invalidate bindings on disconnect and arrange dispatch receipts for irreversible work.
5. For a new SDK helper, exercise the underlying semantic calls through the same broker. Keep syntactic sugar in [the SDK](../src/sdk/). Do not add an unvalidated IPC branch. A new component also needs a typed example, narrow layout, dark theme and keyboard coverage.
6. Regenerate `npm run docs`. Inspect the [published types](sdk-v2.d.ts), [registry](catalog.json), examples and recovery guidance. Add contract, adapter and negative policy tests. Run the [verification commands](verification.md) and test the actual operation in Explorer, Studio and an installed app. Include removal, upgrade and lost-consent cases.

For an end-to-end implementation to read alongside this guide, follow [Quota](../apps/quota/app.tsx) from discovery to a reviewed usage read, [private history](data.md), publication and [Dashboard](../apps/dashboard/app.tsx). All four [example applications](applications.md) use the ordinary SDK.
