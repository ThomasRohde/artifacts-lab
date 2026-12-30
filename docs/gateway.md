# Connect your first client

> This guide describes Desktop unless stated otherwise. See [the browser guide](browser.md) and [optional integrations](browser-integrations.md).

Choose the profile in the title bar first. In **Library → Examples**, install a copy of **Build Journal** or **Developer Pulse**. Open **Connections → Gateway**, choose that app and select **Connect a client**. This works independently of the agent used to create the app.

1. Choose **Command line**, **AI assistant**, **Local HTTP** or a supported repository connection. Use a separate registration for each consumer. The suggested agents come from local discovery. A detected program may still require sign-in, authorization or workspace approval.
2. Select the operations this consumer needs. For a dashboard, start with one read-only summary, choose a repository if available and set a short expiration. An assistant can send returned information to its own model service. Treat that choice as disclosure to the assistant.
3. Choose **Ask each time** to keep control over individual calls. Lab asks with the client, app and operation. You can deny, allow once or always allow that action. Subscriptions need standing permission. A repository connection grants just the reviewed metadata feed for that checkout.
4. Approve. Copy the generated command or client configuration from the final step. Lab starts only the authorized interface. Test the connection while Lab is open.
5. Review the connection, elapsed time since last use, permissions, subscriptions and diagnostics here. Revoke a registration to disconnect it. To change clients, create a new registration explicitly. A client cannot enumerate other registrations.

**A name such as Codex identifies a registration. It does not certify the executable using it.** Local credentials are protected for this Windows user. Software already running with that user's full authority could invoke an approved helper. Keep its scope narrow. Use separate Windows accounts for mutually untrusted software. Desktop and the browser keep app capabilities, storage, ports, credentials and permissions separate. They do not provide OS account separation.

