# Store data and let apps cooperate

Use the smallest storage mechanism that does the job. A preference needs a key. Searching thousands of rows calls for a collection. To let a different app use selected data, publish a versioned view.

## Private by default

* `lab.settings.get<T>('units')` returns a saved preference, a manifest default or null. Save a JSON value with `set`. Removing a preference reveals the default. Windows placement is automatic.
* `lab.data.get<T>('draft')`, `set`, `remove` and `keys` cover ordinary private state. `lab.data.watch` returns an unsubscribe function. On change, read again. Keep `settings.` for preferences. Values and preferences share a limit of 5,000 keys, one million serialized characters per value and 25 million per app scope.
* `lab.cache.set(key, value, seconds)` accepts 1–2,592,000 seconds. Use `get` and `remove`. The cache is disposable. Limits include 500 entries, 500,000 serialized characters per value and a total size check of 12 million. Keep the source of truth elsewhere.
* Keep values plain JSON. Store dates as explicit strings or numbers and validate restored values, even when using a type parameter. Never save a password, token, API key or private key. Use [host connections](services.md).
* All of these belong to a profile, app ID and storage scope. Identical names do not join apps. Preview has its own scope. Removing the project permanently deletes its in-library data and recoverable versions.

## A typed ledger

Add this fragment to the manifest. Choose short identifiers. Use a collection schema version for compatible data evolution. The app-wide `dataVersion` has a separate role.

```json
{
  "collections": {
    "expenses": {
      "version": 1,
      "schema": {
        "type": "object",
        "properties": {
          "category": { "type": "string" },
          "amount": { "type": "integer" },
          "date": { "type": "string" }
        },
        "required": ["category", "amount", "date"],
        "additionalProperties": false
      },
      "indexes": ["date", "category"]
    }
  }
}
```

Call this from a Save action with a stable item ID. Amounts here are in minor currency units. Choose one currency per ledger.

```ts
type Expense = { category: string; amount: number; date: string }
async function saveExpense(id: string) {
  const expenses = lab.data.collection<Expense>('expenses')
  await expenses.insert({ category: 'Transport', amount: 125, date: '2026-12-28' }, id)
  const period = expenses.where('date', '>=', '2026-12-01')
  const totals = await period.groupBy('category').sum('amount')
  const page = await period.orderBy('date', true).page(25)
  return { totals, page }
}
```

The query builder is immutable. `page` returns rows with IDs and revisions, plus a total and optional next offset. Continue until `next` is absent. Large rows can shorten a page. Renew the query after changes. `all` gives only values up to the first 500. Query filters combine with AND. Index fields and sort keys must match the schema. Grouped operations include count, sum, mean, minimum and maximum. At most 1,000 groups are returned.

* `insert` creates a new row and detects duplicate IDs. `put` replaces, `patch` merges top-level fields, `remove` deletes. Pass the last observed revision to prevent lost updates. On `CONFLICT`, reload and reconcile. Use `collection.subscribe` to refresh visible data.
* `lab.data.transaction` commits up to 500 changes in order, or none if one fails. Include the operation, collection, ID, value and optional revision as appropriate. Keep batches under 1 MB. Collections are bounded to 50,000 rows and a size check of 96 million per scope. The host validates every record against its schema.
* `lab.data.export` returns a page. Use a file picker to save intended rows. `lab.data.import` inserts a batch of `{id?,value}` objects. Validate untrusted files first. Redact private fields before exporting or publishing. A file saved outside Lab has its own lifecycle.

## Search

`lab.search.text` tokenizes a plain query and returns ranked matching snippets from SQLite FTS5. All query terms must match. Scores count matching spans in the record and ties follow insertion order. Other apps’ records and preview copies do not influence the score. For semantic retrieval use `lab.ai.embeddings.create` with the desired route and constraints. Store one vector per passage with `lab.search.index`, using the exact returned model space. Embed the question in that same space and call `lab.search.semantic`. Rebuild invalidated vectors after edits. Keep partitions within 5,000 vectors for cosine ranking and at most 4,096 dimensions. Scores measure similarity and cannot verify an answer.

[Document Intelligence](../apps/documents/app.tsx) shows how to partition a document, retain attribution and verify a result against the original. The [bundled English model](../models/NOTICE.md) is suitable for small, local collections. External embeddings send text to a model provider and can incur charges.

## Migrate and recover

