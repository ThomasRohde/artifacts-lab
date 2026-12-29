# Example apps

In **Library → Examples**, open a first-party app to inspect it or install a copy. [Tune my PC](tune-my-pc.md), [Process Lens](../apps/processes) and [Toolbox](../apps/toolbox) use [PC Access](pc-access.md). Running native code requires separate approval. Developer Pulse and Build Journal show how to [connect apps and clients](gateway.md). You can leave both native execution and the Gateway unused.

## Try four apps together

Each folder under [apps](../apps) has a public manifest, TSX and CSS. These apps use the same SDK as a Studio project. Run `npm run apps` after [building](../README.md#run-from-source) or use the prepared `Applications` folder. In **Library → Import an app**, choose one `.artifact.json`, try the preview, review **Install**, then open it from Library or Start. Repeat for the other three. Install all participants in one profile.

Studio simulations are separate from installed data and scheduled runs. Publishing a snapshot makes the **description** discoverable in this profile. Each consuming app needs access to its contents. Publication here means local sharing inside Lab.

## A ten-minute offline exercise

Use an [isolated Personal library](packaging.md). Copy the supplied **Practice** folder to a normal folder under Documents if it is in a protected location. The examples describe a fictional publishing studio. No real messages, API keys, paid prompts or calendar changes are needed. Skip Quota if you have no usage source or prefer to stay offline.

1. In **Connections**, find **Calendar, contacts & tasks → Import file**. Choose `Practice\Editorial room.json`. This registers a private snapshot with meetings, tasks and messages. The practice files use the local day when they were generated. On a later day, regenerate them with `npm run apps`, or update ISO dates and times in a copy before importing. If other accounts are available, explicitly choose the imported source.
2. Install **Morning Brief**. Choose **Sources → Add document** and open `Practice\Print schedule.md`. Choose **Read my day**. Approve only the imported sources. Look for an overlap in the afternoon and a task about the cover. Open an email, draft a reply and pick **Keep locally**. Review **Publish → Publish this edition**.
3. Install **Document Intelligence**. Choose **Watch folder → Choose folder** and open `Practice\Documents`. Review **Import selection**. Open the first press invoice and **Compare** it with the revised one. Look for a lower balance and a later due date. Select **Index for meaning** with local processing on both invoices. Search **Meaning** for “How much money do I owe?” and inspect the cited passage. Publish the selected titles. To try the shared action, also select **Also publish searchable full text** for these fictional invoices only.
4. Install **Personal Dashboard**. Select **Sources**. Connect the agenda, latest briefing and recent documents. Add the passage query, type `invoice` and choose **Run**. Close the other windows and refresh. The selected snapshots still work. The arrow on a widget opens the contributing app after approval.
5. Keep Dashboard open and import [Ferry board](../examples/v2/Ferry-board.artifact.json). Adjust the waiting time, publish and return to Dashboard. Choose **Sources → Departures → Connect**. An unfamiliar schema becomes a table. Grant access once, close the dashboard and reopen it. The table now offers **Reconnect**. A remembered grant allows subsequent updates. Withdraw the publication in Connections and check what the reader shows.

## [Quota](../apps/quota)

Select a discovered source, check its account and billing label, then **Connect**. Current allowance, historical activity and local observations are separate. **Load history** requests only the additional history scope. **Compare** helps distinguish accounts and sources. A plan-only account can still have local activity.

* Look for the next reset, percentage left and recommendations grounded in the actual windows. Requests, tokens and prices appear only where available. A day without a complete report is different from zero. Estimates are labelled.
* In **Alerts & sharing**, adjust the threshold, choose the refresh interval and review the schedule. Run once in Automations to approve individual background steps. Windows without a stable account or a usable allowance may be unsuitable for unattended refresh. A threshold crossing can trigger a Windows notification.
* **Publish overview** replaces the service label, observation time, reported windows and threshold. **Publish activity** exposes a daily lookup over up to 365 reported days. Choose to refresh shared data separately. Disconnecting a source does not retract a prior publication. Withdraw it in Connections too.

See [usage coverage](providers.md). A Codex allowance does not establish a general ChatGPT message limit or a subscription renewal price. Never infer a provider invoice from locally observed activity.

## [Morning Brief](../apps/brief)

Start with any combination of calendar, tasks, mail or a document. Inspect meeting times, overlap flags, task dates and message previews. A local digest works without inference. **Summarize with AI** discloses what would leave the PC and the selected route. Read the resulting text before sharing. A summary can contain sensitive details even when its sources remain private.

Refreshing replaces today's edition. **Archive** shows up to 365 editions. **Schedule** lets you review the time, selected sources, optional AI processing, sharing and notification. Keep Lab in the tray and review required background permissions. A snapshot never becomes a live mailbox. Use a connected account for changing data. To change the schedule, remove it and create another.

The published agenda is a dataset of meeting titles and times plus task titles and due dates. The latest briefing is a query over a prepared summary. Neither requires permission for the dashboard to read the original account.

## [Document Intelligence](../apps/documents)

Import a supported file or review changes in one watched folder while the window is open. The folder view offers up to 1,000 supported files and up to 20 selections at once. Import saves a private copy of extracted text. Updating the same file replaces its index. Disconnecting the folder stops new reads. Remove unwanted imported documents separately.

* **Keywords** uses local full-text search. **Meaning** uses the chosen index. The included English model runs on this computer. Build an index for each document you want to search and use one model space for comparable results. Rankings can miss passages. Check the original.
* Each document has a local extract, detected facts and a comparison view. Inspect the text behind the facts. Image-only scans may have no extractable text. Unsupported or encrypted files need a readable copy.
* External processing is opt-in per window. Review the full-text, query or selected-passage transfer and route before requesting AI analysis, indexing or answers. Verify every citation before relying on an answer.
* Recent documents exposes selected metadata. The separate search action can reveal **all passages** in the published selection through repeated queries. Unchecking the box later does not withdraw earlier copies. Remove the action explicitly under Connections.

## [Personal Dashboard](../apps/dashboard)

**Sources** lists available datasets and actions. Known schemas get purpose-built views for usage, tasks, meetings, the latest edition and recent files. Tables and input forms cover other compatible publications. **Show CPU and memory** uses a local system reading. **Customize** controls widget order and visibility. Reopen to check persistence.

A refreshed view shows its source and lets you return to that app. Data reflects the latest publication, which can be older than the original service. Connecting to an action and running a parameterized query may require separate interaction. Readers need a new grant after revocation, provider replacement or an incompatible change. Choose **Reconnect** for a missing grant or **Remove view** for an obsolete one.

See [composition](data.md), [workflow approvals](automation.md) and [actual acceptance coverage](verification.md). For a clean start, quit the test host and keep its disposable profile separate from your regular library.

## Two programmable apps

**Library → Examples** includes [Developer Pulse](developer-pulse.md) and [Build Journal](../apps/journal). Both use [public SDK calls](programmable-apps.md). Choose **Create in Studio** to inspect and test a separate copy or **Install & open** to use an empty one. Start in practice mode for fictional data. No repository connects on install. Try following a completion in Build Journal with the Pulse window closed.
