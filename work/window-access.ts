import { randomBytes } from 'node:crypto'

// A new standalone window has no sessionStorage. Associate a non-exportable
// browser key with an already authorized session, in memory only. Closing the
// server, revoking the session or reaching its original deadline ends access.
export function windowAccess(active: (session: string) => boolean) {
  type Binding = { session: string; key: CryptoKey; challenges: Map<string, number> }
  const bindings = new Map<string, Binding>()
  function unlink(session: string) {
    for (const [id, binding] of bindings) if (binding.session === session) bindings.delete(id)
  }
  async function link(session: string, id: unknown) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9+/]{87}=$/.test(id)) return false
    if (bindings.get(id)?.session === session && active(session)) return true
    const key = await crypto.subtle.importKey(
      'raw',
      Buffer.from(id, 'base64'),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    )
    if (!active(session)) return false
    unlink(session)
    bindings.set(id, { session, key, challenges: new Map() })
    return true
  }
  function challenge(id: string) {
    const binding = bindings.get(id)
    if (!binding || !active(binding.session)) return
    const now = Date.now()
    for (const [value, until] of binding.challenges) if (until <= now) binding.challenges.delete(value)
    if (binding.challenges.size >= 16) return
    const value = 'artifacts-lab/standalone/' + randomBytes(32).toString('base64url')
    binding.challenges.set(value, now + 15000)
    return value
  }
  async function resume(id: string, value: string, signature: string) {
    const binding = bindings.get(id)
    const until = binding?.challenges.get(value)
    if (!binding || !until) return
    binding.challenges.delete(value)
    if (until <= Date.now() || typeof signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(signature))
      return
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      binding.key,
      Buffer.from(signature, 'base64'),
      new TextEncoder().encode(value),
    )
    if (valid && bindings.get(id) === binding && active(binding.session)) return binding.session
  }
  return { link, unlink, challenge, resume }
}