`data.define` registers a versioned collection explicitly. A manifest collection is configured on first use. When the stored shape differs from the intended shape, call `data.migrate` with the exact current version, a higher version, new schema and any indexes. Include optional `rename`, `drop` and `defaults`. Review a small test copy first. A collision, validation failure or quota error aborts the transaction. An installed migration checkpoints prior data. Rebuild search indexes as needed.

Keep `dataVersion` constant when performing a row migration. Changing this app-wide version signals incompatible storage. Lab requires a separate backup and replacement confirmation. A new incompatible installation can start with empty data. Restoring an older release can restore its own snapshot. An SDK v1 conversion must keep the original version. See [migration and rollback](migration.md).

`lab.data.backup({name})` creates a named app checkpoint. Use `data.backups` to inspect it and `data.recover({id})` to request recovery of a matching app and data version. This is a sensitive operation. Recovery saves current data first, restores private values, record definitions, rows, vectors and stored published snapshots, then reconciles sharing. Check approvals and republish deliberately. Cache, external folders, disconnected accounts and Windows settings have separate lifecycles. A checkpoint inside one database does not protect against loss of that database.

## Publish a view

Declare `datasets.publish` and a publication like this. `fields` is the explicit projection, so private columns can be left out. Prefer passing only the public data into a closed schema.

```json
{
  "publishes": [{
    "kind": "dataset",
    "id": "finance.totals",
    "title": "Expenses by category",
    "description": "This month's totals in cents, without individual purchases.",
    "version": 1,
    "schema": {
      "type": "object",
      "properties": { "category": { "type": "string" }, "amount": { "type": "integer" } },
      "required": ["category", "amount"],
      "additionalProperties": false
    },
    "fields": ["category", "amount"]
  }]
}
```

After showing a preview to the user, call `lab.datasets.publish({name:'finance.totals',rows})` with the reviewed rows. A publication replaces the prior view. Each is capped at 500 rows and 2 MB, subject to transport limits. Changes to private records do not automatically change published values. Publish again to refresh. See the [complete Ferry board example](../examples/v2/Ferry-board.artifact.json).

For a writable dataset, declare `writable: true` with the complete shareable schema and omit `fields`. Consumer edits require their own `datasets.write` grant and a matching current revision. `write(rows,revision,'append')` or `'replace'` modifies the shared snapshot only. The owner chooses how to incorporate changes into private records. To move a permitted view into a private collection, validate and map its rows to `data.import`. Use an explicit save or publish step for the reverse direction.

## Read and subscribe

Discover contracts with `lab.apps.list()`, `lab.datasets.list()` and `lab.actions.list()`. Show the provider app, schema and version. Resolve ambiguous names with a user choice. Declare `datasets.read`, then pass the selected opaque provider ID.

```ts
type Total = { category: string; amount: number }
async function readTotals(provider: string) {
  const view = lab.datasets.open<Total>('finance.totals', 1, provider)
  const page = await view.read({ orderBy: 'amount', descending: true, limit: 20 })
  return { rows: page.rows, revision: page.revision, source: page.source, at: page.updated }
}
```

Use `view.subscribe(refresh)` and its cleanup. Clear old data on changes to access or contributor identity. Read quietly with `view.read({}, {ifGranted:true})` on subsequent refreshes. Offer **Reconnect** on loss of access. Never turn a background refresh into repeated dialogs. If the owner removes a view, hide its data and offer to remove the widget.

## Publish a query

An action is a host-executed query over an explicitly published snapshot. It can filter by equality, prefix or containment, project fields, group rows, aggregate and limit results. For an example, inspect `documents.search` in the [manifest](../apps/documents/manifest.json) and its [consumer](../apps/dashboard/app.tsx). Declare `actions.publish`, a `kind: "action"`, a closed row schema, optional input schema and filter, then publish rows using `lab.actions.publish`. Specify a result contract version. Call `actions.invoke` or `actions.bind<Input,Output>(name,version,provider)` from the consuming app, with `actions.invoke` declared. Include cancellation or timeout options as needed.

Lab executes the query while the owner's window is closed. It never starts the owner's code or borrows its agent, network, files or credentials. Calls cannot chain arbitrary handlers. The broker binds permissions to both parties and the contract. Self references and circular requests are rejected. Opening a contributor through `lab.apps.open` is a separate navigation action.

An update preserving the public contract can preserve the view and reader access. Changing the schema, projection, query, access or version invalidates the old contract. Review grants in **Connections** after upgrades or recovery. The owner can revoke readers or withdraw a publication. A removed provider no longer supplies live results. Revocation prevents future access but cannot recall data already copied by an authorized reader.
