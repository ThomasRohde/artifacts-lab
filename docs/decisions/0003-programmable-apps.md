# 003 · A programmable surface on SDK v2

Accepted 29 December 2026. Applies to the 3.0 desktop, npm launcher and Studio.

## Starting point

At a6ac124, Windows and the two public npm packages are 2.3.1. Activity already separates history from current issues. Each process owns a profile lock, an SQLite library and an isolated guest broker. The SDK catalogue supplies types, validation and prompts. Published datasets project selected rows for other artifacts. Workflows execute approved operations without a guest. Lab currently consumes stdio MCP servers and hosts an in-memory device server. Neither publishes installed applications externally. npm verifies a pinned offline Windows payload. The bundled guide lives on a separate origin.

## Decision

Keep SDK 2. Add optional versioned gateway declarations and operations. Each installation owns an immutable project ID. Friendly names resolve only when unique. Pin authorizations to the profile, client, installed app ID and the effective service contract. Never resolve a saved grant by display name. Changes to a granted surface require review. Existing applications publish nothing by default.

Use a restricted, declarative service in the host for transactional writes, event ingestion, filtered reads, aggregates, projections and outgoing events. The app supplies its own schemas and handler declarations. Its React UI is an ordinary consumer. A service can use only its own declared streams. Neither a worker thread with Node access nor a hidden guest is a suitable sandbox for arbitrary background application code. A second privileged background runtime would also make query purity, revocation and resource bounds harder to enforce. Use the existing automation engine for unrelated scheduled work. Keep terminal clients, dashboards and transports outside the storage boundary.

Use one profile broker behind authenticated Windows pipes, an optional HTTP loopback listener and brokered calls from installed artifacts. Carry MCP over stdio through a lightweight .NET Framework bridge. Reuse the official MCP SDK in Lab. Ship the local helper with both distributions. No install or npm resolution inside a hook. Keep credentials outside projects, scoped to a Windows user and registration. OS account access remains a trust boundary. Re-evaluate the exact grant on dispatch and subscription delivery. Work defaults closed. Closing a window leaves services available under background policy. Quitting the host stops them.

Commit receipt, idempotency key and materialized events in an SQLite transaction. Monotonic sequence numbers describe commit order within a profile. Support bounded cursor replay and explicit gaps, at-least-once producer retries within retention and a bounded local spool for approved metadata. Do not promise exactly-once delivery. Never feed transport diagnostics back into app input. Keep payloads out of general Activity. A private Studio store runs the same interpreter with simulated identities.

## External evidence and checks to make

* [Codex hooks](https://learn.chatgpt.com/docs/hooks) require project trust and review of changed hooks. Observe actual event names and outcome fields with the installed engines. [Codex MCP](https://developers.openai.com/codex/mcp/) supports local stdio.
* [MCP transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), [tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) and [resources](https://modelcontextprotocol.io/specification/2025-11-25/server/resources) define the client contract. Negotiate the SDK version supported by both ends.
* [Claude Code](https://code.claude.com/docs/en/hooks), [Copilot](https://docs.github.com/en/copilot/reference/hooks-reference) and [Antigravity](https://antigravity.google/docs/mcp/) have distinct configuration and event support. Test each adapter before claiming live coverage.
* [ChatGPT custom servers](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) require remote connectivity. [Local desktop plugins](https://developers.openai.com/plugins/deploy/desktop-only) are a separate route with desktop eligibility and publication limits. No relay or public endpoint.
* [Windows pipe access](https://learn.microsoft.com/en-us/windows/win32/ipc/named-pipe-security-and-access-rights) alone does not establish client identity. Verify registration and profile even on local connections. Bind lifetime to the profile process.

## Implementation and release plan

1. Build the closed-schema interpreter, profile grant store and a lightweight local producer. Verify the first real project hook against an isolated service.
2. Connect installed apps, broker, Activity and Studio to the service. Add the Windows client, MCP and opt-in HTTP with subscription replay. Exercise denials, limits, shutdown and recovery.
3. Build Developer Pulse and a second consumer with public declarations. Run the real development task with the window open and closed, remove the hooks, then reconnect only the dedicated repository.
4. Verify actual screens, local-only client setups, synthetic Work isolation and workload budgets. Update the SDK, examples and narrated guide.
5. Freeze validated assets. Run Windows CI, package validation and the isolated registry and updater checks before promoting the release. Verify public bytes, provenance and an idle Personal upgrade with recovery copies.
