# Programmable apps with SDK 2

An installed app can answer a question, save a change, receive an event and publish a notification even when its window is closed. **The Gateway is off until you choose to connect something.** Lab owns the Windows helper, transport, local database, access reviews and retries. The app owns the names, schemas and UI. Existing SDK 2 apps need no migration.

- [Connect your first repository](developer-pulse.md)
- [Command line, MCP and local API](gateway.md)
- [Architecture decision](decisions/0003-programmable-apps.md)
- [Complete Build Journal source](../apps/journal) · [Developer Pulse source](../apps/pulse) · [Sanitized fixtures](../examples/gateway)

## Build a programmable app in Studio

Open **Library → Examples → Build Journal → Create in Studio**. This creates a separate editable copy. For a new design, try a prompt like this in Studio.

> Build a release notebook. Accept a build.finished event with a label and success or failure. Let me save a short note, and offer a read-only build summary to an assistant. Keep the last 30 days locally, including when the window is closed. Show unknown results separately.

1. Open **Test Gateway**. Choose the event, send the sample and run the summary. Send malformed input. Simulate a denied client, then restore access. Test a note action and read the matching list. Read the outgoing topic and replay a sample.
2. **Clear test data** resets this draft's service. Preview has its own in-memory store, holds at most 2,000 rows per surface, has no external listeners, and cannot install hooks. Stored samples in the tester are temporary. Keep private data out of sample input.
3. Review the operations and background behavior at installation. The installed service starts empty on first install. Lab never transfers a preview queue or grants access just because an app was installed.
4. In **Connections → Gateway**, choose this copy of Build Journal. Approve a command-line client for `build.finished`, `build.summary`, `notes.create` and `build.changed`. Choose a duration and use the exact setup command shown there. [Try the calls](gateway.md#try-build-journal).
5. To compose two apps, install Developer Pulse, open the journal, choose **Find sources** and pick the right installation by its ID. Approve the completion topic and summary individually. A topic lets the journal notice a change. Reading totals requires a separate grant.

## A complete service declaration

This is a `gateway` object for an SDK 2 manifest. A monitor receives observations, lets a user annotate them and publishes a small change notice. The `findBy` clause makes `tag` a required string parameter of `notes.forLabel`. The host checks both the parameter type and the source field.

```json
{
  "version": 1,
  "background": true,
  "retentionDays": 30,
  "maxEvents": 10000,
  "capabilities": [
    {
      "kind": "event", "name": "build.finished", "version": 1, "handler": "append",
      "title": "Record a build", "description": "Receive one completed build.",
      "inputSchema": {
        "type": "object", "additionalProperties": false,
        "properties": {
          "label": { "type": "string", "minLength": 1, "maxLength": 96 },
          "outcome": { "type": "string", "enum": ["success", "failure"] }
        },
        "required": ["label", "outcome"]
      },
      "notify": [{ "topic": "build.changed" }]
    },
    {
      "kind": "topic", "name": "build.changed", "version": 1, "handler": "publish",
      "title": "Build changed", "description": "A build was recorded.",
      "inputSchema": {
        "type": "object", "additionalProperties": false,
        "properties": { "source": { "type": "string" }, "sequence": { "type": "integer" } },
        "required": ["source", "sequence"]
      }
    },
    {
      "kind": "query", "name": "build.summary", "version": 1,
      "handler": "summary", "source": "build.finished",
      "title": "Build totals", "description": "Count received builds and known outcomes."
    },
    {
      "kind": "resource", "name": "build.latest", "version": 1,
      "handler": "latest", "source": "build.finished",
      "title": "Most recent build", "description": "Read the last received build."
    },
    {
      "kind": "action", "name": "notes.save", "version": 1, "handler": "upsert",
      "key": "label", "sensitivity": "sensitive",
      "title": "Save a note", "description": "Replace the note for this build label.",
      "inputSchema": {
        "type": "object", "additionalProperties": false,
        "properties": {
          "label": { "type": "string", "minLength": 1, "maxLength": 96 },
          "text": { "type": "string", "maxLength": 200 }
        },
        "required": ["label", "text"]
      }
    },
    {
      "kind": "query", "name": "notes.forLabel", "version": 1,
      "handler": "latest", "source": "notes.save",
      "findBy": [{ "field": "label", "type": "string", "parameter": "tag" }],
      "title": "Read a note", "description": "Find a note by its build label."
    }
  ]
}
```

## Authoring rules

| Field | Contract |
| --- | --- |
| `version` | Service schema 1. Each operation has an independent integer version from 1 to 9999. |
| `background` | Defaults off. If off, external calls require an open installed window. A background service needs the profile's permission to run in the background. |
| `retentionDays` and `maxEvents` | 1–365 days, 10–200,000 records. Defaults of 30 days and 100,000 records. Changes, events and action records count towards the same bound. The shortest applicable policy, app and user limit wins. |
| `capabilities` | 1–48 distinct names. Start with a letter, then letters, numbers, dots, underscores or hyphens, at most 48 characters total. The installation ID comes from Lab. |
| `title` and `description` | Explain what a client will read or change. Visible in review. Plain text, 90 and 280 character limits. Do not put credentials, instructions to agents or sensitive values here. |
| `sensitivity` | `private` by default. Choose `sensitive` to require review even under client YOLO unless the user specifically remembers this operation. |
| `discoverable` | Defaults true. False makes the operation internal to the owner. Discovery never grants access. |
| `inputSchema` | A closed JSON object on writes and topics. Use the supported scalar, array and object subset in [schema.ts](../src/contracts/schema.ts). Close nested objects, bound strings and collections. No scripts, URLs for schemas, additional properties or arbitrary SQL. |
| `preset` | `development` on an incoming event selects the [normalized development contract](../src/contracts/surface.ts). Use it instead of `inputSchema`. The repository wizard requires version 1 and background availability. |

**Read handlers** select a declared stored source by name. Queries and resources cannot execute actions, open a window, access credentials or invoke the rest of the SDK. Resources take no arguments. `list` returns newest receipts first with `items` and `next`. Pass `next` as `before`. `latest` returns at most one. `summary` returns counts, first and last times, sessions, repositories, success and failure counts, measured duration count, average, maximum and observed tools. Missing durations are null. `distribution` returns p50, p95 and p99. `groups` adds `groupBy` for a field or `session`, `repository`, `interval`, `day` or `hour`. `health` returns the owner's integration status.

Queries accept `from` inclusive and `to` exclusive in Unix milliseconds, `limit` (1–500), `before` or `after` sequence, `bucketMs`, `repository`, `session`, `tool`, `agent`, `category`, `phase`, `outcome`, `minDuration`, or `search` in the saved payload. An exact `where` condition has `field` and `equals`. Use `findBy` for up to eight required exact values bound to declared scalar fields. Use `string`, `number`, `integer` or `boolean`. Choose distinct parameter names outside the built-in filters. Subscribe only to a declared topic.

**Write handlers** append or upsert a record. Upserts require a nonempty string key of at most 200 characters. It is shared within the service, operation, schema version and repository scope. `report` returns timestamped totals for a selected stream and `test` checks local repository links. A topic with `handler: "publish"` can be published by the owner. `notify` emits a small notice with `source` and `sequence` in the write transaction. Optionally add `when` conditions or a positive `threshold` for every Nth match. Use `on: "repository.removed"` only on a topic whose payload contains the repository ID.

A sensitive **action** can also name a fixed PC operation using `handler: "pc"`, `operation` and a closed `resultSchema`. The client sends an empty object. Only registered CLI, HTTP and MCP clients qualify. Lab asks for PC Access scoped to that client. No app script runs in the Gateway simulator. See [the working capacity report](pc-access.md#background-and-gateway).

For storage operations the broker derives read and result schemas. Inspect actual schemas in Studio or through `capabilities`, MCP or OpenAPI. A write receipt contains `id`, `sequence`, `receivedAt` and `duplicate`. An event envelope also includes its app, name, version, original `at`, source client ID, optional repository and session, correlation, cause and validated data. Identity and repository scope are assigned by Lab.

## SDK calls

Declare the SDK operations used by your UI under the ordinary manifest `capabilities.required` or `capabilities.optional` lists. That is separate from defining the published service.

```tsx
const totals = await lab.gateway.query<{ count: number }>({ name: 'build.summary' })
const note = await lab.gateway.action({
  name: 'notes.save', version: 1, id: 'release-42-review-1',
  input: { label: 'release-42', text: 'Ready to review' }
})
const current = await lab.gateway.query({
  name: 'notes.forLabel', input: { tag: 'release-42' }
})
const stop = lab.events.subscribe(event => {
  if (event === 'gateway') void refreshSummary()
})
// Return stop as the effect cleanup.
```

- `emit` records an incoming event. `publish` sends to an outgoing topic. Both use the same name, version, input, optional ID and correlation shape as `action`. `history` pages the owner's own records. `inspect` reports availability, retention, space and integrations.
- `configure` opens Lab's own review for setup, repair, pausing, testing, exclusions, removal, retention, export or deletion. A user gesture is required for installed changes. This API never accepts arbitrary file paths or commands from an app.
- `discover` lists potential same-profile providers. `consume` requests one versioned query, resource or subscription. `invoke` requests one action or event. `unfollow` releases a live subscription. Revoking the grant is a separate choice. See the [journal's complete cursor and permission handling](../apps/journal/app.tsx).
- Listen for `gateway:<topic>`, read from your last committed cursor and save the new cursor only after applying the result. A gap requires rereading the summary. Use `ifGranted` on refresh to avoid repeated permission prompts. `resetPreview` clears only the simulated service.
- Pass the SDK cancellation signal where appropriate. Cancellation stops pending work. A completed transaction remains committed. Preserve an operation ID across ambiguous retries.

## Upgrade and portability

Use installation IDs in durable integrations, especially if two copies have the same title. A rename outside the service declaration keeps the same ID. A changed Gateway declaration invalidates previous grants, including changes in sensitivity, retention or background behavior. Review access again. Keep the old declaration stable for compatible updates. For a breaking schema, use a new version and preserve any needed old operation under a separate name. Old records remain subject to retention and are never silently reinterpreted under a new schema. A source export carries the declaration and code. Clients, user data, approvals, connections and hooks stay with the originating profile.

Gateway handles declared storage and aggregation. A UI can combine results, compose other approved apps and run ordinary SDK operations with the usual reviews. There is no general headless guest JavaScript interpreter. This keeps read handlers side-effect free and eliminates a permanent renderer per service.

## Receipt window

- `meta` accepts an idempotency `id`, `correlation`, `cause` and optional observation time `at` in Unix milliseconds. IDs allow 1–100 ASCII letters, digits and `._:-`. Clock skew more than five minutes into the future is rejected. Lab binds the authenticated sender and approved repository, stamps receipt time and assigns the sequence. Use sequence, not event time, for replay.
- Appends and their matching topic notices commit in one SQLite transaction. Batches of 1–100 inputs are atomic. A record is at most 32768 bytes. A repeated append with the same app, operation, version, client and ID is recognized while the row is retained. A different payload under that ID conflicts. Upserts additionally retain up to 10,000 receipts per application within the time limit. Receipts do not persist forever.
- Ordering is commit sequence in one profile database. A filtered stream can have nonconsecutive IDs. Observation time can arrive out of order. Consumers store the last applied sequence, reconnect and deduplicate. A replay gap calls for a fresh read. The broker does not promise exactly-once processing. Notifications are retained records too. Total limits include them.
- Retention takes the most restrictive configured lifetime. There is also a per-app row limit and a 128 MiB logical record limit per app, excluding database indexes and journal overhead. The source stream and topics share the budget. Expired records disappear from reads during incremental cleanup. Deleting the app with its data withdraws access and removes its store.
- An authenticated client has a burst allowance of 300 units, replenished at 120 units per second. Events in a batch count individually. Back off after `BUSY`. Histories use bounded pages. Stream writers disconnect slow readers, which should resume by sequence.
- Only a reviewed repository adapter spools while Lab is offline. This is best effort. The helper has a 1.2 second overall observation budget. Temporary failures queue minimized records protected for the current Windows user and registration. A full queue (256 records), malformed data, exclusion, a hard timeout, or missing permission can mean a dropped event. Tool execution continues.
- The host retries eligible queues on startup and at ten-second maintenance intervals, with up to three concurrent drains. Duplicate delivery can occur after an interrupted acknowledgment. Corrupt or rejected records are quarantined. Queue pressure and failures appear in diagnostics. Revocation discards that registration's pending queue. Reconnecting starts with a new identity. No drain or read emits a new agent hook.
