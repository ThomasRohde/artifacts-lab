// Read-only account probes. Never print identities, counters, tool metadata or transcripts.
import { platform } from './platform'
const t = platform()
try {
  const required = ['ai.usage.read', 'ai.usage.history']
  const view = t.view(t.install({ capabilities: { required, optional: [] } }))
  await t.gateway.discover()
  for (const a of t.gateway.agents.values())
    console.log(
      a.id,
      a.version,
      'identity confirmed',
      !!a.identity,
      'eligible',
      a.available,
      'models',
      a.models.length,
      'status',
      a.status || '—',
    )
  const sources = await view.request('ai.usage.sources')
  for (const src of sources) {
    for (const mode of src.supports) {
      const work = view
        .request(mode === 'history' ? 'ai.usage.history' : 'ai.usage.read', { source: src.id })
        .then((result) => ({
          windows: result.windows?.length,
          dates: result.days?.length,
          plan: !!result.plan,
        }))
        .catch((e) => ({ code: e.code }))
      const decision = await Promise.race([work, t.respond('once').then(() => work)])
      console.log(src.name, mode, decision)
    }
  }
} finally {
  await t.close()
}
