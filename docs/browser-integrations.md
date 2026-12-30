# Optional browser integrations

For a local Library, examples, Studio and the current GitHub Copilot CLI account, follow [the browser guide](browser.md). Nothing on this page is needed for those defaults.

## Custom settings

To limit features or add integrations, point `ARTIFACTS_LAB_WORK_POLICY` at a JSON file before starting Lab. This existing variable and the storage paths below retain their original names for compatibility. Restart after changes. A supplied file **replaces the defaults**, including the regular CLI connection. Omitted connection grants stay off. An invalid file stops startup. Protect the file and launch environment. Local settings cannot control someone who can replace them or the Node process.

With no file, local packages, file selection, sharing, background jobs and a small set of app-to-app queries are available. You still decide what to connect. Set `installation` to false for an edit-only Studio alongside existing apps. This also blocks updates and release restores. Configure `retention.historyDays` (30, 60, 90 or 365) and `retention.previewDays` (7, 14, 30 or 90) for automatic checkpoints and inactive previews. Defaults are 30 and 7 days.

This example limits external access to selected Developer Pulse operations. Replace the sample path with a checkout you intend to connect.

```json
{
  "localPackages": true,
  "attachments": true,
  "sharing": true,
  "background": true,
  "legacyImport": false,
  "exchangeFolders": ["Review"],
  "gateway": {
    "clients": ["artifact", "cli", "mcp", "repository"],
    "capabilities": ["development.event", "development.summary", "development.activity"],
    "repositories": ["C:\\Projects\\sample"],
    "collection": true,
    "mcp": true,
    "export": false,
    "retentionDays": 7
  }
}
```

The optional `exchangeFolders` entries name subfolders such as `Profiles/Work/Exchange/Review`. Put only shareable material there. Lab asks before reading a snapshot of supported top-level files. There is no recursive watch. Individual file selection and downloads remain separate.

## Connecting particular accounts

* **Copilot with the default settings** uses your installed CLI only after you choose **Use my Copilot CLI**. Lab checks the direct GitHub login, host, models and allowance. It ignores API tokens and GitHub CLI credentials.
* **Copilot with a custom file** takes `providers: ["copilot"]`, an exact `copilotLogin`, optional `copilotHost` and an `agent` object with the absolute `copilot.exe` path in `path` and a nonempty `models` list. Provision a separate sign-in with `COPILOT_HOME` pointing at `Profiles/Work/Copilot`. For Windows Credential Manager set `agent.keychain` to true only for the intended separate login. Run the installed CLI's login with that home and without inherited tokens. Decline any plaintext fallback. Credential Manager is scoped by Windows and client account. Check the identity in Connections before sending.
* **Copilot with OpenAI** requires an exact `agent.studioApiModel` and a separately injected session secret `ARTIFACTS_LAB_WORK_OPENAI_KEY`. The user must choose **Copilot · OpenAI API**. This separately metered route passes the key to the Copilot process for OpenAI requests. Tools are disabled. Keep secrets out of global environment settings. A new key identifier at startup prevents queued work from silently using another key.
* **Codex** uses a `codex` object with an absolute `codex.exe` path, `models`, ChatGPT `workspace` UUID and 64-character identity `binding`. Provision a separate keyring-backed sign-in. See [the adapter](../src/agents/work-codex.ts). A mismatch blocks execution.

These are Studio connections. They do not authorize runtime AI for installed apps.

## Developer Pulse, Gateway and MCP

1. Install **Developer Pulse** from Examples. Keep the Lab terminal running.
2. Supply `ARTIFACTS_LAB_WORK_KEYS` through a secure environment provider to the server process. This session-only JSON map needs unique random 32-byte base64url values without padding. Each key is named for the exact label (`cli:Script`, `mcp:Reader` or `repository:` plus the canonical checkout path). A distinct `backup` entry protects repository configuration backups. Provide the same values after restarting, including the backup key until integration removal.
3. In **Connections**, approve only the client and app operations you need. For example, give Script and Reader access to `development.summary`. Inject only the matching value as `ARTIFACTS_LAB_WORK_KEY` into each client. Keep credentials out of arguments, project files, command history and logs. A process and its children can see their environment. Use a trusted session for each client.
4. From the same library run the commands below. If you have multiple registrations, pass `--client <id>`. For a stable MCP command use your installed Node executable and pass `Profiles/Work/Gateway/lab-work-client.cjs`, `mcp`, `--stdio`, `--client` and the ID as separate arguments.

```powershell
npx artifacts-lab gateway status
npx artifacts-lab apps --json
npx artifacts-lab query developer-pulse development.summary --json
npx artifacts-lab mcp --stdio
```

5. In **Developer Pulse → Integrations**, choose the checkout. Review what will be collected. Review the project hooks in Codex separately. The hook runs Node against a stable local script. Supply the repository key only to that Codex session. Try a simple command and check the timeline. Missing details stay unreported.
6. Close the dashboard tab, continue coding, then reopen it to see retained activity. Lab needs to be running for delivery. Revoke clients in Connections. Remove integrations before retiring a checkout.

For outbound MCP, add `connectors` entries with `name`, absolute Node entry `script`, lowercase hex `sha256` and allowed `tools`. Review each server, its dependencies and the data it needs. Disconnect to withdraw the mapping.

[Browser runtime](browser-runtime.md) · [Gateway reference](gateway.md)
