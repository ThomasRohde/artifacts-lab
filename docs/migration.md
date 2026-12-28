# Upgrade an existing library

**Keep the last working 1.x installer and a restorable copy of your profile.** SDK v2 changes the application contract. Lab checks older apps on this PC before opening them. Only converted apps can run in 2.0. You can try the new host with an empty [isolated library](packaging.md#try-a-clean-library-without-touching-an-installed-copy) and import an exported package there first. An exported app contains source, without its private data.

## Move a profile

1. Finish or stop outstanding work and check for background runs. Quit both profiles from the tray, including any previews. Make a separate protected copy of the complete closed profile directory, including any SQLite companion files. Check that you have free space for another database copy and for both versions of Lab.
2. Run trusted Setup and read **Update to 2.0**. Cancel to leave the Start target on the prior build. A confirmed update keeps the old runtime files and switches the Start link. No app is converted at this point.
3. On opening a 1.x library, choose **Later** to leave that library untouched or **Back up and upgrade** to proceed. Lab copies the database using SQLite, checks integrity, saves the old host marker and a SHA-256 digest, then advances the version guard. Repeat independently for Work when permitted. A background launch cannot consent.
4. Keep `%LOCALAPPDATA%\Artifacts Lab\Profiles\<profile>\Recovery\Before-2.0-…` safe. It contains the library as it stood before conversion, including potentially private content and previous grants. The database backup does not copy external documents, client sessions, the entire credential store or shortcuts. Each app also gets its own protected checkpoint. Old grants and key shares are disconnected and old jobs stay stopped.
5. On a backup error, stop. Check space, directory ownership, file locks and unexpected links. Keep every original file. Never edit the marker to bypass a version check.

## Convert one app at a time

In Library or Windows Start, open the installed app. Lab checks the source on this PC. Closing the prompt or choosing **Later** keeps the original in place.

* **Update & open** appears for a previously installed Personal app that uses only private data. The saved version and draft must match. The conversion must pass local checks and keep the same name and data format. No earlier grants, jobs, shares, new permissions, publishing, dependencies or background work are allowed on this path. Lab rebuilds the proposed source, tests it in isolation and checks again for intervening edits and queued work before installing. The original source and data remain recoverable.
* **Preview first** opens Studio if you want to test the app before deciding. Eligible private apps prepare a separate preview automatically.
* **Review in Studio** is for other updates, including Work apps, previously restored originals, changes to connections and apps with a separate draft. The local checker reads source without sending anything to an agent. If the installed version and draft differ, both are retained and Lab proposes changes against the draft.
* **Ready to convert** means the automatic changes passed local checks. Select **Create 2.0 preview**. For **Needs your review**, expand **Technical details** for individual calls and checks. Use **Edit conversion** to work on the proposed source.
* **Draft a request** prepares an unsent prompt for difficult conversions. Read it and the source. Pick an approved development account, model and billing route before sending. Private data is unnecessary for most repairs. Use synthetic examples.
* Keep all private key names, preference semantics and the original data version. A fresh preview starts empty. Test ordinary actions, cancellation, unavailable connections and a restart with example values. If a check fails, repair the draft or reopen the original.
* Review the code, requested access and data implications before installing. Confirm **I tried this preview and want to install this version**. A change to the draft invalidates the review. The converted installed app can now read the original saved values. Reconnect sources, approve actions and create any needed schedules explicitly.

Try [1.x Daybreak](../examples/Daybreak.artifact.json) for a straightforward conversion and [1.x Lookout](../examples/Lookout.artifact.json) for one that needs a new workflow. Compare the [reviewed v2 sources](../examples/v2). Importing an example creates a separate project. Importing the new Quota app likewise does not replace a private dashboard with the same name.

## Calls that changed

The converter recognises direct, unshadowed calls. It records ambiguous uses such as a stored function reference, dynamic path, spread arguments or nested operations. It cannot infer your intent or prove the meaning of arbitrary JavaScript. Check the report even if the types match. Paths below omit the `lab.` prefix.

| 1.x | v2 or deliberate change |
| --- | --- |
| `env` | Initial name, version, preview and theme remain. Subscribe to `app.on` for lifecycle events. |
| `storage.get/set/remove/keys/watch` | `data.get/set/remove/keys/watch`. Preserve original keys. Settings-prefixed values need review. Use `settings` without the prefix. |
| `settings.get/set/remove` | Same calls. Window geometry belongs to the host. |
| `device.vitals()` and built-in vitals tool | `system.resources()`. Declare the capability ID shown in Explorer. |
| `clipboard.read/write`, `notify(title, body)` | `clipboard.readText/writeText` and `notifications.show({title,body})`. |
| `files.openText/saveText` | Pick, read and release a scoped handle, or `files.save({name,text})`. Treat picker cancellation as normal. |
| `web.json/text` | Same operations with a new per-destination review. |
| `log` | `diagnostics.log`. Keep private details out of diagnostics. |
| `ai.ask` | `ai.generate({input,includedOnly:true},{onDelta})`. Review runtime billing before relaxing constraints. |
| `ai.json` | `ai.structured` with a closed result schema. Parse failures must remain visible. |
| `usage.codex/codexActivity` | `ai.usage.sources`, then `current` or `history` with a user-selected source. Use reported units and availability. Never assume a second window. |
| `connections.watchAccess` | Retained. Invalidate sensitive views and check access again. |
| `connections.list/call`, `mcp.list/call` | Choose a capability, inspect suitable connections and call its typed operation. Map a narrowly defined custom service in Connections only if necessary. Arbitrary transport calls were removed. |
| `shares.list/get/set/watch` | Declare a named published dataset over selected records and fields. Use `datasets` with new per-consumer read and write grants. Direct access to another app's private key was removed. |
| `jobs.schedule/list/cancel` | Use explicitly reviewed `automations` with typed steps, fixed destinations and background grants. There is no automatic conversion of raw tool jobs. |

For complex projects, first convert private data access, then connections and interactive calls, then sharing and automation. See the [types](sdk-v2.d.ts), [operation reference](reference.md) and [data guide](data.md).

## Recover a single app

Choose **View original and recovery options** or find the original under Version history. Inspect the earlier installed source, see **Original source** or **Export original** if policy permits. **Restore original…** asks for confirmation, saves the current work, reinstates the protected source and values and returns to upgrade review. It does not reactivate old code, permissions or background work. Permanent deletion of the project also deletes its in-library recovery versions. Preserve a separate backup before deleting anything.

## Recover the old host

A 1.x process must never open the 2.0 database. To recover the old library, use a separate, empty test location and a trusted copy of the matching old host. Keep both versions of the profile intact. There is no merge of edits made after the backup.

1. Quit both hosts. Disconnect the recovery environment from live providers. The copied library can include old jobs, credential references and grants. Use an isolated Windows account or VM with no linked accounts. Follow organizational controls on Work data.
2. Find the matching profile's `Before-2.0-…` directory. Confirm `host-version.txt` is the expected 1.x version. Compare `Get-FileHash .\library.sqlite -Algorithm SHA256` with `SHA256SUMS.txt`. If they differ, leave the original in place and use a known-good backup.
3. In a new [trial root](packaging.md) place copies of just `library.sqlite` and `host-version.txt` in the empty `Profiles\Personal` or `Profiles\Work` matching the origin. Do not mix in 2.x WAL files, keys or settings. Start the matching 1.x host inside that environment only. Inspect original source and data before considering further changes.
4. Export needed sources and data from the recovery copy. Keep the 2.0 library intact. For a permanent restoration use a separate controlled deployment with your full prior backup and an administrator where required. Never overwrite an active library.

[The setup test](../tests/setup-flow.ps1) exercises both consent choices and opens an independent recovery copy in 1.2.2. [The migration test](../tests/migration.mjs) covers a failed conversion and per-app rollback.
