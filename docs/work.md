# Artifacts Lab Work

## Start and stop

On Windows with Node.js 24 LTS, npm and an existing Edge or Chrome, choose a **4.x version approved by your registry**. The 3.x npm package runs the native Windows launcher. If your registry has not mirrored 4 yet, an unversioned invocation may still resolve to 3.x.

```powershell
npx artifacts-lab@4.0.0
npx artifacts-lab@4 --no-open --port 4210
```

Use one command. With manual opening, visit the loopback address in the terminal. Type the number displayed in **your own browser** into the terminal that started Work. Do not approve someone else's number. Keep the terminal open. Another launch against the same workspace reuses a compatible instance. Use the original terminal for pairing. A conflicting explicit port requires another port. The last port is preferred on restart. A bookmark includes the port.

* Press **F1** for the Work guide. In **Library → Examples**, open an example in Studio. Inspect the requested capabilities before installing. Try Document Intelligence with a disposable Markdown file.
* An installed app opens in a tab. Bookmark its address or choose **Open in Studio**. Preview uses different private data. A second browser or independently opened tab may need pairing. Closing the Library does not stop automations or repository collection.
* **Automations** can run an approved job while its app is closed. “Lab starts” means the Node server starts. “Application opens” fires on opening or reloading the installed app tab. Reconnecting an existing tab after a lost connection does not count as another open. Work cannot track Windows sign-in, unlock, wake or changes to local file handles. Choose a schedule or an app event instead.
* If the server stops, leave the editor tab open. Restart the same version on the same port and pair again. For a prompt marked **Only in this tab**, choose **Save draft**. Work will not resubmit it to the agent. Copy unsaved text first if disconnected. A server cannot recover edits that never reached it.
* Type `revoke` in the terminal to disconnect all browser sessions. Press **Ctrl+C** to stop the server. No service is registered. Stop the old process before upgrading with `npx artifacts-lab@latest` once the latest tag is Work.
* `npx --offline artifacts-lab` requires a populated cache including the relevant registry metadata. An empty offline cache cannot install packages. Registry authorization, certificates and proxy configuration belong to npm. Resolve errors with your registry owner. Work has no fallback registry.
* `--profile work` is accepted. For Personal use the [Desktop installer](https://github.com/ThomasRohde/artifacts-lab/releases) or your existing Windows shortcut. Running 4 does not delete the old native runtime.

## Data and migration

The default root is `~/.artifacts-lab-work`. Set `ARTIFACTS_LAB_WORK_HOME` to an independent local directory before launch to change it. Use a private, backed-up folder outside Desktop, npm, source trees and sync folders. The Work database lives in `Profiles/Work/library.sqlite`. Stop Work before making a full folder copy. Before a version upgrade Work verifies a database recovery copy under `Profiles/Work/Recovery`. For recovery, use a separate empty root, copy the saved database to `Profiles/Work/library.sqlite` and start the matching version there. Retain the original directory, including any associated files. Do not edit the version marker or start an older host against newer data.

For a previous **Electron Work** library, close it first. In browser Work open **Settings** and review the legacy source list. Select the app, check compatibility and confirm import. Work backs up the reviewed source and compiles a new draft. Inspect it in Studio before installing. This brings over source only. The previous database, private app data, connections, permissions, history, schedules and hook registrations stay in place. Keep 3.x for access to those records. No equivalent Personal import runs at startup. Where migration is unavailable, export a reviewed source package from the earlier app. Never include credentials in a package.

## Building across editions

Use SDK 2 and the same manifest as [Desktop](sdk.md). Check capability availability in the running host. Put operations that the app cannot function without in `capabilities.required`. Use `optional` for extras. Every group in `capabilities.alternatives` must have at least one usable path. Give users a concrete alternative, such as selecting a document when live folder watching is unavailable. Test preview and installation separately. A blocked package can be edited and exported when policy permits. Tune my PC needs Desktop PC Access. Installing it in Work cannot turn on native execution.

## Work policy

Set `ARTIFACTS_LAB_WORK_POLICY` to a protected JSON file path before launch. Changes require stopping and restarting the server. Without a file, local packages, attachments, sharing, background jobs and a small set of artifact-to-artifact queries are enabled. No agent or external client is connected. With a file, omitted connection grants default to off. Set `installation` to false for an edit-only Studio alongside existing apps. This also blocks updates and release restores. Configure `retention` with `historyDays` (30, 60, 90 or 365) and `previewDays` (7, 14, 30 or 90) for automatic checkpoints and inactive previews. Defaults are 30 and 7 respectively. Example for a local development team, with an intentionally narrow Gateway:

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

Replace the repository with an approved checkout. Omit external clients if unused. The folder option names subfolders such as `Profiles/Work/Exchange/Review`. Place only shareable documents there. Work asks for approval to read a snapshot of supported top-level files. There is no recursive watch. The size and name filters are not a confidentiality guarantee. The browser also supports explicit individual file selection and downloads.

### Agents

Studio can edit local source and test a preview without a provider. To enable **Copilot**, supply `providers: ["copilot"]`, the exact `copilotLogin`, optional `copilotHost` and an `agent` object with an absolute preinstalled `copilot.exe` path and a nonempty `models` allowlist. Provision the approved client using its separate Work account context (`COPILOT_HOME` under `Profiles/Work/Copilot`). Use Connections to refresh and verify identity and entitlement. For Windows Credential Manager set `agent.keychain` to true only with an approved separate login. Run the approved CLI's browser sign-in with the Work-specific Copilot home and no inherited tokens. Refuse any plaintext fallback. This store is scoped by Windows and client account. Choosing the same account as Desktop does not create a second OS identity. Lab requires the policy login and host to match before allowing a model request. Desktop sign-in, personal BYOK and a model name alone do not authorize a turn.

For optional **Copilot with OpenAI**, the administrator can specify an exact `agent.studioApiModel` such as `gpt-5.4-mini`. Only inject the approved, dedicated `ARTIFACTS_LAB_WORK_OPENAI_KEY` variable into that server session. Do not configure a global environment variable. The standard personal OpenAI variable is ignored. The user must select **Copilot · OpenAI API** in the agent picker. This uses a separate metered route with tools disabled. It cannot power installed apps. The session key identifier changes at startup, so old queued work cannot resume automatically on another key. Stop the server to release the key.

For **Codex**, the optional `codex` object specifies an approved absolute `codex.exe` path, `models`, required ChatGPT `workspace` UUID and the approved 64-character identity `binding`. See [the adapter](../src/agents/work-codex.ts). Provision a separate keyring-backed Work identity. A mismatched account blocks execution. Check the displayed account, model and billing route before sending. Neither adapter grants runtime AI automatically. Other Desktop agents have no approved browser adapter here. Local rules cannot grant organization entitlement.

### Developer Pulse, Gateway and MCP

1. Install **Developer Pulse** from Examples. The Work server must remain running. IT supplies unique session keys as described [in the IT note](work-it.md). Use only disposable keys in tests.
2. In Connections approve a client label and only its needed app operations. For example, give CLI client Script and MCP client Reader access to `development.summary`. Use the matching key in each client process. From the same Work root run:

   ```powershell
   npx artifacts-lab@4 gateway status
   npx artifacts-lab@4 apps --json
   npx artifacts-lab@4 query developer-pulse development.summary --json
   npx artifacts-lab@4 mcp --stdio
   ```

   For a stable MCP command use the existing Node executable with `Profiles/Work/Gateway/lab-work-client.cjs mcp --stdio --client <id>`. Pass paths as individual arguments. For multiple clients specify the registration ID. Never put a key in command arguments or repository configuration.
3. In Developer Pulse integrations choose the allowed checkout. Review metadata collection, approve and independently review the generated project hooks in Codex. The hook runs Node against the stable client. Supply only the repository key to that Codex session through approved environment injection. Test with a benign command. A client without a key cannot deliver events. Work must be available at delivery time. Missing tool details remain unreported.
4. Close the dashboard tab, continue work, then reopen it to see retained activity. Use Connections to revoke clients. Remove the repository integration before retiring a checkout. Preserve the backup key until removal. Review hook changes when the repository has other hook owners.

For an outbound MCP connection add `connectors` entries with `name`, absolute Node entry `script`, lowercase hex `sha256` and allowed `tools`. Review the server, its dependencies and requested data first. Connect explicitly and approve operations. Disconnect to withdraw the tool mapping. HTTP Gateway serving, device access and arbitrary commands are unavailable in Work.

See [the edition decision and test ledger](editions.md) for what has actually been exercised.
