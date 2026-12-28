// Local measurements, not fixed gates. Requires npm run build and npm run apps.
import { platform } from './platform.ts'
import { obj, label, n } from '../src/contracts/schema.ts'
import { compile, unpack } from '../src/core/build.ts'
import { embedLocal } from '../src/core/local-embeddings.ts'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const lab = platform()
const readings = { node: process.version, platform: process.platform, units: 'ms' }
async function measure(label, count, action) {
  const values = []
  for (let i = 0; i < count; i++) {
    const start = performance.now()
    await action(i)
    values.push(+(performance.now() - start).toFixed(2))
  }
  values.sort((a, b) => a - b)
  readings[label] = { n: count, median: values[Math.floor(count / 2)], max: values.at(-1) }
  console.log(label, readings[label])
}
try {
  const name = 'Quota'
  const quota = unpack(readFileSync('release/Applications/' + name + '.artifact.json', 'utf8'))
  const check = async () =>
    assert.ok(
      (
        await compile(quota, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), lab.root)
      ).js.includes('__mount'),
    )
  await measure('compileQuotaFreshWorker', 1, check)
  await measure('compileQuotaReusedWorker', 5, check)
  const passage =
    'The shipment includes four editions and the invoice is due in June. Review the printing schedule before that date.'
  const vector = async () =>
    assert.equal(
      (await embedLocal(Array(16).fill(passage), new AbortController().signal)).vectors.length,
      16,
    )
  await measure('offlineModelFirst16', 1, vector)
  await measure('offlineModelNext16', 11, vector)
  const collection = 'expenses'
  const owner = lab.install({
    collections: {
      expenses: {
        version: 1,
        schema: obj({ category: label, amount: n, details: label }),
        indexes: ['category'],
      },
    },
  })
  const { request } = lab.view(owner)
  await measure('add250', 20, async (i) => {
    await request('data.transaction', {
      changes: Array.from({ length: 250 }, (_, j) => ({
        op: 'insert',
        collection,
        value: {
          category: 'Group ' + (j % 10),
          amount: i * 250 + j + 1,
          details: 'Press and distribution',
        },
      })),
    })
  })
  await measure('indexedGroupPage', 21, async () => {
    const page = await request('data.query', {
      collection,
      where: [{ field: 'category', op: '=', value: 'Group 7' }],
      limit: 25,
    })
    assert.equal(page.total, 500)
    assert.equal(page.rows.length, 25)
  })
  await measure('groupAll', 11, async () => {
    const groups = await request('data.aggregate', {
      collection,
      groupBy: 'category',
      operation: 'sum',
      field: 'amount',
    })
    assert.equal(groups.length, 10)
    assert.equal(
      groups.reduce((sum, g) => sum + g.value, 0),
      12502500,
    )
  })
  await measure('searchText', 11, async () => {
    assert.equal((await request('search.text', { collection, query: 'press', limit: 20 })).length, 20)
  })
  mkdirSync('evidence', { recursive: true })
  writeFileSync('evidence/perf-2.json', JSON.stringify(readings, null, 2))
} finally {
  await lab.close()
}
