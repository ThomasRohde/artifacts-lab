# Connect a service

Start in the app. A well-designed **Connect** button can ask Lab for an existing compatible source. With one available connection Lab can go straight to reviewing the operation. With several, choose the intended account. If an account is missing, Lab can offer an existing Google or GitHub sign-in where supported, a file import or **Other accounts**. An active sign-in alone never gives an app permission to read your information.

Use **Connections → Refresh** after changing a client sign-in. In **Services** inspect the account or snapshot, then return to the app. Check the trusted access prompt for the requesting app, profile, account and resource. **Allow once** is a useful first test. Remember just the operations you use regularly. Change or revoke access in **Permissions**. Background and interactive permissions are independent.

## What connects

These are implemented paths, with evidence for this build. A labelled account indicates a configured candidate. Only a successful operation establishes access to that specific resource. Availability can vary by credential, account, organization and model.

| Source in Personal | Supported operations | Evidence and limits |
| --- | --- | --- |
| Local snapshot | Calendar events, task lists, contact search, message search and read | Offline imports and changing accounts tested. Read-only copies. |
| Existing Google sign-in | Google Calendar events and Gmail search/read, within previously granted services | Live discovery of authorized services. Actual records tested with fixtures only. Uses [gogcli](https://github.com/openclaw/gogcli) in the supported Windows location. |
| Existing GitHub sign-in | Read repository issues through [GitHub CLI](https://cli.github.com/manual/gh_api) | Live identity and public repository read. Fixed GitHub.com host. No writes or credential export. |
| Microsoft 365 | [Calendar events](https://learn.microsoft.com/graph/api/user-list-calendarview) and create, mail search/read, [create draft](https://learn.microsoft.com/graph/api/user-post-messages) and [send](https://learn.microsoft.com/graph/api/user-sendmail), contact search, [To Do](https://learn.microsoft.com/graph/api/todo-list-lists) list/create | Microsoft Graph with an authorized delegated access token. Fixture-tested. Outlook desktop sign-in is separate. |
| Teams on Microsoft 365 | Read/filter [chat messages](https://learn.microsoft.com/graph/api/chat-list-messages) and [send to a chat](https://learn.microsoft.com/graph/api/chatmessage-post) | Needs a selected chat and eligible account. Fixture-tested. No tenant-wide search. |
| Google Workspace | Calendar read and [create](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert), Gmail [search](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list), read, [draft and send](https://developers.google.com/workspace/gmail/api/guides/sending), People contact search, Tasks list and [create](https://developers.google.com/workspace/tasks/reference/rest/v1/tasks/insert) | Separate authorized API access token. Fixture-tested. No Google Chat adapter. |
| GitHub API | [Read or create issues](https://docs.github.com/en/rest/issues/issues) for a selected repository | Explicit token and per-operation review. Controlled responses only. No live issue creation. |
| Public websites | Anonymous HTTPS GET for JSON, text and CSV | Restricted host and response checks. No browser cookies or authenticated sessions. |
| Custom service or device | Approved named operation with a typed result | Local connector and controlled device tests. An actual device needs an appropriate trusted connector and separate verification. |
| Media and embeddings | Optional dedicated OpenAI key. Local English indexing and Windows speech are separate. | See [AI routing and verification](providers.md). |

Work disables these Personal connections. Its machine policy can authorize specific built-in device readings. It cannot inherit a Personal sign-in.

### Use a sign-in you already have

* Choose **Use Google sign-in** if the existing Google client is detected. Lab looks for `gogcli\gog.exe` under Local AppData or Program Files, inspects authorized services and presents masked account labels. The adapter runs noninteractive structured reads with an explicitly chosen account. It cannot add scopes. A sign-in in a browser alone is insufficient.
* **Use GitHub sign-in** checks the GitHub CLI in the standard Program Files directories. Lab binds the authenticated account, checks it before and after each read, and asks for the repository. Copilot sign-in and GitHub issue access are independent.
* If an existing sign-in changes, the old route stops. Choose **Reconnect**, check the account and approve access again. A new snapshot is also a new connection. An old permission does not silently follow it.

### Import a calendar or organizer

Choose **Calendar, contacts & tasks → Import file**. Use an iCalendar export (`.ics`, including supported recurring events and tasks), a vCard file (`.vcf`) or a UTF-8 organizer snapshot (`.json`). Select a regular file in Documents. Lab saves a private copy under this profile. Importing never edits the original. Updates to the source file are not synchronized.

The input limit is 1.5 MB. At most sixteen snapshots are kept. Each list has a 2,500-entry limit with unique IDs. The iCalendar parser bounds recurrence expansion around the import date. Export a smaller date range for very long series. A minimal organizer example is below. For an exercise dated today use [the generated practice folder](applications.md).

```json
{
  "events": [
    { "id": "walk", "title": "Harbour walk", "start": "2026-12-28T09:30:00+01:00", "end": "2026-12-28T10:30:00+01:00" }
  ],
  "contacts": [{ "id": "editor", "name": "Studio editor", "email": "editor@example.org" }],
  "tasks": [{ "id": "cover", "title": "Review the cover", "done": false }],
  "messages": [
    { "id": "proof", "from": "Studio", "subject": "Proofs", "at": "2026-12-28T08:10:00+01:00", "preview": "Collect after lunch." }
  ]
}
```

See [the exact item schemas](../src/contracts/services.ts). Removing the snapshot in Connections prevents new reads through it. Records an app saved or published previously have separate retention.

### Advanced account options

Use only an authorized account with the minimum permissions for the work. **Advanced account options** accepts an existing Microsoft 365 or Google access token or a GitHub token. The host stores it with Windows protection under the selected purpose. Label it clearly without including secrets. Saving performs no network request. These are token adapters without an interactive OAuth registration or token renewal service. Replace expired credentials through Connections. If your organization disallows this method, use an approved export or leave it disconnected. Do not copy tokens from another application, logs or browser storage.

Cloud clients construct fixed HTTPS targets and reject redirects. An app receives typed results and opaque IDs. Use `lab.secrets.references` only for the appropriate contract. A saved label is user-supplied. Scope, remote policy, network access and token expiry can still block a request.

## Developer guidance

* Declare the relevant operations in the manifest, including `connections.connect` if the app offers setup. See the [calendar example](sdk.md#discover-a-service). A failed discovery is an opportunity to offer a connection, without repeatedly prompting on render.
* Keep calendar queries within 93 days. Use ISO dates and an explicit time zone for instants. Results are bounded, usually 20 by default with a maximum of 50. Search semantics vary across providers. Message search is distinct from reading a full message. Preserve the selected source for follow-up calls.
* Show the actual recipient, chat, repository, task list or calendar and the proposed change before requesting a write. Prefer a local draft. Saving a server-side draft already changes the remote mailbox. An acceptance response means the service accepted the request. Delivery can still fail. After a timeout check the destination before retrying.
* Public data uses `lab.web.json` or `text`. Review the exact host and path. A remembered grant covers GET requests across the approved hostname. Never include a secret in a URL. Ordinary DNS hostnames and public IPv4 destinations on standard HTTPS only. Private targets, literal addresses, redirects, custom headers, HTML and responses over 1 MB are rejected. Opening a web page in the signed-in browser is a different action.
* Use `lab.devices.list` and `lab.services.list` to offer named, reviewed actions. Use the user's selection with `devices.command` or `services.invoke`. Check the advertised input and output contracts, handle cancellation and show the result as data.

## Add a specialized operation

For someone managing an integration, **Connections → Custom connectors** accepts reviewed mappings from a supported Codex connection or a trusted local stdio MCP server. An ordinary calendar app never needs these controls.

1. Inspect the provider, account and effect. For a local program choose **Add server** and select a trusted Windows executable. Use only necessary, non-secret arguments. This runs code as your Windows user outside the guest sandbox. No generic remote URL or credential forwarding is offered.
2. Choose **Map action**, select the operation, give it an accurate user-facing name and describe all possible effects. Choose Services or Devices. Supply a closed JSON input object and an output type that the connector actually returns. Choose **Enable this action**.
3. On every invocation, review the target and arguments. Host validation checks the map, operation, provider identity where known, input and response. Registration does not certify the executable or make its claims trustworthy. A connector update can invalidate a mapping. Inspect it again before remapping.
4. Remove the mapping or disable the server to retire access. Mappings cannot impersonate trusted calendar, mail, payment or AI contracts. For native support of another provider, add a reviewed [first-party adapter](architecture.md#extend-a-capability).

## Recover without losing work

If the user is offline, show the last known reading with its time. Offer local work and an explicit refresh. On `SIGN_IN` renew the correct account. On `CHANGED` discard the pinned view and reconnect. On `POLICY` check the current profile. On `DENIED` review the precise action. On `QUOTA` wait for renewal or explicitly choose another eligible route. Do not reinterpret any of these as permission to use a different credential, account or profile.