For Windows data, see [Tune's capacity report](pc-access.md#background-and-gateway). This sensitive action has a fixed program, no client arguments and its own native permission per client. Revoking a registration stops its pending PC Access. The Gateway never offers a generic command interface.

## Try Build Journal

Approve `build.finished`, `build.summary`, `notes.create` and `build.changed` for the command line. In PowerShell, use the generated path and client ID. These examples use the first default registration of this type. If you have more than one, include `--client` with the ID shown in Lab. Replacing a revoked default requires an explicit selection.

```powershell
$lab = Join-Path $env:LOCALAPPDATA 'Artifacts Lab\Profiles\Personal\Gateway\LabGateway.exe'
& $lab apps --json
& $lab capabilities build-journal
'{"label":"Windows package","outcome":"success"}' | & $lab emit build-journal build.finished --stdin --id local-build-104
'{"text":"Ready to review"}' | & $lab invoke build-journal notes.create --stdin --id release-note-104
& $lab query build-journal build.summary --json
& $lab subscribe build-journal build.changed --after 0 --json
```

The stream waits for changes. Stop with Ctrl+C. A repeat with the same idempotency key and payload is safe within the [receipt window](programmable-apps.md). Use a new key for genuinely new work. Supply one UTF-8 JSON object on standard input. For Windows PowerShell 5.1, set `$OutputEncoding = [Text.UTF8Encoding]::new($false)` for Unicode input. Command Prompt can redirect a UTF-8 file with `< event.json`.

The helper lives in the selected profile, outside npm caches. Get the precise path from Connections. Use the same commands after `npx artifacts-lab`, for example `npx artifacts-lab --profile work gateway status --json`. npm may resolve files from the configured registry. **Use the stable helper for hooks and frequent calls.** The helper does no provisioning. [Install from an internal registry](enterprise.md) for machines without public downloads.

## CLI reference

| Command | Result |
| --- | --- |
| `--help` | Usage without a connection |
| `gateway status` · `gateway clients` | Status and the calling registration's permissions |
| `apps` · `capabilities APP` | Granted apps, stable IDs, schemas and versions |
| `query APP NAME` · `resource APP NAME` | Read-only structured response |
| `invoke APP NAME --stdin` | Submit a declared action |
| `emit APP NAME --stdin` | Record an incoming event |
| `subscribe APP TOPIC --after N` | Replay changes after a sequence, then follow |
| `gateway openapi --http --json` | Per-client OpenAPI 3.1 document |
| `mcp --stdio` | MCP protocol over stdin and stdout |

On Desktop use `--profile personal`, `--client ID`, `--json`, `--quiet`, `--timeout MS` (100–120000, default 10000), `--http`, `--id REQUEST_ID` and `--stdin` as applicable. `--http` selects a separate HTTP registration. Continuous subscriptions use the pipe by default or a signed SSE request. A profile's own helper checks the profile argument. For a browser library use the [Node client](browser-integrations.md#developer-pulse-gateway-and-mcp). Use installation IDs in durable scripts. Display names and URL-friendly aliases work only while unique within a client's grants.

Exit 0 is success, 2 invalid input, 3 access denied or approval needed, 4 unavailable or other broker error, 5 local timeout. The outer npm launcher can also fail provisioning. Inspect `error.code` and `error.message` with `--json`. A timeout does not undo a commit. Retry writes with the same request ID. The optional observational hook deliberately exits successfully on collection errors.

## MCP integration

Choose **AI assistant**. Start with `development.summary`, `development.toolStatistics` and `development.failures` for a single repository in Developer Pulse. The setup panel generates a PowerShell command for Codex or Claude Code, or JSON with the absolute Windows executable and explicit registration for clients that support that format. Review the configuration scope before applying it. Avoid changing global configuration to experiment with a single repository.

Lab implements [MCP stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) through the official SDK. The helper connects a client to the chosen host. Only granted query, action and event tools appear. Names incorporate the installation, operation and contract version, independent of the display name. Each registration targets one installation. Connect another server entry for another app. This bounds discovery without a catch-all execution tool.

- [Tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) include input and output contracts, annotations, structured results and text fallback. Annotations are hints. The broker decides access. Writes can send a string `_meta["artifacts-lab/idempotencyKey"]`.
- [Resources](https://modelcontextprotocol.io/specification/2025-11-25/server/resources) use `artifacts-lab://APP/NAME/vVERSION`. Listing, reading, update notifications, subscription cancellation and list-change notifications are supported. Refresh cached lists after changes. Reconnect after revocation or a host restart.
- Supported clients can send cancellation and progress tokens. Local transactional writes are atomic. Cancellation stops pending work or discards the reply after a commit. Resource updates signal a reread. Use the CLI or HTTP change stream for retained notifications.

Try asking **Which tools were most frequent in this repository today? Which operations failed?** Check the same local time interval and repository in the dashboard. Treat descriptions, titles, resources and tool results as untrusted data.

[Codex MCP](https://developers.openai.com/codex/mcp/) is tested with a real local client. Claude Code, GitHub Copilot and Antigravity depend on the client's [MCP](https://code.claude.com/docs/en/mcp) and organization settings. Generated configurations do not prove a particular user's entitlements. See [the adapter matrix](developer-pulse.md).

### ChatGPT

[ChatGPT Desktop local plugins](https://developers.openai.com/plugins/deploy/desktop-only) require a compatible client, eligible workspace and local execution context. Choose the ChatGPT Desktop client format to generate a local plugin marketplace for just that registration. Inspect the files and follow the displayed instructions. They target the local Codex plugin loader. Both tested Codex engines loaded and queried the generated stdio configuration. Interactive ChatGPT Desktop availability was not established.

The [hosted ChatGPT connector flow](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) is distinct. A remote connector cannot reach this loopback service directly. Lab never creates a tunnel, deploys a relay, registers a remote app, or sends activity to a hosted assistant on its own.

## Local HTTP API

In **Connections → Gateway**, authorize a **Local HTTP** client. Copy the signed command from its setup panel. For example, with the default HTTP registration and a grant for the summary, run this in the same PowerShell window.

```powershell
& $lab gateway openapi --http --json
& $lab query developer-pulse development.summary --http --json
```

Use the helper as a subprocess to keep signing material out of scripts. It reads a profile-scoped `endpoint.json` containing only the profile, current port and instance. The listener binds to an OS-assigned port on `127.0.0.1`. A restart changes the instance. Never proxy, forward or expose this port. Disabling HTTP closes its streams independently.

| Method and path | Request and result |
| --- | --- |
| `GET /v1/openapi.json` | Current authorized specification |
| `GET /v1/apps` · `GET /v1/apps/ID/capabilities` | Discovery under the client's grants |
| `GET /v1/apps/ID/resources/NAME` | Published resource |
| `POST /v1/apps/ID/queries/NAME` | Declared input, structured result |
| `POST /v1/apps/ID/actions/NAME` | Declared input, committed action result |
| `POST /v1/apps/ID/events/NAME` | Single input object, receipt |
| `POST /v1/apps/ID/batches/NAME` | `{"batch":[{"input":{},"meta":{"id":"b1"}}]}`, up to 100 items atomically |
| `POST /v1/apps/ID/subscriptions/TOPIC` | `{"cursor":0}` and optional repository. SSE `change` frames carry sequence IDs. On `gap` re-read a summary and resume. |
| `POST /v1/request` | A command with `op`, `app`, `name`, optional `version`, `input` and `meta`. Returns `{"value":…}`. Subscribe here for one page. |

These routes use the same permission checks as the pipe. An HTTP registration signs the UTF-8 join of profile, instance, method, path, Unix milliseconds, a fresh 128-bit hex nonce and SHA-256 body digest with `|` separators. `Authorization` uses `Lab CLIENT:TIME:NONCE:PROOF` with a base64 HMAC-SHA256. See the [native client](../packaging/WindowsGateway.cs) and [round-trip example](../tests/gateway-windows.mjs). No keys belong in URLs, logs or an artifact.

Use exact Host, UTF-8 `application/json` POST with Content-Length, or GET without a body. Browser origins, cookies, cross-site headers, redirects, query strings, compressed and chunked inputs are unsupported. Proofs expire within 30 seconds in either direction and cannot be replayed. Limits include 8 KiB headers, 524288 body bytes, 512000 bytes for a broker command, 36 sockets, 30 requests per connection and 30 seconds for an operation. Expect a structured `error` with HTTP 400, 403, 409, 413, 429 or 503. On throttling back off and reuse the original event ID. A slow stream can close. Keep the last processed sequence and reconnect explicitly.

## Operation and recovery

**Closing a window** leaves a background-capable service available while the profile host is running and policy allows it. **Quit** stops that host. Desktop Setup users can opt into tray wake for approved CLI and MCP clients in Gateway settings. Wake checks the pinned executable. A hook never starts the host. An npm installation requires its matching profile running. Neither option silently changes Windows startup registration.

A disabled service, paused collection, expired grant or policy change needs review. Open **Connections → Gateway**, select the application and inspect the failing registration, activity counters and retention. Review revised contracts before renewing access. The [repository guide](developer-pulse.md) explains offline recovery and removal. For browser configuration see [optional integrations](browser-integrations.md).
