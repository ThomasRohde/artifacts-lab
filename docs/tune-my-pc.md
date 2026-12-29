# Tune my PC

Start in **Library → Examples → Tune my PC**. Install your copy and open it. Use **F1 → PC tools** for a short lesson with narration, captions and a practice question. You can try Process Lens and Toolbox alongside it. Each installation has its own approvals.

Tune is an ordinary SDK 2 app. Its [UI](../apps/tune/app.tsx), [manifest](../apps/tune/manifest.json) and [Windows helpers](../apps/tune/pc) are available for inspection and editing in Studio. Windows PowerShell, .NET Framework and permission to compile its local helper source are required. Respect local script and application-control policy.

## Where did the space go?

1. Choose **Find drives & folders** to see drive capacity, usage and available space, or **Choose folder** for a specific location. Start with one project to get a feel for the results.
2. Select local drives or up to 24 locations. **Start scan** requests one review for the whole selection. Check the target paths and what code will run. **Allow once** is a good starting choice. Never approve a program based on its description alone.
3. Watch the current location, files, folders, bytes and elapsed time. Stop if the scope is too large. A partial scan remains partial. Choose a narrower location to try again.
4. In **Storage map**, open a block to drill down and use the up arrow to return. Check the ranked folders, projects and **Large files**. Search and filter the results. Scan a smaller folder directly for finer detail.
5. In **Clean up**, look at **Reviewable** and **Protected**. Expand a group to see the locations, measurements, last change, evidence, activity and recovery advice. Many of the largest items are worth keeping.

## Use the saved map

Your last completed scan opens automatically, including the folder and list you were browsing. **Saved map** shows when it was measured. **View map** in History or Clean up takes you back. Closing the window, stopping a rescan or declining access leaves the last saved map available. Wait for **Saving map…** to finish before closing. A newly completed scan replaces the previous map. Earlier scan summaries stay in History.

Tune saves paths, sizes, file identities and other metadata locally in this app's private storage. The map contains no file contents. Studio preview has a separate map. Under **Scan details** (or the number of skipped items), choose **Forget saved map…** to discard it and keep operation receipts and summaries. Earlier versions that stored only summaries need one new scan to create a map.

Tune adjusts the totals and visible items for confirmed moves and restores associated with that map. **Rescan** refreshes changes made outside Tune, newly created files, cache maintenance and changes to hard-link allocation. A saved map is a snapshot. It cannot verify current contents or authorize changes.

## Move a file or folder from the map

1. **Right-click** a file or folder tile or a row in **Folders**, **Projects** or **Large files**. You can also use its **…** button, Shift+F10 or the Delete key. The top folder has a menu beside its name. **Other files & folders** is a combined total. Pick an individual item from a list or scan a narrower location.
2. Choose **Move to Recycle Bin…**. Check the full path and risk warnings. You decide whether to move an original, a project, a protected suggestion or another item. A folder includes its hidden and unmeasured contents. Close programs using it, save work and check your backups. Moving a synced item may remove it on other devices.
3. Confirm **Move to Recycle Bin**, then review the separate PC Access request for that one target. Tune rechecks its Windows identity and metadata, including measured descendants. A changed item requires a new review. This operation only requests recycling. Drive roots, unavailable, redirected or unidentifiable targets and unsupported volumes cannot be recycled this way.
4. Use **Undo** or the matching receipt in **History → Restore from Recycle Bin** while the item remains available. A move usually leaves disk space in use. Windows may expire recycled items. No other location is overwritten on restore.

If a batch kept an item and it is still on the saved map, choose **Review this item…** in the review or History. Only that item is considered. You can cancel without starting a scan. Installing changed PC Access code retires its previous approvals. Viewing a saved map needs no new Windows access.

### How to read the numbers

* **Logical size** describes file length. Two directory entries can refer to the same bytes. Logical bytes can greatly exceed available physical storage.
* **On disk** estimates the allocation seen by Windows for measured file data. Tune reads directory metadata, accounts for sparse and compressed files and counts known volume/file identities once, at the first path visited. It collapses overlapping roots. Filesystem metadata, snapshots, reservations, redirects and inaccessible data can make a scan differ from total drive usage.
* **Cloud and exclusions** are reported separately. Tune avoids opening remote content, skips offline or uncertain placeholders, and only descends into recognized resident cloud directories for measurement. Cloud content is excluded from suggested batch cleanup. A manual move can affect resident synced files. Junctions, symlinks, protected locations, inaccessible entries, incomplete file identities and other omissions reduce coverage. Never change permissions just to improve a total.
* **Potential recovery** is the measured local allocation of disjoint review candidates. It can shrink after verification. No space is promised. One physical block may have several owners. Known linked compiler metadata is excluded from the estimate and stays eligible only for recycling in a recognized Cargo cache.
* **Actual change** compares available bytes on each drive before and after the operation. Other applications can consume or release storage during that interval. Moving items to the Recycle Bin usually leaves the allocation on the same drive.

