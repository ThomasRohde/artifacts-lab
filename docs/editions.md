# ADR · Separate Desktop and Work hosts

## Starting point and decision

3.1.1 at 6d2f91f ships Electron on both routes. The registry dependency carries NSIS, Chromium, native esbuild, a Windows verifier, PC execution and media, device and Gateway helpers. Development also uses Electron tooling, resvg, native bundlers and an agent SDK with platform packages. Changing the launcher alone cannot meet Work requirements.

Keep the SDK 2 source archive, generated declarations, React shell, Studio service, agent routing, contracts, broker, SQLite registry, datasets, permissions, activity, automations and Gateway router. Split at the shell request/event interface and the guest capability channel. Desktop retains its Electron preload, trusted windows, Windows approvals, device integrations, PC Access and secure vault. Work must have no dependency on those implementations.

* Bundle Work from its own dependency selection into inspectable JavaScript. Reuse the TypeScript semantic worker for JSX emission and source diagnostics. No guest code runs in Node. Use [Node 24 SQLite](https://nodejs.org/download/release/v24.22.2/docs/api/sqlite.html) and an independent durable data directory. Check all shipped bytes and keep the development tools outside the package.
* Bind the management server to IPv4 loopback. Pair each browser using a short-lived challenge confirmed from the launching terminal. Validate Host, Origin and a session-bound request proof. No secrets in URLs. Use a [sandboxed iframe](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe#sandbox) with an opaque origin, restrictive CSP and a dedicated [message port](https://developer.mozilla.org/en-US/docs/Web/API/Channel_Messaging_API) per view. Bind identity, target, grants and cancellation to a server-side view. Same-user OS processes are outside this isolation boundary.
* Use explicit Work policy, session credentials and separately approved agent executables. No inherited Personal sign-in. Use the existing Gateway authorization model with a Node transport, [MCP stdio](https://modelcontextprotocol.io/specification/latest/basic/transports) and a stable, metadata-only [Codex hook](https://developers.openai.com/codex/hooks/) client. Keep management and integration authentication separate.
* Desktop retains Personal in place. Detect and review legacy Work imports separately. Restore source and compatible data only after backup and explicit approval. Do not copy credentials, grants or active jobs. 3.1.1 filters releases by major. Ship and verify a 3.x bridge before Desktop 4.0. Keep historical npm versions available. Change [npx](https://docs.npmjs.com/cli/v11/commands/npm-exec/) to Work only at major 4, with independent publication gates.
* A future hosted deployment would replace local pairing, workspace identity, policy, storage and agent execution with tenant-aware adapters. No public listener or relay is part of this design.

## Delivery ledger

1. Baseline reviewed. Isolate the browser build, pair, open the real Library and run an ordinary SDK app.
2. Verify Studio compilation and persistence, guest boundaries, agent availability, policy, Gateway and Developer Pulse.
3. Review compatibility and migration, simplify Desktop, verify the upgrade bridge and run Desktop regressions.
4. Audit the npm archive and licenses, test clean clone, offline and isolated registry launches, exercise both browsers and gate publication on actual results.

## Browser milestone

An isolated Edge session paired, installed the real Pulse source and reached its empty overview in 3.55 seconds from Install. Chrome also rendered the Library and launched Pulse. The first run exposed an overly broad PC Access block. The corrected test rejects a failed storage read. This milestone does not verify end-to-end Work integrations or the npm release.
2. Browser proof. Personal remains untouched. Installed Chrome and Edge opened the shared Library. Pulse built from source, installed and rendered on an empty workspace in 3.72 and 3.55 seconds respectively on this workstation. The storage contract was corrected after the first Chrome check. No real Work hooks verified yet.
3. Work-only package proof on Windows with Node 25.9.0. Temporary local npm registry, disabled lifecycle scripts and an empty cache. 22 packed files inspected, 98 included components, 9.43 MB packed and 19.40 MB unpacked. Clean npx to listener 5.33 s, same data root and port from cache with registry stopped 4.06 s. Rejected foreign origins, unauthenticated calls and revoked sessions. These are single samples and do not establish blocked network compliance or a public release. The source bootstrap uses a separate development lock including build-time esbuild. The consumer dependency list is empty.
