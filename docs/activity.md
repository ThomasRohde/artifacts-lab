# Activity and notifications

Open **Activity** to see what requires a decision. A number in the navigation rail counts current issues and approvals for this profile. The tray uses the same list. Selecting a warning on an app tile, in its title bar or in a Windows alert opens that issue. Selecting the icon itself still starts the app.

## What to do with a warning

* **Review** shows the trusted permission request. Check the app, profile, effect and cost. Only an explicit response can grant access. A dismissed Windows alert leaves the decision pending.
* **Mark as seen** keeps the issue in the count while acknowledging that you have read it. Lab withdraws its alert. The issue stays visible until you fix or dismiss it.
* **Dismiss** removes an issue from current attention. Open **Diagnostics** and choose **Restore** on the matching event to bring a dismissed issue back while it remains relevant. Dismissing an issue leaves the underlying permission, job, data and event unchanged.
* **Review request** takes you to the original Studio conversation. Lab can restore a failed prompt into an empty composer. You decide whether to send it. **Review queue** opens the affected session with the queue paused. **Review run** opens the automation with its recorded steps. Review any possible external effect before retrying.
* **Open app**, **Connections**, **Permissions** and **Open settings** take you to the place where you can fix the problem. A successful operation clears the corresponding failure. Different apps, profiles, workflows, operations and resource bindings have separate lifetimes.

**Running now** shows sustained activity. Stop signals cancellation to the owner. It cannot undo work already accepted by another service. A cancelled read alone never demands action. A failed scheduled run that pauses its automation does. A successful manual run can clear the failure while leaving the schedule paused. Use **Resume** in Automations when you want it to run unattended again.

Retire a previous-generation schedule from **Settings → Previous schedules**. Confirm **Remove permanently** only for the schedule you want to delete. Lab never resumes those schedules on update.

## Find an event

**Overview** starts with ten recent events per page. **Background activity** groups repeated operations by their owner, operation, resource and result. Expand a row to inspect individual checks. **Show more**, **Next** and **Previous** keep each list compact. Search event labels or an app name, then narrow by app, type, outcome or local date. Filters apply to history. An approval always stays visible in the overview. **Reset** clears all filters.

**Diagnostics** provides twenty individual events per page. The copy button includes the time, category, host description, outcome and relevant operation or error code. It omits app and account names, arguments, file paths, messages, credentials and exception text. The clipboard button follows profile policy. For Studio prompts and the original conversation, use Studio. For step details, use Automations.

## When Lab sends an alert

Enable **Settings → Windows notifications** to receive new alerts and permitted app notifications. Windows controls actual delivery. Installed Personal uses the Lab registration. Portable sessions use the matching tray. In the browser, check Activity in the Library. Alerts open the profile where they originated. Old events never replay as a backlog. Lab coalesces simultaneous issues and limits its issue alerts to three a minute, at least five seconds apart. All current issues remain available in Activity.

Routine monitoring uses the app’s next authorized check. Three consecutive transient misses, each within ten minutes of the previous one, raise a warning. A successful check resets the streak. A background probe without an existing grant never opens a prompt. Lab does not automatically retry writes, requests with a cost or previously dispatched effects. Automation retries still follow the recipe’s safe-read rules.

## Local history and limits

Lab indexes only trusted descriptions for Activity. Old entries with an exact cancellation code are neutral. Errors from an earlier installation and previous schedules stay in history. If a historical entry did not identify a resource, Lab keeps it separate from new resource-specific successes.

The journal has a rolling 90-day window. Pruning runs on startup and after batches of 128 events. It retains up to 12,000 routine events, 6,000 other events and 4,000 access or security records in separate pools. Current issues survive journal pruning. Excess resource-specific failures share an additional review item after 48 individual issues of that kind in one app. The original failures are still searchable within the history limits. Recent inactive incident state has a separate 4,096-row limit. This policy is independent of installed app data, version backups, saved permissions and Studio conversations.

Apps can also [report a local problem](sdk.md#reporting-an-issue) using one of four approved reasons. Only the owning app can close its report through the SDK. It has no access to Lab’s trusted approvals or other applications’ incidents.

## Gateway activity

Routine events are summarized per installed service. A burst of observations updates the existing aggregate. The long-term event timeline belongs to the app. A failed endpoint, a backed-up queue or inaccessible repository appears with a link to the affected service in **Connections → Gateway**. Dismissing an issue suppresses the same open condition. Recovery clears it. A later recurrence can raise a new issue.

Use **Delivery and diagnostics** for call times, totals, duplicates, failed deliveries, discard counts, connected clients, retained bytes and a bounded audit. Opening a chart does not trigger a new repository observation.
