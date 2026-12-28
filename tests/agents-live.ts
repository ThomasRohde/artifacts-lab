// Deliberate opt-in only. One reply per requested development agent, never a key,
// real user content, provider switch or automatic retry.
import assert from 'node:assert/strict'
import { platform } from './platform'
import { providers } from '../src/shared/agent'

const x = platform()
try {
  const entries = await x.gateway.discover()
  for (const provider of providers) {
    const a = entries.find((x) => x.id === provider)!
    console.log(provider, a.version, {
      identityDisclosed: !!a.identity,
      available: a.available,
      status: a.status || '—',
      models: a.models.length,
      options: a.id === 'agy' ? a.models.map((x) => [x.name, x.efforts.join('/')]) : undefined,
    })
    if (!a.available || !process.argv.includes('--reply-' + provider)) continue
    const model = a.models.find((x) =>
      provider === 'agy'
        ? /gemini.*(?:neon|flash|hydrogen|helium)/i.test(x.name + ' ' + x.id) &&
          (x.efforts.includes('low') || /low/i.test(x.name + ' ' + x.id))
        : provider === 'claude'
          ? x.id === 'haiku'
          : !!x.default,
    )
    assert.ok(model, 'No eligible model selected, no request sent')
    const route = x.gateway.route({ provider, model: model.id })
    const bill = x.gateway.billing(route)
    assert.ok(!route.keyId && ['Google quota', 'Copilot allowance', 'Subscription'].includes(bill.cost))
    const events: string[] = []
    const text = await x.gateway.turn({
      ...route,
      system: 'Reply in plain text with just the requested word. Do not use any tools.',
      prompt: 'Reply only with the word READY.',
      images: [],
      effort: model.efforts.includes('low') ? 'low' : undefined,
      signal: AbortSignal.timeout(60000),
      emit: (e) => events.push(e.kind),
    })
    console.log(provider, model.name, bill.cost, 'identity reported', !!a.identity, 'event types', [
      ...new Set(events),
    ])
    assert.match(text.trim(), /^READY[.!]?$/i)
    assert.ok(events.includes('delta') && events.includes('session') && !events.includes('tool'))
    assert.ok(a.verified && a.authorized)
  }
} finally {
  await x.close()
}
