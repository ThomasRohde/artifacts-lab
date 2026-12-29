// Connect by previously resolved IP, so a DNS failure cannot pass as a
// successful firewall test. Never send tokens or an HTTP request.
import { lookup } from 'node:dns/promises'
import { connect } from 'node:net'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const [phase, report] = process.argv.slice(2)
const targets = [
  'github.com',
  'api.github.com',
  'raw.githubusercontent.com',
  'codeload.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'registry.npmjs.org',
]
const probe = (address) =>
  new Promise((resolve) => {
    const socket = connect({ host: address, port: 443 })
    const done = (state) => {
      socket.destroy()
      resolve(state)
    }
    socket.once('connect', () => done('connected'))
    socket.once('error', (e) => done(e.code))
    socket.setTimeout(5000, () => done('timeout'))
  })
const checks =
  phase === 'before'
    ? await Promise.all(
        targets.map(async (host) => {
          const { address } = await lookup(host, { family: 4 })
          return { host, address }
        }),
      )
    : JSON.parse(readFileSync(report, 'utf8'))
assert.deepEqual(
  checks.map((item) => item.host),
  targets,
)
await Promise.all(
  checks.map(async (item) => {
    item[phase] = await probe(item.address)
  }),
)
writeFileSync(report, JSON.stringify(checks, null, 2))
for (const row of checks) {
  console.log(phase, row.host, row.address, row[phase])
  if (phase === 'before') assert.equal(row[phase], 'connected', row.host)
  else assert.notEqual(row[phase], 'connected', row.host)
}
