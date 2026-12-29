# Run work while a window is closed

Closing an app closes its renderer. Its approved automations can continue. Closing the Lab window leaves the profile in the tray. **Quit** from the tray stops that host, its windows and its automations. Nothing runs while Lab is fully exited. No Windows service is installed.

Named PC Access operations can take part in an approved workflow when the app and the operation both permit background use. They require a separate native approval. A foreground permission cannot authorize a schedule. Keep the workflow deadlines below in mind. See [PC Access](pc-access.md#background-and-gateway).

## Try it without sending anything

1. Install a background-capable app such as [Morning Brief](applications.md). Use the fictional editorial snapshot. Open **Schedule**, choose a time and leave external AI and optional publication off. Select **Schedule delivery**. Check the proposed steps before accepting.
2. Open **Automations**. Check the profile, trigger, source and next run. Use **Run now** while you are present. This really runs the recipe. A foreground permission does not cover background work.
3. In **Activity**, review each requested operation, profile and destination. Use one-time access for a trial. Remember an individual background step only if it should run unattended. A step that must ask every time cannot run autonomously.
4. Close the reading window. Keep this profile in the tray. Reopen Automations for progress, any waiting approval, attempts and duration. Reopen the app to inspect the saved edition.
5. **Pause** prevents future runs. Use **Stop** to interrupt a current run. Revoke a needed permission and verify the schedule pauses. Resolve the cause and **Resume** deliberately. Review the history before repeating any effect.

To author your own workflow choose **New automation**. Select the owner, a trigger, operations, input fields, conditions and limits, then **Save automation**. The builder only offers background-eligible capabilities declared or available privately to this app. A workflow you create in Lab remains under your control. Stop active work before editing. A changed definition needs new approvals.

## A small SDK example

Request `automations.schedule`, `system.resources.read` and `notifications.show`, set `background` to true and optionally constrain the recipe in `automations` with a named list of step IDs. The following example samples CPU load at a chosen time and suggests a review only if the reading is high. A single sample cannot diagnose a performance problem.

```ts
async function scheduleCheck() {
  return lab.automations.schedule({
    name: 'Morning check',
    trigger: { type: 'daily', at: '07:30', weekdays: true, missed: 'skip' },
    timeout: 90,
    budget: 4,
    meteredCalls: 0,
    steps: [
      { id: 'health', capability: 'system.resources.read', retries: 1 },
      {
        id: 'reminder',
        capability: 'notifications.show',
        when: { path: 'health.loadPercent', op: '>', value: 85 },
        input: { title: 'Morning check', body: 'CPU load is above 85%. Check running apps.' }
      }
    ]
  })
}
```

Call from an explicit action and catch `LabError`. Scheduling must be approved. The returned ID identifies the saved definition. Use `lab.automations.list`, `run`, `history`, `control` and `retry` as permitted. Use `lab.schedule.next` to preview a time and `lab.background.status` for current profile settings. See [the complete types](sdk-v2.d.ts) and [Morning Brief’s multi-step recipe](../apps/brief/app.tsx).

## Triggers

| Trigger | Behaviour |
| --- | --- |
| `manual`, `once` | Run on demand or specify a future timestamp with a time zone. |
| `daily`, `interval` | Local HH:mm, optionally weekdays, or whole minutes. Use `missed: 'skip'` to skip a due time more than one minute late. Otherwise the latest missed run can run once when the host resumes. No historical replay. |
| `open`, `startup` | Ordinary app opening or host startup. A navigation request from another app does not fire an opening workflow. |
| `login` | Requires **Start at Windows sign-in** when available for this installed profile. Opt in yourself. Test profiles do not register with Windows. |
| `resume`, `unlock` | Host receives a Windows wake or unlock event. These require the host to be running. |
| `event` | Same app and profile only. Use `lab.events.emit({name:'imported',key:'batch-42',data:{count:5}})`. Supply a stable, distinct key for each logical event. `lab.events.subscribe` provides an unsubscribe function for open views. |
| `file`, `folder`, `dataset` | Poll a scoped `files.read`, `files.list` or `datasets.read` as step one. Compare against the last successful observation. Polling can miss intervening changes. |
| `newData`, `threshold` | Begin with an unmetered read. Compare the selected `path` or a numeric crossing strictly above or below a threshold. Select a stable field so timestamps do not create false positives. |

Change detection needs at least two steps. The first is unconditional, cannot be optional and sets a baseline on its first scheduled read. Subsequent unchanged observations skip the remaining steps. Polling defaults to 15 minutes. A manual run can deliberately run the remaining steps regardless of the previous observation. A folder watch in a visible app is separate from polling.

## Build a bounded recipe

* Give each step a stable, unique ID. Use `when` and `unless` for conditional branches over previous results. The condition operators are `=`, `!=`, `<`, `>`, `<=`, `>=`, `contains` and `exists`. No script evaluation or unbounded loops.
* Use a reference in the input, for example `{"$ref":"agenda","fields":["title","start"],"limit":4,"default":[]}`. Paths can reference earlier steps, `run.date`, `run.tomorrow`, `run.at`, `run.id` or `event`. Array indexes are numeric path segments. Use `as: "text"` only when a text field requires it. Project the minimum information. A default is data, never another instruction.
* Fix accounts, routes, model, tools, recipients, site and repository destinations, instructions and schemas in the reviewed recipe. Calendar range boundaries can use run dates. A service response cannot choose another destination. The resolved inputs and outputs must pass the same contracts as interactive actions.
* Up to 16 steps, 48 attempts, ten minutes per run and five minutes per step. Defaults are 32 attempts, five minutes per run and two minutes per step. Cumulative result data has a five-million-character budget. Use a smaller budget where possible. One profile can have 100 workflows, each app 24, with at most eight active at once.
* `meteredCalls` allows zero to three charged dispatches per run, default zero. This counts calls, not money. Price, destination, policy and permission checks still apply. Use `confirm: true` for a mandatory checkpoint. YOLO never authorizes background steps.
* Only free reads can be optional or automatically retry, with up to three retries and increasing delays on timeout, offline or transient failure. Denial, revocation and policy violations cannot be stepped around. Loss of an approved dependency stops further dispatch.

## Interruption and duplicate prevention

Lab records a durable receipt and the next due time before execution. It records dispatch before a paid or effectful step runs. The latest 300 execution records per app are retained after pruning. Duplicate receipts are pruned on a 90-day horizon. History records step status, attempts, duration and a recovery issue. It does not preserve the provider's raw result as a run log. A recipe that explicitly saves content still creates application data.

A crash leaves unfinished work **Interrupted** and paused on restart. A failed, cancelled or interrupted run can be retried once only with the same definition, before any unsafe dispatch and outside event replay. After possible dispatch, confirm the outcome at the destination before starting a fresh run. Cancelling cannot recall an accepted email, payment or other external action. A remote system can still process a request after a timeout.

If a run appears stuck, check the owning profile's **Activity**, credentials, grant, connection, workflow budget, installed app version and tray status. Reopen the provider only if it needs to refresh published data. Retire an obsolete schedule in **Settings → Previous schedules**. Confirm removal there. Lab leaves paused schedules alone. [Interruption tests](../tests/recovery.mjs) cover loss of the host on both sides of the dispatch boundary.
