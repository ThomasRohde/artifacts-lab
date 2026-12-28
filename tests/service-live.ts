// Opt-in. Checks stored Google service types only and reads issues on the public product repository.
import assert from 'node:assert/strict'
import { platform } from './platform'
if (!process.argv.includes('--public-read'))
  throw Error('Use --public-read to authorize public issue metadata and local service discovery.')
const x = platform()
try {
  const services = x.broker.services
  if (services.state().gog) {
    await services.google(true, AbortSignal.timeout(14000))
    console.log(
      'Google CLI enabled service types only',
      services.state().google?.map((a) => a.permissions),
    )
  }
  await services.github(true, AbortSignal.timeout(18000))
  const capability = 'repositories.issues.read'
  const v = x.view(x.install({ capabilities: { required: [capability], optional: [] } }))
  const [link] = await v.request('connections.list', { capability })
  assert.ok(link.connected)
  const reading = v.request(capability, {
    connection: link.id,
    repository: 'ThomasRohde/artifacts-lab',
    state: 'all',
    limit: 3,
  })
  await x.respond('once')
  const items = await reading
  assert.ok(Array.isArray(items))
  console.log(
    'GitHub CLI public issue read succeeded',
    items.length,
    'results, identities and contents omitted',
  )
} finally {
  await x.close()
}