Tune keeps bounded lists of the largest items and unreported counts instead of retaining a row per file. The scanner can track up to 12 million distinct identities. Additional unknowns are disclosed. Measurement supports long paths, but cleanup has more restrictive path, local NTFS and size checks. A suggested batch review accepts up to 40 distinct items, with no ancestor/descendant pairs. A very large tree can exceed the 200,000-entry verification budget. Select a smaller output if necessary.

## Verify a suggested cleanup

1. Close the build or program that owns the output. Confirm that project inputs, originals and any unique deliverables are safe. A running program check cannot identify every active edit, dependency or use.
2. Select a candidate and choose **Verify selection**. Check exact paths, exclusions and the total remaining after the review. Verification can read both local copies of a potential duplicate to compare their content. The initial inventory only makes a provisional match.
3. **Move to Recycle Bin** requests a fresh approval. Windows checks the selection again. Tune keeps changing or locked items, redirected targets, unexpected files and unverified outputs. In Git checkouts it also checks for tracked or unignored files. This requires Git for Windows in its standard Program Files location. No package install, project build or cleanup script runs during verification.
4. Inspect the receipt in **History**. Compare selected and processed amounts, skipped or failed items and measured free space. To undo, choose **Restore from Recycle Bin** if offered. Tune checks the receipt, original identity and destination. Occupied destinations stay untouched. If no matching receipt is available use Windows Recycle Bin.
5. Choose **View map** to continue browsing or **Rescan locations** for new measurements. Stopping a change cancels remaining work. Already processed items can remain changed. If Windows was interrupted before a receipt arrived, check both locations before retrying.

Lab asks again for **permanent deletion**, which requires typing `DELETE`. That operation revalidates the target tree and uses identity checks on opened handles. It does not empty the Recycle Bin. Prefer recycling and keep independent backups. Windows Shell operations and concurrent edits are not one atomic transaction. Keep other writers closed.

### What Tune suggests for batch cleanup

Review requires more than a familiar name. The scanner looks for project manifests, lockfiles, output layout and other markers. Supported cases include selected dependency trees, generated front-end bundles, recognized Next.js, Vite, pytest and Cargo incremental caches, and verified numbered duplicates of some installers and archives. Shared, cloud-managed, unfamiliar and actively used targets remain protected in the suggested batch. Other checkouts, environments, temporary profiles, old app versions, archives, caches and intermediate renders can still appear in the report. An apparent final export does not establish that the source frames are disposable.

**npm cache maintenance** groups recognized caches separately. Check one path, stop other npm work, then type `VERIFY` for a separate, irreversible operation. On supported installations Tune runs [npm cache verify](https://docs.npmjs.com/cli/commands/npm-cache/) offline with scripts disabled, a fresh configuration and the selected cache. It may discard corrupt or unreferenced data. No cache size is counted as a saving in advance. Tune checks for redirects, changes, active temporary files, Git-tracked content and unfamiliar layouts first. It never falls back to emptying the cache.

## Other Windows checks

* **Performance** shows a sample of CPU load, memory pressure, processes and Windows information. The trend uses the most recent 30 measurements. Refresh to add a point. Windows Update information reflects the latest available local record, which may be old.
* **Network** shows adapter and connection information, Wi-Fi signal when Windows makes it available and local diagnostics. A missing signal may reflect privacy controls. No passwords or external speed test are needed.
* **Startup** lists entries. You can pause and restore eligible current-user startup shortcuts with another review. Windows manages the other entries.
* **Applications** uses installed software registrations. Reported sizes can be missing or stale. Install dates cannot prove last use. Start the Windows uninstall workflow from Settings and check the publisher's prompts.
* **History** keeps local summaries and operation receipts, including paths needed to review and restore work. The latest interactive map is stored separately. Keep the profile and its backups private.

## Optional automation

[PC Access](pc-access.md#background-and-gateway) explains how to let an approved external client request only a drive capacity summary. The result contains three numbers. No file names, scan database, delete command or startup control is published. You can keep Gateway off and still use all desktop features.
