# SDK v2 by capability

Generated from the same contracts used by Studio. To refresh, run `npm run docs`.

Use the [developer guide](sdk.md) for a working app, [PC Access](pc-access.md) for native Windows operations and the [TypeScript file](sdk-v2.d.ts) for every argument, result, callback and UI prop. The [machine-readable catalogue](catalog.json) gives exact bounds, examples, errors, service requirements and simulation settings. The [component gallery](components.md) has complete TSX examples.

Each operation has its own contract revision. For example, revision 1 of an operation can run on SDK v2. Use the contract ID in your manifest and the method after `lab.` in your code. Entries marked automatic can still be restricted by profile, resource, route or execution mode. Background eligibility means the host can use this step after a separate review.

Examples show input shape. Use real IDs from discovery, current dates and handles you obtained through a picker. Replace example destinations. Some examples send data, spend money or change state if used in an installed app. Start in Explorer simulation. Check live availability and billing before you proceed.

## Index

- [Intelligence](#intelligence) (18)
- [Productivity](#productivity) (11)
- [Files and documents](#files-and-documents) (11)
- [This computer](#this-computer) (29)
- [Online services](#online-services) (6)
- [Connected devices](#connected-devices) (3)
- [Application data](#application-data) (25)
- [My applications](#my-applications) (31)
- [Automation](#automation) (9)
- [Errors and recovery](#errors-and-recovery)

## Intelligence

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Usage sources](#labaiusagesources) | `lab.ai.usage.sources` | App scope | read | none |
| [Read current allowance](#labaiusagecurrent) | `lab.ai.usage.current` | Review | read | none |
| [Read usage activity](#labaiusagehistory) | `lab.ai.usage.history` | Review | read | none |
| [Runtime models](#labaimodelslist) | `lab.ai.models.list` | App scope | read | none |
| [Generate text](#labaigenerate) | `lab.ai.generate` | Review | transfer | route |
| [Summarize content](#labaisummarize) | `lab.ai.summarize` | Review | transfer | route |
| [Generate a structured result](#labaistructured) | `lab.ai.structured` | Review | transfer | route |
| [Extract fields](#labaiextract) | `lab.ai.extract` | Review | transfer | route |
| [Classify content](#labaiclassify) | `lab.ai.classify` | Review | transfer | route |
| [Understand images](#labaivisionanalyze) | `lab.ai.vision.analyze` | Review | transfer | route |
| [Create an image](#labaiimagesgenerate) | `lab.ai.images.generate` | Review | transfer | metered |
| [Edit an image](#labaiimagesedit) | `lab.ai.images.edit` | Review | transfer | metered |
| [Read text aloud](#labaiaudiosynthesize) | `lab.ai.audio.synthesize` | App scope | local | none |
| [Transcribe speech](#labaiaudiotranscribe) | `lab.ai.audio.transcribe` | Review | transfer | metered |
| [Create embeddings](#labaiembeddingscreate) | `lab.ai.embeddings.create` | Review | transfer | route |
| [Run a managed task](#labaitasksstart) | `lab.ai.tasks.start` | Review | transfer | route |
| [Task activity](#labaitaskshistory) | `lab.ai.tasks.history` | App scope | read | none |
| [Stop a task](#labaitaskscancel) | `lab.ai.tasks.cancel` | App scope | local | none |

### lab.ai.usage.sources

**Usage sources** · `ai.usage.sources` revision 1 · Automatic in app scope

Discover supported allowance and activity readings. No prompts or credentials.

```ts
await lab.ai.usage.sources()
```

- Offline option · Background eligible
- ChatGPT, Claude Code (plan only), GitHub Copilot, Antigravity, Lab activity · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.ai.usage.current

**Read current allowance** · `ai.usage.read` revision 1 · Declare in the manifest

Read simultaneous allowance windows, reset times and reported plan details. No inference.

```ts
await lab.ai.usage.current({ source: 'sample-usage' })
```

- No offline guarantee · Background eligible · Managed task input
- ChatGPT, Claude Code (plan only), GitHub Copilot, Antigravity · Current signed-in account or local history
- Review · Selected allowance and account · account data
- Simulated unless explicitly reviewed · One simultaneous read per source and operation. Allow two seconds between refreshes.

### lab.ai.usage.history

**Read usage activity** · `ai.usage.history` revision 1 · Declare in the manifest

Daily activity by source. Missing values stay unknown. A client estimate in USD is separate from reported cost. Never add overlapping sources.

```ts
await lab.ai.usage.history({ source: 'sample-usage', period: '30d' })
```

- No offline guarantee · Background eligible · Managed task input
- ChatGPT, Lab activity · Current signed-in account or local history
- Review · Selected allowance and account · account data
- Simulated unless explicitly reviewed · One simultaneous read per source and operation. Allow two seconds between refreshes.

### lab.ai.models.list

**Runtime models** · `ai.models.list` revision 1 · Automatic in app scope

Inspect selected, available and unverified routes with billing, supported operations and profile. Lab controls route changes.

```ts
await lab.ai.models.list()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.ai.generate

**Generate text** · `ai.text.generate` revision 1 · Declare in the manifest

Generate or transform text. Pass task, instructions and separate input data. Supply onDelta for partial text.

```ts
await lab.ai.generate({
  input: 'Confirm speakers for the 10:30 planning session.',
  task: 'summarize',
})
```

- No offline guarantee · Streaming · Background eligible
- Codex with ChatGPT, GitHub Copilot with an OpenAI API key · Selected runtime account
- Review · Selected runtime, identity and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · 80,000 input characters, up to 3 images. Two active requests per app. No automatic retries or substitutions.

### lab.ai.summarize

**Summarize content** · `ai.text.summarize` revision 1 · Declare in the manifest

Summarize a document or structured input with optional instructions for length and style.

```ts
await lab.ai.summarize({ input: 'Confirm speakers for the 10:30 planning session.' })
```

- No offline guarantee · Streaming · Background eligible
- Codex with ChatGPT, GitHub Copilot with an OpenAI API key · Selected runtime account
- Review · Selected runtime, identity and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · 80,000 input characters, up to 3 images. Two active requests per app. No automatic retries or substitutions.

### lab.ai.structured

**Generate a structured result** · `ai.structured.generate` revision 1 · Declare in the manifest

Return only validated JSON matching a bounded schema. Invalid output fails without another request.

```ts
await lab.ai.structured({
  input: 'Confirm speakers for the 10:30 planning session.',
  schema: {
    type: 'object',
    properties: { title: { type: 'string' } },
    required: ['title'],
    additionalProperties: false,
  },
})
```

- No offline guarantee · Background eligible
- Codex with ChatGPT, GitHub Copilot with an OpenAI API key · Selected runtime account
- Review · Selected runtime, identity and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · 80,000 input characters, up to 3 images. Two active requests per app. No automatic retries or substitutions.

### lab.ai.extract

**Extract fields** · `ai.structured.extract` revision 1 · Declare in the manifest

Extract supported fields from text or an extracted document. Missing information stays absent.

```ts
await lab.ai.extract({
  input: 'Confirm speakers for the 10:30 planning session.',
  schema: {
    type: 'object',
    properties: { title: { type: 'string' } },
    required: ['title'],
    additionalProperties: false,
  },
})
```

- No offline guarantee · Background eligible
- Codex with ChatGPT, GitHub Copilot with an OpenAI API key · Selected runtime account
- Review · Selected runtime, identity and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · 80,000 input characters, up to 3 images. Two active requests per app. No automatic retries or substitutions.

### lab.ai.classify

**Classify content** · `ai.text.classify` revision 1 · Declare in the manifest

Select one of your labels. The host checks membership before returning the result.

```ts
await lab.ai.classify({
  input: 'Confirm speakers for the 10:30 planning session.',
  labels: ['Work', 'Personal'],
})
```

- No offline guarantee · Background eligible
- Codex with ChatGPT, GitHub Copilot with an OpenAI API key · Selected runtime account
- Review · Selected runtime, identity and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · 80,000 input characters, up to 3 images. Two active requests per app. No automatic retries or substitutions.

### lab.ai.vision.analyze

**Understand images** · `ai.vision.analyze` revision 1 · Declare in the manifest

Ask a question about PNG or JPEG images using an eligible image-capable runtime.

```ts
await lab.ai.vision.analyze({
  images: [
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg==',
  ],
  instructions: 'Describe this image.',
})
```

- No offline guarantee · Streaming · Foreground only
- Codex with image input · Selected runtime account
- Review · Selected runtime, identity and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · 80,000 input characters, up to 3 images. Two active requests per app. No automatic retries or substitutions.

### lab.ai.images.generate

**Create an image** · `ai.images.generate` revision 1 · Declare in the manifest

Create one square image on the separately selected API route.

```ts
await lab.ai.images.generate({ prompt: 'A small ceramic cup' })
```

- No offline guarantee · Foreground only · Personal only
- OpenAI API · Separate OpenAI API connection
- Review · Selected API connection and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · One result per media request. Up to 32 short passages per embedding batch. No automatic retry.

### lab.ai.images.edit

**Edit an image** · `ai.images.edit` revision 1 · Declare in the manifest

Send one PNG or JPEG with editing instructions. Returns a new image and leaves the original intact.

```ts
await lab.ai.images.edit({
  image:
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg==',
  prompt: 'Add a blue backdrop.',
})
```

- No offline guarantee · Foreground only · Personal only
- OpenAI API · Separate OpenAI API connection
- Review · Selected API connection and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · One result per media request. Up to 32 short passages per embedding batch. No automatic retry.

### lab.ai.audio.synthesize

**Read text aloud** · `ai.audio.synthesize` revision 1 · Automatic in app scope

Render a short passage as WAV on this PC using the Windows default speech voice. No microphone or external service.

```ts
await lab.ai.audio.synthesize({ text: 'Your briefing is ready.' })
```

- Offline option · Foreground only
- Windows speech · Local profile
- App scope · This app · private data
- Isolated app state · 640 characters, up to 3 MB of audio.

### lab.ai.audio.transcribe

**Transcribe speech** · `ai.audio.transcribe` revision 1 · Declare in the manifest

Transcribe a short MP3, WAV or WebM recording. Microphone access stays off.

```ts
await lab.ai.audio.transcribe({ audio: 'data:audio/wav;base64,UklGRg==' })
```

- No offline guarantee · Foreground only · Personal only
- OpenAI API · Separate OpenAI API connection
- Review · Selected API connection and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · One result per media request. Up to 32 short passages per embedding batch. No automatic retry.

### lab.ai.embeddings.create

**Create embeddings** · `ai.embeddings.create` revision 1 · Declare in the manifest

Create vectors locally by default. Choose a metered route explicitly for external embeddings. Compare only vectors from the same space.

```ts
await lab.ai.embeddings.create({ texts: ['Project plan'] })
```

- Offline option · Background eligible · Personal only
- This PC · Potion Base 8M, OpenAI API · None locally. Separate key for API processing.
- Review · Local English model or selected API model · sensitive data
- Simulated unless explicitly reviewed · Up to 32 passages of 12,000 characters per local batch. One API request per approved external batch.

### lab.ai.tasks.start

**Run a managed task** · `ai.tasks.start` revision 1 · Declare in the manifest

Collect up to six explicitly scoped readings, then synthesize a validated result. Optional draft and review use two requests. No delegated writes or unreviewed tools.

```ts
await lab.ai.tasks.start({
  objective: 'Prepare a meeting brief.',
  inputs: ['Confirm speakers for the 10:30 planning session.'],
  output: {
    type: 'object',
    properties: { title: { type: 'string' } },
    required: ['title'],
    additionalProperties: false,
  },
})
```

- No offline guarantee · Streaming · Foreground only
- Codex with ChatGPT, GitHub Copilot with an OpenAI API key · Selected runtime account
- Review · Selected runtime, identity and model · sensitive data · Policy `externalAI`
- Simulated unless explicitly reviewed · 80,000 input characters, up to 3 images. Two active requests per app. No automatic retries or substitutions.

### lab.ai.tasks.history

**Task activity** · `ai.tasks.history` revision 1 · Automatic in app scope

Inspect task progress, capability requests and completion without private reasoning, prompts or raw service results.

```ts
await lab.ai.tasks.history({ limit: 10 })
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.ai.tasks.cancel

**Stop a task** · `ai.tasks.cancel` revision 1 · Automatic in app scope

Cancel an active task belonging to this app. A request already sent may still count.

```ts
await lab.ai.tasks.cancel({ id: 'sample-run' })
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

## Productivity

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Read calendar events](#labcalendarevents) | `lab.calendar.events` | Review | read | none |
| [Add a calendar event](#labcalendarcreate) | `lab.calendar.create` | Review | external | none |
| [Find email](#labmailsearch) | `lab.mail.search` | Review | read | none |
| [Read a message](#labmailread) | `lab.mail.read` | Review | read | none |
| [Save an email draft](#labmaildraft) | `lab.mail.draft` | Review | external | none |
| [Send email](#labmailsend) | `lab.mail.send` | Review | external | none |
| [Find contacts](#labcontactssearch) | `lab.contacts.search` | Review | read | none |
| [Read tasks](#labtaskslist) | `lab.tasks.list` | Review | read | none |
| [Create a task](#labtaskscreate) | `lab.tasks.create` | Review | external | none |
| [Find team messages](#labmessagessearch) | `lab.messages.search` | Review | read | none |
| [Send a team message](#labmessagessend) | `lab.messages.send` | Review | external | none |

### lab.calendar.events

**Read calendar events** · `calendar.events.read` revision 1 · Declare in the manifest

Get events within a time range on one calendar. Supply an ISO date or timestamp. Results use ISO timestamps.

```ts
await lab.calendar.events({ from: '2026-12-28T00:00:00Z', to: '2026-12-28T23:59:59Z' })
```

- Local snapshots work offline · Background eligible · Managed task input · Personal only
- Microsoft 365, Google Workspace, Local snapshot, Google CLI · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · Up to 50 items, a date range of up to 93 days, and one selected source.

### lab.calendar.create

**Add a calendar event** · `calendar.events.create` revision 1 · Declare in the manifest

Create an event on one selected calendar, without invitations. Review the time and location first.

```ts
await lab.calendar.create({
  title: 'Focus time',
  start: '2026-12-28T09:30:00Z',
  end: '2026-12-28T10:00:00Z',
})
```

- No offline guarantee · Foreground only · Personal only
- Microsoft 365, Google Workspace · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · One confirmed change. The host never automatically retries writes.

### lab.mail.search

**Find email** · `mail.messages.search` revision 1 · Declare in the manifest

Search messages, returning senders, dates, subject lines and short excerpts. Open a message to request its full text.

```ts
await lab.mail.search({ query: 'workshop', limit: 10 })
```

- Local snapshots work offline · Background eligible · Managed task input · Personal only
- Microsoft 365, Google Workspace, Local snapshot, Google CLI · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · Up to 50 items, a date range of up to 93 days, and one selected source.

### lab.mail.read

**Read a message** · `mail.messages.read` revision 1 · Declare in the manifest

Read the text of one authorized message. Attachments are excluded.

```ts
await lab.mail.read({ id: 'mail' })
```

- Local snapshots work offline · Background eligible · Managed task input · Personal only
- Microsoft 365, Google Workspace, Local snapshot, Google CLI · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · Up to 50 items, a date range of up to 93 days, and one selected source.

### lab.mail.draft

**Save an email draft** · `mail.drafts.create` revision 1 · Declare in the manifest

Save a draft to the selected mailbox. This does not send the message.

```ts
await lab.mail.draft({
  to: ['reader@example.org'],
  subject: 'Workshop',
  body: 'Please review the attached agenda.',
})
```

- No offline guarantee · Foreground only · Personal only
- Microsoft 365, Google Workspace · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · One confirmed change. The host never automatically retries writes.

### lab.mail.send

**Send email** · `mail.messages.send` revision 1 · Declare in the manifest

Send plain text to the exact addresses after reviewing the recipients, subject and content.

```ts
await lab.mail.send({
  to: ['reader@example.org'],
  subject: 'Workshop',
  body: 'Please review the attached agenda.',
})
```

- No offline guarantee · Foreground only · Personal only
- Microsoft 365, Google Workspace · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · One confirmed change. The host never automatically retries writes.

### lab.contacts.search

**Find contacts** · `contacts.search` revision 1 · Declare in the manifest

Look up names and contact details in one address book.

```ts
await lab.contacts.search({ query: 'Alex' })
```

- Local snapshots work offline · Background eligible · Managed task input · Personal only
- Microsoft 365, Google Workspace, Local snapshot · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · Up to 50 items, a date range of up to 93 days, and one selected source.

### lab.tasks.list

**Read tasks** · `tasks.list` revision 1 · Declare in the manifest

List tasks from one task list. Default is open items.

```ts
await lab.tasks.list({ limit: 10 })
```

- Local snapshots work offline · Background eligible · Managed task input · Personal only
- Microsoft 365, Google Workspace, Local snapshot · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · Up to 50 items, a date range of up to 93 days, and one selected source.

### lab.tasks.create

**Create a task** · `tasks.create` revision 1 · Declare in the manifest

Add one item to a selected task list.

```ts
await lab.tasks.create({ title: 'Review today’s notes' })
```

- No offline guarantee · Foreground only · Personal only
- Microsoft 365, Google Workspace · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · One confirmed change. The host never automatically retries writes.

### lab.messages.search

**Find team messages** · `messages.search` revision 1 · Declare in the manifest

Read recent messages in one selected chat and filter by text.

```ts
await lab.messages.search({ chat: 'example', query: 'workshop' })
```

- No offline guarantee · Background eligible · Managed task input · Personal only
- Microsoft Teams · Microsoft 365 delegated access
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · Up to 50 items, a date range of up to 93 days, and one selected source.

### lab.messages.send

**Send a team message** · `messages.send` revision 1 · Declare in the manifest

Review the exact chat and content first.

```ts
await lab.messages.send({ chat: 'example', body: 'Can we review the agenda?' })
```

- No offline guarantee · Foreground only · Personal only
- Microsoft Teams · Microsoft 365 delegated access
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · One confirmed change. The host never automatically retries writes.

## Files and documents

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Choose a document](#labfilespick) | `lab.files.pick` | User choice | read | none |
| [Choose a folder](#labfilespickfolder) | `lab.files.pickFolder` | User choice | read | none |
| [List a folder](#labfileslist) | `lab.files.list` | Review | read | none |
| [Read a file](#labfilesread) | `lab.files.read` | Review | read | none |
| [Save a document](#labfilessave) | `lab.files.save` | User choice | local | none |
| [Release a file or folder](#labfilesrelease) | `lab.files.release` | App scope | local | none |
| [Watch a folder](#labfileswatch) | `lab.files.watch` | Review | read | none |
| [Stop watching a folder](#labfilesunwatch) | `lab.files.unwatch` | App scope | local | none |
| [Read document contents](#labdocumentsextract) | `lab.documents.extract` | Review | read | none |
| [Create a document](#labdocumentsgenerate) | `lab.documents.generate` | App scope | read | none |
| [Check removable storage](#labfilesremovable) | `lab.files.removable` | Everyday access | read | none |

### lab.files.pick

**Choose a document** · `files.pick` revision 1 · Declare in the manifest

Choose one supported file. Lab returns a private, revocable handle instead of a path.

```ts
await lab.files.pick()
```

- Offline option · Foreground only
- Windows · Local profile
- User choice · User selection · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.files.pickFolder

**Choose a folder** · `files.folder.pick` revision 1 · Declare in the manifest

Allow this app to list supported files in a folder. Subfolders, linked and hidden files are excluded.

```ts
await lab.files.pickFolder()
```

- Offline option · Foreground only
- Windows · Local profile
- User choice · User selection · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.files.list

**List a folder** · `files.list` revision 1 · Declare in the manifest

List supported files in the chosen folder and return scoped handles.

```ts
await lab.files.list({ folder: 'sample-folder' })
```

- Offline option · Background eligible
- Windows · Local profile
- Review · Selected file or folder · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.files.read

**Read a file** · `files.read` revision 1 · Declare in the manifest

Read an approved file as UTF-8 text or base64. Use documents.extract for Office or PDF text.

```ts
await lab.files.read({ handle: 'sample-doc' })
```

- Offline option · Background eligible
- Windows · Local profile
- Review · Selected file or folder · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.files.save

**Save a document** · `files.save` revision 1 · Declare in the manifest

Choose where to save text, an image, or a generated document. Windows confirms replacement.

```ts
await lab.files.save({ name: 'Note.md', text: '# Follow-up' })
```

- Offline option · Foreground only
- Windows · Local profile
- User choice · User selection · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.files.release

**Release a file or folder** · `files.release` revision 1 · Automatic in app scope

Forget a scoped handle, its children and watches.

```ts
await lab.files.release('sample-doc')
```

- Offline option · Foreground only
- Windows · Local profile
- App scope · User selection · private data · Policy `nativeFiles`
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.files.watch

**Watch a folder** · `files.folder.watch` revision 1 · Declare in the manifest

Subscribe to supported file changes while open. Use a folder trigger for authorized background runs.

```ts
await lab.files.watch({ folder: 'sample-folder' })
```

- Offline option · Foreground only · Event `folder`
- Windows · Local profile
- Review · Selected file or folder · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.files.unwatch

**Stop watching a folder** · `files.folder.unwatch` revision 1 · Automatic in app scope

Stop this window’s change notifications.

```ts
await lab.files.unwatch({ folder: 'sample-folder' })
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.documents.extract

**Read document contents** · `documents.extract` revision 1 · Declare in the manifest

Extract local text from TXT, Markdown, CSV, JSON, PDF, DOCX and XLSX. Select a PDF page to include a preview image. An optional parent folder requests approval for all supported documents directly inside it.

```ts
await lab.documents.extract({ handle: 'sample-doc' })
```

- Offline option · Background eligible · Managed task input
- Offline reader · Local profile
- Review · Selected file or folder · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · Files up to 12 MB. Text up to 800,000 characters, 160 PDF pages. No macros or OCR.

### lab.documents.generate

**Create a document** · `documents.generate` revision 1 · Automatic in app scope

Generate a portable text, Markdown, CSV, JSON, PDF, Word or Excel document in memory.

```ts
await lab.documents.generate({ format: 'md', name: 'Report', text: '# Weekly report' })
```

- Offline option · Background eligible
- Offline reader · Local profile
- App scope · This app · private data
- Isolated app state · Files up to 12 MB. Text up to 800,000 characters, 160 PDF pages. No macros or OCR.

### lab.files.removable

**Check removable storage** · `files.removable` revision 1 · Declare in the manifest

Find mounted removable drives, available space and format. No files are listed.

```ts
await lab.files.removable()
```

- Offline option · Foreground only · Personal only
- Windows · Local profile
- Everyday access · Removable drives · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

## This computer

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Application details](#labappinfo) | `lab.app.info` | App scope | read | none |
| [Report an app issue](#labappattention) | `lab.app.attention` | Review | local | none |
| [Device resources](#labsystemresources) | `lab.system.resources` | Everyday access | read | none |
| [Show a notification](#labnotificationsshow) | `lab.notifications.show` | Everyday access | local | none |
| [Window state](#labwindowstate) | `lab.window.state` | Everyday access | read | none |
| [Change app window](#labwindowset) | `lab.window.set` | Everyday access | local | none |
| [Taskbar progress](#labwindowprogress) | `lab.window.progress` | Everyday access | local | none |
| [Close this window](#labappclose) | `lab.app.close` | Everyday access | local | none |
| [Confirm a choice](#labuiconfirm) | `lab.ui.confirm` | Everyday access | local | none |
| [Context menu](#labuimenu) | `lab.ui.menu` | Everyday access | local | none |
| [Show a toast](#labuitoast) | `lab.ui.toast` | App scope | local | none |
| [Regional settings](#labsysteminfo) | `lab.system.info` | App scope | read | none |
| [Connected displays](#labsystemdisplays) | `lab.system.displays` | Everyday access | read | none |
| [Read clipboard text](#labclipboardreadtext) | `lab.clipboard.readText` | Review | read | none |
| [Copy text](#labclipboardwritetext) | `lab.clipboard.writeText` | Everyday access | local | none |
| [Read clipboard image](#labclipboardreadimage) | `lab.clipboard.readImage` | Review | read | none |
| [Copy an image](#labclipboardwriteimage) | `lab.clipboard.writeImage` | Review | local | none |
| [Open a website](#labshellopenurl) | `lab.shell.openURL` | Review | transfer | none |
| [Open a chosen item](#labshellopen) | `lab.shell.open` | Review | external | none |
| [Open a Windows app](#labshelllaunch) | `lab.shell.launch` | Review | local | none |
| [Read the current player](#labmediacurrent) | `lab.media.current` | Review | read | none |
| [Move a paused player](#labmediaseek) | `lab.media.seek` | Review | external | none |
| [Choose audio files](#labaudiopick) | `lab.audio.pick` | User choice | read | none |
| [Listen to a recording](#labaudiopreview) | `lab.audio.preview` | Review | read | none |
| [Prepare audio for a player](#labaudioexport) | `lab.audio.export` | Review | external | none |
| [Run a PC operation](#labpcexecute) | `lab.pc.execute` | Review | external | none |
| [Run on this PC](#labpcrun) | `lab.pc.run` | Review | external | none |
| [Choose a native folder](#labpcpickfolder) | `lab.pc.pickFolder` | User choice | read | none |
| [Check PC tools](#labpcruntimes) | `lab.pc.runtimes` | App scope | read | none |

### lab.app.info

**Application details** · `app.info` revision 1 · Automatic in app scope

Read this app’s identity, current appearance and environment.

```ts
await lab.app.info()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.app.attention

**Report an app issue** · `app.attention` revision 1 · Declare in the manifest

Raise or resolve an app-specific warning. Use only for problems Lab cannot detect. Set active to false on recovery. Lab supplies the wording and opens this app for review.

```ts
await lab.app.attention({ reason: 'sync', active: true })
```

- Offline option · Foreground only
- Lab · Local profile
- Review · This app · sensitive data
- Simulated unless explicitly reviewed · One per reason. Up to six new reports per minute. Installed app only.

### lab.system.resources

**Device resources** · `system.resources.read` revision 1 · Declare in the manifest

Measure CPU load, memory, uptime and cores on this PC.

```ts
await lab.system.resources()
```

- Offline option · Background eligible · Managed task input
- Windows · Local profile
- Everyday access · This app · sensitive data · Policy `device`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.notifications.show

**Show a notification** · `notifications.show` revision 1 · Declare in the manifest

Display a Windows notification. Selecting it can bring this app forward.

```ts
await lab.notifications.show({ title: 'Your brief', body: 'Ready to read.' })
```

- Offline option · Background eligible · Event `activate`
- Windows · Local profile
- Everyday access · This app · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.window.state

**Window state** · `window.state` revision 1 · Declare in the manifest

Inspect this app’s placement and display.

```ts
await lab.window.state()
```

- Offline option · Foreground only
- Lab · Local profile
- Everyday access · This app · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.window.set

**Change app window** · `window.set` revision 1 · Declare in the manifest

Move, resize, maximize or pin this window within the usable display area. Lab remembers normal placement.

```ts
await lab.window.set({ width: 960, height: 720 })
```

- Offline option · Foreground only
- Lab · Local profile
- Everyday access · This app · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.window.progress

**Taskbar progress** · `window.progress` revision 1 · Declare in the manifest

Show progress between 0 and 1. Use null to clear.

```ts
await lab.window.progress(0.6)
```

- Offline option · Foreground only
- Lab · Local profile
- Everyday access · This app · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.app.close

**Close this window** · `app.close` revision 1 · Declare in the manifest

Close only this installed application window. Approved tray workflows may continue.

```ts
await lab.app.close()
```

- Offline option · Foreground only
- Lab · Local profile
- Everyday access · This app · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.ui.confirm

**Confirm a choice** · `ui.confirm` revision 1 · Declare in the manifest

Show a native dialog owned by this application. It does not grant service access.

```ts
await lab.ui.confirm({ message: 'Clear the current filter?' })
```

- Offline option · Foreground only
- Lab · Local profile
- Everyday access · This app · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.ui.menu

**Context menu** · `ui.menu` revision 1 · Declare in the manifest

Return the chosen item ID or null on dismissal.

```ts
await lab.ui.menu({ items: [{ id: 'copy', label: 'Copy selection' }] })
```

- Offline option · Foreground only
- Lab · Local profile
- Everyday access · This app · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.ui.toast

**Show a toast** · `ui.toast` revision 1 · Automatic in app scope

Briefly announce a message inside this app.

```ts
await lab.ui.toast('Saved on this PC')
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.system.info

**Regional settings** · `system.info` revision 1 · Automatic in app scope

Read language, time zone and Windows platform details without a hardware identifier.

```ts
await lab.system.info()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.system.displays

**Connected displays** · `system.displays` revision 1 · Declare in the manifest

Read monitor work areas in logical pixels and their scale factors.

```ts
await lab.system.displays()
```

- Offline option · Foreground only
- Lab · Local profile
- Everyday access · This app · sensitive data · Policy `device`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.clipboard.readText

**Read clipboard text** · `clipboard.readText` revision 1 · Declare in the manifest

Read current clipboard text, which may contain private information.

```ts
await lab.clipboard.readText()
```

- Offline option · Foreground only
- Windows · Local profile
- Review · Windows clipboard · sensitive data · Policy `clipboard`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.clipboard.writeText

**Copy text** · `clipboard.writeText` revision 1 · Declare in the manifest

Replace Windows clipboard text.

```ts
await lab.clipboard.writeText('Status saved')
```

- Offline option · Foreground only
- Windows · Local profile
- Everyday access · Windows clipboard · sensitive data · Policy `clipboard`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.clipboard.readImage

**Read clipboard image** · `clipboard.readImage` revision 1 · Declare in the manifest

Read a PNG data URL or null when no image is present.

```ts
await lab.clipboard.readImage()
```

- Offline option · Foreground only
- Windows · Local profile
- Review · Windows clipboard · sensitive data · Policy `clipboard`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.clipboard.writeImage

**Copy an image** · `clipboard.writeImage` revision 1 · Declare in the manifest

Copy a PNG data URL to the Windows clipboard.

```ts
await lab.clipboard.writeImage(
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg==',
)
```

- Offline option · Foreground only
- Windows · Local profile
- Review · Windows clipboard · sensitive data · Policy `clipboard`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.shell.openURL

**Open a website** · `shell.url.open` revision 1 · Declare in the manifest

Open a public HTTPS address in the default browser. The browser may already be signed in.

```ts
await lab.shell.openURL('https://example.org/')
```

- No offline guarantee · Foreground only
- Lab · Local profile
- Review · Exact URL · sensitive data · Policy `publicData`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.shell.open

**Open a chosen item** · `shell.item.open` revision 1 · Declare in the manifest

Open an approved document or folder with the Windows default app.

```ts
await lab.shell.open('sample-doc')
```

- Offline option · Foreground only
- Windows · Local profile
- Review · Selected file or folder · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.shell.launch

**Open a Windows app** · `shell.app.open` revision 1 · Declare in the manifest

Launch an approved Windows utility without arguments.

```ts
await lab.shell.launch('calculator')
```

- Offline option · Foreground only · Personal only
- Lab · Local profile
- Review · Selected application · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.media.current

**Read the current player** · `media.current` revision 1 · Declare in the manifest

Read the title, artist, playback position and duration reported by the current Windows media player. Pause the item first for an accurate position.

```ts
await lab.media.current()
```

- Offline option · Foreground only · Personal only
- Windows media session · Local profile
- Review · Current Windows player · sensitive data · Policy `device`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.media.seek

**Move a paused player** · `media.seek` revision 1 · Declare in the manifest

Seek the same paused Windows item. The player may sync changes to its own account. Verification refers only to the local player.

```ts
await lab.media.seek({ session: 'sample-session', fromMs: 20000, toMs: 30000 })
```

- Offline option · Foreground only · Personal only
- Windows media session · Local profile
- Review · Current Windows player · sensitive data · Policy `device`
- Simulated unless explicitly reviewed · Confirm the exact player, item and position. Never retries or starts playback.

### lab.audio.pick

**Choose audio files** · `audio.pick` revision 1 · Declare in the manifest

Select up to 100 local audio files. Read metadata and duration using Windows. Encrypted or unsupported formats cannot be prepared.

```ts
await lab.audio.pick()
```

- Offline option · Foreground only · Personal only
- Windows audio · Local profile
- User choice · Selected recordings · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.audio.preview

**Listen to a recording** · `audio.preview` revision 1 · Declare in the manifest

Read up to two minutes as base64 MP3 from one selected recording. Times are milliseconds in the original file. Choose Always allow for continuous listening.

```ts
await lab.audio.preview({ handle: 'sample-recording', startMs: 0, endMs: 30000 })
```

- Offline option · Foreground only · Personal only
- Windows audio · Local profile
- Review · Selected recordings · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · One approved recording. Up to 120 seconds per request.

### lab.audio.export

**Prepare audio for a player** · `audio.export` revision 1 · Declare in the manifest

Export numbered MP3 tracks to a new folder. Choose a removable drive by its current identifier or omit it to pick a local folder. Existing files are never replaced. Set preferPauses for speech to move cuts up to three seconds toward nearby silence. Use the returned time ranges for resume.

```ts
await lab.audio.export({
  folder: 'Lake',
  parts: [{ handle: 'sample-recording', startMs: 0, endMs: 30000 }],
  segmentSeconds: 60,
})
```

- Offline option · Streaming · Foreground only · Personal only
- Windows audio · Local profile
- Review · Selected recordings · sensitive data · Policy `nativeFiles`
- Simulated unless explicitly reviewed · Up to two hours, 120 input ranges, 240 files. Rechecks destination and source identity, flushes and verifies each file.

### lab.pc.execute

**Run a PC operation** · `pc.execute` revision 1 · Declare in the manifest

Run a named native operation declared in manifest.pc.operations. Scripts receive JSON parameters. Review its source and account access first.

```ts
await lab.pc.execute('scan', { scope: 'home' })
```

- Offline option · Streaming · Background eligible
- Windows execution broker · Current Windows user. Administrator requires a separate Windows prompt.
- Review · App version, operation, program, arguments and input · sensitive data
- Simulated unless explicitly reviewed · 30 min max, 1.5 GiB job memory, 48 processes, 16 MiB stream. Windows access is not sandboxed.

### lab.pc.run

**Run on this PC** · `pc.run` revision 1 · Declare in the manifest

Ask to run an inline PowerShell, Node.js or Python script, or an executable with literal arguments. Native code can change files and use the network even when labelled read.

```ts
await lab.pc.run({
  runtime: 'powershell',
  access: 'read',
  purpose: 'Read the Windows version',
  script: 'Write-LabResult ([Environment]::OSVersion.Version.ToString())',
})
```

- Offline option · Streaming · Foreground only · Personal only
- Windows execution broker · Current Windows user. Administrator requires a separate Windows prompt.
- Review · App version, operation, program, arguments and input · sensitive data
- Simulated unless explicitly reviewed · 30 min max, 1.5 GiB job memory, 48 processes, 16 MiB stream. Windows access is not sandboxed.

### lab.pc.pickFolder

**Choose a native folder** · `pc.pickFolder` revision 1 · Declare in the manifest

Return a Windows folder path selected in a trusted dialog for a PC operation. Cancelling returns null.

```ts
await lab.pc.pickFolder()
```

- Offline option · Foreground only · Personal only
- Lab · Local profile
- User choice · Selected folder path · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.pc.runtimes

**Check PC tools** · `pc.runtimes` revision 1 · Declare in the manifest

Check available Windows runtimes without launching code or exposing paths.

```ts
await lab.pc.runtimes()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

## Online services

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Read public text](#labwebtext) | `lab.web.text` | Review | transfer | none |
| [Read public JSON](#labwebjson) | `lab.web.json` | Review | transfer | none |
| [Read repository issues](#labrepositoriesissues) | `lab.repositories.issues` | Review | read | none |
| [Create an issue](#labrepositoriescreateissue) | `lab.repositories.createIssue` | Review | external | none |
| [Available service actions](#labserviceslist) | `lab.services.list` | App scope | read | none |
| [Use a service action](#labservicesinvoke) | `lab.services.invoke` | Review | external | none |

### lab.web.text

**Read public text** · `web.text` revision 1 · Declare in the manifest

Read an anonymous public HTTPS resource on an approved domain.

```ts
await lab.web.text('https://example.org/')
```

- No offline guarantee · Background eligible
- Lab · Local profile
- Review · Exact host · sensitive data · Policy `publicData`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.web.json

**Read public JSON** · `web.json` revision 1 · Declare in the manifest

Request a public JSON document. Private addresses and credentials are blocked.

```ts
await lab.web.json('https://api.github.com/repos/octocat/Hello-World')
```

- No offline guarantee · Background eligible
- Lab · Local profile
- Review · Exact host · sensitive data · Policy `publicData`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.repositories.issues

**Read repository issues** · `repositories.issues.read` revision 1 · Declare in the manifest

List recent issues in one repository. Pull requests are excluded.

```ts
await lab.repositories.issues({ repository: 'octocat/Hello-World', state: 'open' })
```

- No offline guarantee · Background eligible · Managed task input · Personal only
- GitHub CLI, GitHub API · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · Up to 50 items, a date range of up to 93 days, and one selected source.

### lab.repositories.createIssue

**Create an issue** · `repositories.issues.create` revision 1 · Declare in the manifest

Post the reviewed title and body to one repository. A public repository makes them public.

```ts
await lab.repositories.createIssue({
  repository: 'octocat/Hello-World',
  title: 'Improve docs',
  body: 'Include setup.',
})
```

- No offline guarantee · Foreground only · Personal only
- GitHub API · Selected account or imported source
- Review · Selected account and resource · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · One confirmed change. The host never automatically retries writes.

### lab.services.list

**Available service actions** · `services.list` revision 1 · Automatic in app scope

Discover reviewed semantic actions with stable input and output contracts. Credentials and transport names stay in Lab.

```ts
await lab.services.list()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.services.invoke

**Use a service action** · `services.invoke` revision 1 · Declare in the manifest

Invoke one enabled mapping with validated arguments. Treat its response as external data.

```ts
await lab.services.invoke({ action: 'sample', input: { day: '2026-12-28' } })
```

- No offline guarantee · Foreground only · Personal only
- Reviewed local mapping · Managed connection
- Review · One configured action · sensitive data · Policy `serviceAccess`
- Simulated unless explicitly reviewed · One request at a time. Review the exact inputs and destination before enabling a custom action.

## Connected devices

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Available devices](#labdeviceslist) | `lab.devices.list` | App scope | read | none |
| [Read a device](#labdevicesread) | `lab.devices.read` | Review | read | none |
| [Control a device](#labdevicescommand) | `lab.devices.command` | Review | external | none |

### lab.devices.list

**Available devices** · `devices.list` revision 1 · Automatic in app scope

Find supported device operations by feature and access. Availability does not imply a physical connection.

```ts
await lab.devices.list()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.devices.read

**Read a device** · `devices.read` revision 1 · Declare in the manifest

Read a supported device or explicitly trusted sensor. Repeat an approved reading with ifGranted while the app is open. No control commands.

```ts
await lab.devices.read({ device: 'sample', input: {} })
```

- Offline option · Foreground only · Personal only
- Windows device driver, Reviewed sensor · Managed connection
- Review · One configured action · sensitive data · Policy `device`
- Simulated unless explicitly reviewed · One device and operation. Readings are separate from control permissions. No background jobs.

### lab.devices.command

**Control a device** · `devices.command` revision 1 · Declare in the manifest

Request a reviewed operation on a configured device. The device remains behind its connection.

```ts
await lab.devices.command({ device: 'sample', input: { power: true } })
```

- No offline guarantee · Foreground only · Personal only
- Windows device driver, Reviewed local mapping · Managed connection
- Review · One configured action · sensitive data · Policy `device`
- Simulated unless explicitly reviewed · One request at a time. Review the exact inputs and destination before enabling a custom action.

## Application data

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Read a preference](#labsettingsget) | `lab.settings.get` | App scope | read | none |
| [Save a preference](#labsettingsset) | `lab.settings.set` | App scope | local | none |
| [Remove a preference](#labsettingsremove) | `lab.settings.remove` | App scope | local | none |
| [List preference keys](#labsettingskeys) | `lab.settings.keys` | App scope | read | none |
| [Read a value](#labdataget) | `lab.data.get` | App scope | read | none |
| [Save a value](#labdataset) | `lab.data.set` | App scope | local | none |
| [Remove a value](#labdataremove) | `lab.data.remove` | App scope | local | none |
| [List value keys](#labdatakeys) | `lab.data.keys` | App scope | read | none |
| [Save records together](#labdatatransaction) | `lab.data.transaction` | App scope | local | none |
| [Find records](#labdataquery) | `lab.data.query` | App scope | read | none |
| [Summarize records](#labdataaggregate) | `lab.data.aggregate` | App scope | read | none |
| [Define a collection](#labdatadefine) | `lab.data.define` | App scope | local | none |
| [Migrate a collection](#labdatamigrate) | `lab.data.migrate` | Review | destructive | none |
| [Export private rows](#labdataexport) | `lab.data.export` | App scope | read | none |
| [Import records](#labdataimport) | `lab.data.import` | App scope | local | none |
| [Back up app data](#labdatabackup) | `lab.data.backup` | App scope | local | none |
| [Browse data checkpoints](#labdatabackups) | `lab.data.backups` | App scope | read | none |
| [Restore a data checkpoint](#labdatarecover) | `lab.data.recover` | Review | destructive | none |
| [Search document text](#labsearchtext) | `lab.search.text` | App scope | read | none |
| [Index a vector](#labsearchindex) | `lab.search.index` | App scope | local | none |
| [Semantic retrieval](#labsearchsemantic) | `lab.search.semantic` | App scope | read | none |
| [Read a cached value](#labcacheget) | `lab.cache.get` | App scope | read | none |
| [Cache a value](#labcacheset) | `lab.cache.set` | App scope | local | none |
| [Expire a cached value](#labcacheremove) | `lab.cache.remove` | App scope | local | none |
| [Authorized account references](#labsecretsreferences) | `lab.secrets.references` | App scope | read | none |

### lab.settings.get

**Read a preference** · `settings.get` revision 1 · Automatic in app scope

Read private JSON by key. Missing keys return null.

```ts
await lab.settings.get('density')
```

- Offline option · Background eligible · Managed task input
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.settings.set

**Save a preference** · `settings.set` revision 1 · Automatic in app scope

Save private JSON across launches.

```ts
await lab.settings.set('density', 'compact')
```

- Offline option · Background eligible · Event `change`
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.settings.remove

**Remove a preference** · `settings.remove` revision 1 · Automatic in app scope

Remove one private entry.

```ts
await lab.settings.remove('density')
```

- Offline option · Background eligible · Event `change`
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.settings.keys

**List preference keys** · `settings.keys` revision 1 · Automatic in app scope

List saved keys in this namespace.

```ts
await lab.settings.keys()
```

- Offline option · Background eligible
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.get

**Read a value** · `data.get` revision 1 · Automatic in app scope

Read private JSON by key. Missing keys return null.

```ts
await lab.data.get('draft')
```

- Offline option · Background eligible · Managed task input
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.set

**Save a value** · `data.set` revision 1 · Automatic in app scope

Save private JSON across launches.

```ts
await lab.data.set('draft', 'Hello')
```

- Offline option · Background eligible · Event `change`
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.remove

**Remove a value** · `data.remove` revision 1 · Automatic in app scope

Remove one private entry.

```ts
await lab.data.remove('draft')
```

- Offline option · Background eligible · Event `change`
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.keys

**List value keys** · `data.keys` revision 1 · Automatic in app scope

List saved keys in this namespace.

```ts
await lab.data.keys()
```

- Offline option · Background eligible
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.transaction

**Save records together** · `data.transaction` revision 1 · Automatic in app scope

Apply up to 500 changes in order. A conflict or invalid record rolls everything back.

```ts
await lab.data.transaction([
  {
    op: 'insert',
    collection: 'expenses',
    value: { amount: 125, category: 'Transport', date: '2026-12-28' },
  },
])
```

- Offline option · Background eligible · Event `change`
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 500 changes, 1 MB per batch. 50,000 rows or 96 MB per app.

### lab.data.query

**Find records** · `data.query` revision 1 · Automatic in app scope

Filter, sort and page private records with stable record IDs and revisions.

```ts
await lab.data.query({
  collection: 'expenses',
  where: [{ field: 'date', op: '>=', value: '2026-12-01' }],
  orderBy: 'amount',
  limit: 50,
})
```

- Offline option · Background eligible · Managed task input
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.aggregate

**Summarize records** · `data.aggregate` revision 1 · Automatic in app scope

Compute grouped totals, counts and numeric statistics over matching records.

```ts
await lab.data.aggregate({
  collection: 'expenses',
  groupBy: 'category',
  operation: 'sum',
  field: 'amount',
})
```

- Offline option · Background eligible · Managed task input
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.define

**Define a collection** · `data.define` revision 1 · Automatic in app scope

Check a closed record schema and build field indexes. Existing schema changes need a migration.

```ts
await lab.data.define({
  collection: 'expenses',
  version: 1,
  schema: {
    type: 'object',
    properties: {
      category: { type: 'string', minLength: 0, maxLength: 256 },
      amount: { type: 'number' },
      date: { type: 'string', minLength: 0, maxLength: 256 },
    },
    required: ['category', 'amount', 'date'],
    additionalProperties: false,
  },
  indexes: ['category', 'date'],
})
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.migrate

**Migrate a collection** · `data.migrate` revision 1 · Declare in the manifest

Validate every record in a transaction. Renames, explicit drops and defaults are applied only after a backup.

```ts
await lab.data.migrate({
  collection: 'expenses',
  from: 1,
  version: 2,
  schema: {
    type: 'object',
    properties: {
      category: { type: 'string', minLength: 0, maxLength: 256 },
      amount: { type: 'number' },
      date: { type: 'string', minLength: 0, maxLength: 256 },
      currency: { type: 'string', minLength: 0, maxLength: 256 },
    },
    required: ['category', 'amount', 'date', 'currency'],
    additionalProperties: false,
  },
  defaults: { currency: 'DKK' },
})
```

- Offline option · Foreground only
- Lab · Local profile
- Review · Selected collection · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.export

**Export private rows** · `data.export` revision 1 · Automatic in app scope

Return a paged JSON snapshot. Review separately before saving a file.

```ts
await lab.data.export({ collection: 'expenses', limit: 100 })
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.import

**Import records** · `data.import` revision 1 · Automatic in app scope

Insert rows atomically. Duplicate IDs or schema errors cancel the entire batch.

```ts
await lab.data.import({
  collection: 'expenses',
  rows: [{ value: { amount: 125, category: 'Transport', date: '2026-12-28' } }],
})
```

- Offline option · Background eligible · Event `change`
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.backup

**Back up app data** · `data.backup` revision 1 · Automatic in app scope

Save a private data checkpoint for this application, including collections and published rows.

```ts
await lab.data.backup({ name: 'Before import' })
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.backups

**Browse data checkpoints** · `data.backups` revision 1 · Automatic in app scope

List this app’s private data checkpoints and schema versions.

```ts
await lab.data.backups()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.data.recover

**Restore a data checkpoint** · `data.recover` revision 1 · Declare in the manifest

Back up current data and replace it with a compatible private checkpoint. Access to publications is revoked.

```ts
await lab.data.recover({ id: 'example' })
```

- Offline option · Foreground only
- Lab · Local profile
- Review · Selected checkpoint · sensitive data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.search.text

**Search document text** · `search.text` revision 1 · Automatic in app scope

Find whole words across record text in one collection. Matches include a source snippet.

```ts
await lab.search.text({ collection: 'expenses', query: 'Transport' })
```

- Offline option · Background eligible · Managed task input
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.search.index

**Index a vector** · `search.index` revision 1 · Automatic in app scope

Store an approved embedding for one record. Record changes invalidate the vector.

```ts
await lab.search.index({
  collection: 'expenses',
  id: 'record-id',
  space: 'demo-vector',
  vector: [0.3, 0.1],
})
```

- Offline option · Background eligible · Event `change`
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.search.semantic

**Semantic retrieval** · `search.semantic` revision 1 · Automatic in app scope

Find nearby indexed records within one embedding space using cosine similarity, entirely on this PC.

```ts
await lab.search.semantic({
  collection: 'expenses',
  space: 'demo-vector',
  vector: [0.3, 0.1],
})
```

- Offline option · Background eligible · Managed task input
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · At most 5,000 vectors per query. Supply embeddings from the same model.

### lab.cache.get

**Read a cached value** · `cache.get` revision 1 · Automatic in app scope

Read an unexpired private value. Expired entries return null.

```ts
await lab.cache.get('weather')
```

- Offline option · Background eligible
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.cache.set

**Cache a value** · `cache.set` revision 1 · Automatic in app scope

Store temporary JSON for a fixed number of seconds. Cache entries are excluded from backups.

```ts
await lab.cache.set('weather', { temperature: 16 }, 600)
```

- Offline option · Background eligible
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.cache.remove

**Expire a cached value** · `cache.remove` revision 1 · Automatic in app scope

Remove a single temporary entry.

```ts
await lab.cache.remove('weather')
```

- Offline option · Background eligible
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.secrets.references

**Authorized account references** · `secrets.references` revision 1 · Declare in the manifest

Find saved account handles for a declared operation. Pass the chosen identifier as connection. No secret values are exposed.

```ts
await lab.secrets.references({ capability: 'calendar.events.read' })
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

## My applications

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Browse capabilities](#labcapabilitieslist) | `lab.capabilities.list` | App scope | read | none |
| [Check availability](#labcapabilitiesdescribe) | `lab.capabilities.describe` | App scope | read | none |
| [Compatible accounts](#labconnectionslist) | `lab.connections.list` | App scope | read | none |
| [Connect an account](#labconnectionsconnect) | `lab.connections.connect` | App scope | read | none |
| [Disconnect an account](#labconnectionsdisconnect) | `lab.connections.disconnect` | App scope | local | none |
| [Review access](#labpermissionslist) | `lab.permissions.list` | App scope | read | none |
| [Disconnect](#labpermissionsrevoke) | `lab.permissions.revoke` | App scope | local | none |
| [Record a diagnostic](#labdiagnosticslog) | `lab.diagnostics.log` | App scope | local | none |
| [Preview scenario](#labtestingscenario) | `lab.testing.scenario` | App scope | read | none |
| [Find contributing apps](#labappslist) | `lab.apps.list` | App scope | read | none |
| [Open a contributing app](#labappsopen) | `lab.apps.open` | Everyday access | local | none |
| [Browse app actions](#labactionslist) | `lab.actions.list` | App scope | read | none |
| [Browse datasets](#labdatasetslist) | `lab.datasets.list` | App scope | read | none |
| [Publish selected data](#labdatasetspublish) | `lab.datasets.publish` | Publication review | local | none |
| [Publish an action](#labactionspublish) | `lab.actions.publish` | Publication review | local | none |
| [Run a published action](#labactionsinvoke) | `lab.actions.invoke` | Review | read | none |
| [Read a shared view](#labdatasetsread) | `lab.datasets.read` | Review | read | none |
| [Write to a shared dataset](#labdatasetswrite) | `lab.datasets.write` | Review | external | none |
| [Withdraw published data](#labdatasetswithdraw) | `lab.datasets.withdraw` | App scope | local | none |
| [Read app service](#labgatewayquery) | `lab.gateway.query` | App scope | read | none |
| [Run a local action](#labgatewayaction) | `lab.gateway.action` | App scope | local | none |
| [Record an event](#labgatewayemit) | `lab.gateway.emit` | App scope | local | none |
| [Publish a change](#labgatewaypublish) | `lab.gateway.publish` | App scope | local | none |
| [Check integrations](#labgatewayinspect) | `lab.gateway.inspect` | App scope | read | none |
| [Read a private stream](#labgatewayhistory) | `lab.gateway.history` | App scope | read | none |
| [Manage collection](#labgatewayconfigure) | `lab.gateway.configure` | App scope | local | none |
| [Find programmable apps](#labgatewaydiscover) | `lab.gateway.discover` | App scope | read | none |
| [Use another app](#labgatewayconsume) | `lab.gateway.consume` | Review | read | none |
| [Stop following an app](#labgatewayunfollow) | `lab.gateway.unfollow` | App scope | local | none |
| [Send to another app](#labgatewayinvoke) | `lab.gateway.invoke` | Review | external | none |
| [Clear test events](#labgatewayresetpreview) | `lab.gateway.resetPreview` | App scope | local | none |

### lab.capabilities.list

**Browse capabilities** · `capabilities.list` revision 1 · Automatic in app scope

List operations known to this profile, with availability and requirements.

```ts
await lab.capabilities.list()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.capabilities.describe

**Check availability** · `capabilities.describe` revision 1 · Automatic in app scope

Check whether this app can request an operation.

```ts
await lab.capabilities.describe('ai.usage.read')
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.connections.list

**Compatible accounts** · `connections.list` revision 1 · Automatic in app scope

Find compatible connections by capability. Account identifiers are scoped to this app.

```ts
await lab.connections.list('ai.usage.read')
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.connections.connect

**Connect an account** · `connections.connect` revision 1 · Declare in the manifest

Select or recover an account in Lab. Each operation still checks permission.

```ts
await lab.connections.connect({ capability: 'ai.usage.read' })
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.connections.disconnect

**Disconnect an account** · `connections.disconnect` revision 1 · Automatic in app scope

Release this app’s grants and remembered choice for an account. Does not sign other apps out.

```ts
await lab.connections.disconnect('sample-usage')
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.permissions.list

**Review access** · `permissions.list` revision 1 · Automatic in app scope

See this app’s remembered actions and their scope.

```ts
await lab.permissions.list()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.permissions.revoke

**Disconnect** · `permissions.revoke` revision 1 · Declare in the manifest

Forget one of this app’s remembered permissions.

```ts
await lab.permissions.revoke({ grant: 'sample' })
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.diagnostics.log

**Record a diagnostic** · `diagnostics.log` revision 1 · Automatic in app scope

Write a short redacted note to this profile’s Activity. Exclude sensitive data.

```ts
await lab.diagnostics.log('View opened')
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.testing.scenario

**Preview scenario** · `testing.scenario` revision 1 · Automatic in app scope

Identify the current simulation. Installed apps return null.

```ts
await lab.testing.scenario()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.apps.list

**Find contributing apps** · `apps.list` revision 1 · Automatic in app scope

See installed apps that have deliberately published a dataset or action.

```ts
await lab.apps.list()
```

- Offline option · Foreground only
- Installed apps · Local profile
- App scope · Published contract · private data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.apps.open

**Open a contributing app** · `apps.open` revision 1 · Declare in the manifest

Show the app or its published view. Only declared publication names can be passed. This does not start app-open routines.

```ts
await lab.apps.open({ provider: 'example' })
```

- Offline option · Foreground only
- Installed apps · Local profile
- Everyday access · Published contract · sensitive data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.actions.list

**Browse app actions** · `actions.list` revision 1 · Automatic in app scope

Find versioned computations that run on published snapshots, even with the provider window closed.

```ts
await lab.actions.list()
```

- Offline option · Foreground only
- Installed apps · Local profile
- App scope · Published contract · private data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.datasets.list

**Browse datasets** · `datasets.list` revision 1 · Automatic in app scope

Discover the fields, version and owner of shared data. No rows are returned.

```ts
await lab.datasets.list()
```

- Offline option · Foreground only
- Installed apps · Local profile
- App scope · Published contract · private data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.datasets.publish

**Publish selected data** · `datasets.publish` revision 1 · Declare in the manifest

Offer only the named fields to approved apps. The dataset stays published until withdrawn in Lab.

```ts
await lab.datasets.publish({
  name: 'notes.entries',
  rows: [{ title: 'Project outline', date: '2026-12-28' }],
})
```

- Offline option · Background eligible · Event `publication`
- Installed apps · Local profile
- Publication review · Published contract · sensitive data · Policy `sharing`
- Simulated unless explicitly reviewed · 500 reviewed rows per update, 2 MB per publication. Consumers need separate permission.

### lab.actions.publish

**Publish an action** · `actions.publish` revision 1 · Declare in the manifest

Submit explicitly selected rows for a declared query, filter or aggregation. The host executes the action without access to the provider’s private state.

```ts
await lab.actions.publish({
  name: 'notes.recent',
  rows: [{ title: 'Project outline', date: '2026-12-28' }],
})
```

- Offline option · Background eligible · Event `publication`
- Installed apps · Local profile
- Publication review · Published contract · sensitive data · Policy `sharing`
- Simulated unless explicitly reviewed · 500 reviewed rows per update, 2 MB per publication. Consumers need separate permission.

### lab.actions.invoke

**Run a published action** · `actions.invoke` revision 1 · Declare in the manifest

Query an approved snapshot. Returns rows, provider, source, timestamp and revision. No provider code or inherited grants.

```ts
await lab.actions.invoke({ name: 'notes.recent', version: 1, input: {} })
```

- Offline option · Background eligible · Managed task input
- Installed apps · Local profile
- Review · Published contract · sensitive data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.datasets.read

**Read a shared view** · `datasets.read` revision 1 · Declare in the manifest

Page, order and filter an approved dataset. Changes can be observed through events.

```ts
await lab.datasets.read({ name: 'notes.entries', version: 1, limit: 10 })
```

- Offline option · Background eligible · Managed task input · Event `dataset`
- Installed apps · Local profile
- Review · Published contract · sensitive data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.datasets.write

**Write to a shared dataset** · `datasets.write` revision 1 · Declare in the manifest

Append or replace rows in an explicitly writable publication using its latest revision.

```ts
await lab.datasets.write({
  name: 'notes.entries',
  version: 1,
  revision: 1,
  mode: 'append',
  rows: [{ title: 'Project outline', date: '2026-12-28' }],
})
```

- Offline option · Background eligible · Event `dataset`
- Installed apps · Local profile
- Review · Published contract · sensitive data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.datasets.withdraw

**Withdraw published data** · `datasets.withdraw` revision 1 · Automatic in app scope

Stop sharing this dataset or action. Every consumer loses access to this publication.

```ts
await lab.datasets.withdraw({ name: 'notes.entries' })
```

- Offline option · Foreground only
- Installed apps · Local profile
- App scope · Published contract · private data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.query

**Read app service** · `gateway.query` revision 1 · Automatic in app scope

Run a named query in this app’s own service.

```ts
await lab.gateway.query({ name: 'summary', input: {} })
```

- Offline option · Foreground only
- Local Gateway · Local profile
- App scope · This application’s service · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.action

**Run a local action** · `gateway.action` revision 1 · Automatic in app scope

Write through this app’s declared service. Reuse an ID only when retrying the same request.

```ts
await lab.gateway.action({ name: 'addNote', input: { text: 'First note' } })
```

- Offline option · Foreground only
- Local Gateway · Local profile
- App scope · This application’s service · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.emit

**Record an event** · `gateway.emit` revision 1 · Automatic in app scope

Submit one event to this application’s own incoming stream.

```ts
await lab.gateway.emit({ name: 'test.finished', input: { passed: true } })
```

- Offline option · Foreground only
- Local Gateway · Local profile
- App scope · This application’s service · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.publish

**Publish a change** · `gateway.publish` revision 1 · Automatic in app scope

Send a declared outgoing event to approved subscribers.

```ts
await lab.gateway.publish({ name: 'updated', input: { count: 1 } })
```

- Offline option · Foreground only
- Local Gateway · Local profile
- App scope · This application’s service · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.inspect

**Check integrations** · `gateway.inspect` revision 1 · Automatic in app scope

View collection state, retention and repository health for this app.

```ts
await lab.gateway.inspect()
```

- Offline option · Foreground only
- Local Gateway · Local profile
- App scope · This application’s service · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.history

**Read a private stream** · `gateway.history` revision 1 · Automatic in app scope

Page through this app’s records, newest first. Filter by time, repository, session or tool.

```ts
await lab.gateway.history({ name: 'test.finished', input: { limit: 50 } })
```

- Offline option · Foreground only
- Local Gateway · Local profile
- App scope · This application’s service · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.configure

**Manage collection** · `gateway.configure` revision 1 · Declare in the manifest

Open a trusted Lab review to connect, test, pause or remove this app’s repository, manage retention, export or erase records.

```ts
await lab.gateway.configure({ command: 'connect', name: 'development.event' })
```

- Offline option · Foreground only
- Local Gateway · Local profile
- App scope · This application’s service · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.discover

**Find programmable apps** · `gateway.discover` revision 1 · Declare in the manifest

Discover shared capabilities available for a separate access request.

```ts
await lab.gateway.discover()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.consume

**Use another app** · `gateway.consume` revision 1 · Declare in the manifest

Request an approved query, resource or outgoing event stream from an installed application.

```ts
await lab.gateway.consume({
  provider: 'example',
  op: 'query',
  name: 'summary',
  version: 1,
})
```

- Offline option · Foreground only
- Local Gateway · Local profile
- Review · This application’s service · sensitive data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.unfollow

**Stop following an app** · `gateway.unfollow` revision 1 · Automatic in app scope

Remove a live subscription from this window. Saved access stays in Connections.

```ts
await lab.gateway.unfollow({ provider: 'example', name: 'updated' })
```

- Offline option · Foreground only
- Local Gateway · Local profile
- App scope · This application’s service · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.invoke

**Send to another app** · `gateway.invoke` revision 1 · Declare in the manifest

Run a particular action or send an event with explicit permission.

```ts
await lab.gateway.invoke({
  provider: 'example',
  op: 'emit',
  name: 'test.finished',
  version: 1,
  input: { passed: true },
})
```

- Offline option · Foreground only
- Local Gateway · Local profile
- Review · This application’s service · sensitive data · Policy `sharing`
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.gateway.resetPreview

**Clear test events** · `gateway.resetPreview` revision 1 · Automatic in app scope

Reset the isolated integration sandbox.

```ts
await lab.gateway.resetPreview()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

## Automation

| Operation | Method | Access | Effect | Billing |
| --- | --- | --- | --- | --- |
| [Create an automation](#labautomationsschedule) | `lab.automations.schedule` | Review | local | none |
| [Your automations](#labautomationslist) | `lab.automations.list` | App scope | read | none |
| [Manage an automation](#labautomationscontrol) | `lab.automations.control` | App scope | local | none |
| [Run an automation](#labautomationsrun) | `lab.automations.run` | Review | local | none |
| [Retry a safe run](#labautomationsretry) | `lab.automations.retry` | Review | local | none |
| [Inspect recent runs](#labautomationshistory) | `lab.automations.history` | App scope | read | none |
| [Signal an app event](#labeventsemit) | `lab.events.emit` | App scope | local | none |
| [Inspect the background host](#labbackgroundstatus) | `lab.background.status` | App scope | read | none |
| [Preview a schedule](#labschedulenext) | `lab.schedule.next` | App scope | read | none |

### lab.automations.schedule

**Create an automation** · `automations.schedule` revision 1 · Declare in the manifest

Save an explicit sequence for this app. Each sensitive step needs separate background access. Data stays in this profile.

```ts
await lab.automations.schedule({
  name: 'Afternoon reminder',
  trigger: { type: 'daily', at: '15:15', weekdays: true },
  steps: [
    {
      id: 'reminder',
      capability: 'notifications.show',
      input: { title: 'Your afternoon', body: 'Take a moment to review the plan.' },
    },
  ],
})
```

- Offline option · Foreground only
- Lab tray host · Local profile
- Review · This app and profile · sensitive data · Policy `background`
- Simulated unless explicitly reviewed · 16 steps, 48 attempts, 10 minutes per run. Up to 24 workflows per app. Automatic retries are limited to safe reads.

### lab.automations.list

**Your automations** · `automations.list` revision 1 · Automatic in app scope

List stored workflows, schedule, status and steps for this app.

```ts
await lab.automations.list()
```

- Offline option · Foreground only
- Lab tray host · Local profile
- App scope · This app and profile · private data · Policy `background`
- Simulated unless explicitly reviewed · 16 steps, 48 attempts, 10 minutes per run. Up to 24 workflows per app. Automatic retries are limited to safe reads.

### lab.automations.control

**Manage an automation** · `automations.control` revision 1 · Automatic in app scope

Pause, resume, cancel or remove one of this app’s workflows. Resume can require fresh access.

```ts
await lab.automations.control({ id: 'sample', action: 'pause' })
```

- Offline option · Foreground only
- Lab tray host · Local profile
- App scope · This app and profile · private data · Policy `background`
- Simulated unless explicitly reviewed · 16 steps, 48 attempts, 10 minutes per run. Up to 24 workflows per app. Automatic retries are limited to safe reads.

### lab.automations.run

**Run an automation** · `automations.run` revision 1 · Declare in the manifest

Start a reviewed workflow now. An optional unique request key suppresses duplicate dispatch.

```ts
await lab.automations.run({ id: 'sample', key: 'button-1' })
```

- Offline option · Foreground only
- Lab tray host · Local profile
- Review · This app and profile · sensitive data · Policy `background`
- Simulated unless explicitly reviewed · 16 steps, 48 attempts, 10 minutes per run. Up to 24 workflows per app. Automatic retries are limited to safe reads.

### lab.automations.retry

**Retry a safe run** · `automations.retry` revision 1 · Declare in the manifest

Try a failed run again when it has not dispatched visible changes or billable work.

```ts
await lab.automations.retry({ run: 'sample-run' })
```

- Offline option · Foreground only
- Lab tray host · Local profile
- Review · This app and profile · sensitive data · Policy `background`
- Simulated unless explicitly reviewed · 16 steps, 48 attempts, 10 minutes per run. Up to 24 workflows per app. Automatic retries are limited to safe reads.

### lab.automations.history

**Inspect recent runs** · `automations.history` revision 1 · Automatic in app scope

Review this app’s recent steps, timing and outcome. Step input and results are excluded.

```ts
await lab.automations.history({ limit: 10 })
```

- Offline option · Foreground only
- Lab tray host · Local profile
- App scope · This app and profile · private data · Policy `background`
- Simulated unless explicitly reviewed · 16 steps, 48 attempts, 10 minutes per run. Up to 24 workflows per app. Automatic retries are limited to safe reads.

### lab.events.emit

**Signal an app event** · `events.emit` revision 1 · Automatic in app scope

Wake workflows in this app and notify its other open windows. Identical event keys are coalesced.

```ts
await lab.events.emit({ name: 'imported', key: 'batch-1', data: { count: 14 } })
```

- Offline option · Foreground only · Event `app`
- Lab · Local profile
- App scope · This app · private data
- Simulated unless explicitly reviewed · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.background.status

**Inspect the background host** · `background.status` revision 1 · Automatic in app scope

Find out whether this profile permits this app to continue in the tray. Fully quitting Lab stops all work.

```ts
await lab.background.status()
```

- Offline option · Foreground only
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

### lab.schedule.next

**Preview a schedule** · `schedule.next` revision 1 · Automatic in app scope

Calculate the next run in local time for a date, daily or interval trigger.

```ts
await lab.schedule.next({ trigger: { type: 'daily', at: '15:15', weekdays: true } })
```

- Offline option · Background eligible
- Lab · Local profile
- App scope · This app · private data
- Isolated app state · 150 bridge calls/second per window. 1 MB JSON per request.

## Errors and recovery

Read `error.code` for control flow. Show `error.recovery` as a next step. A lost response can follow a successful external action. Check before repeating it.

| Code | Recovery |
| --- | --- |
| `UNAVAILABLE` | Open Connections to add a supported service. |
| `NO_ACCOUNT` | Choose an account in Connections. |
| `SIGN_IN` | Sign in again and refresh Connections. |
| `DENIED` | Access denied. Review this app’s permissions and try again. |
| `POLICY` | Blocked by profile policy. Review access in Settings. |
| `QUOTA` | Wait for the allowance to reset or select a different route yourself. |
| `APPROVAL` | Review the pending request in Lab. |
| `CHANGED` | The connection changed. Review access and reconnect. |
| `OFFLINE` | Check your connection and try again. |
| `CANCELLED` | Resume when ready. |
| `UNSUPPORTED` | Choose a supported operation. |
| `VERSION` | Review the contract version in Studio. |
| `BUDGET` | Reduce the request or review the budget. |
| `TIMEOUT` | Check activity before trying again. |
| `LIMIT` | Reduce the size or frequency of requests. |
| `NOT_FOUND` | Check the selected item or refresh the list. |
| `INVALID` | Check the highlighted field. |
| `BAD_RESPONSE` | Check service health or try a different connection. |
| `CONFLICT` | Reload the latest version and review your changes. |
| `INTERRUPTED` | Open Activity to inspect the last completed step. |
| `FAILED` | Review activity for details. |
