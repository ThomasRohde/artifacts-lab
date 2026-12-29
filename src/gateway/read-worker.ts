// One on-demand, read-only analytics worker per busy profile. No guest code,
// SQL, database handles or filesystem paths are accepted from applications.
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { EventStore, failure } from './store'
import type { ReadJob } from './reads'
const sql = new DatabaseSync(workerData, { readOnly: true, allowExtension: false })
sql.exec(
  'PRAGMA query_only=ON;PRAGMA busy_timeout=1000;PRAGMA trusted_schema=OFF;PRAGMA cache_size=-12288',
)
const store = new EventStore(sql, true)
parentPort!.on('message', ({ service, contract, input, scope }: ReadJob) => {
  try {
    const value = store.read(service, contract, input, scope)
    parentPort!.postMessage({ value })
  } catch (e) {
    parentPort!.postMessage({ error: failure(e) })
  }
})
