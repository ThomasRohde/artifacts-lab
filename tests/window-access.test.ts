import assert from 'node:assert/strict'
import { test } from 'node:test'
import { windowAccess } from '../work/window-access'

async function browser() {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ])
  const id = Buffer.from(await crypto.subtle.exportKey('raw', keys.publicKey)).toString('base64')
  async function sign(challenge: string) {
    return Buffer.from(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        keys.privateKey,
        new TextEncoder().encode(challenge),
      ),
    ).toString('base64')
  }
  return { id, sign }
}

test('standalone windows need a current session and a one-time proof from the enrolled browser', async () => {
  const [a, b] = await Promise.all([browser(), browser()])
  const live = new Set(['first', 'second'])
  const server = windowAccess((id) => live.has(id))
  assert.equal(await server.link('expired', a.id), false)
  assert.equal(await server.link('first', 'unknown'), false)
  assert.equal(server.challenge(a.id), undefined)
  assert.ok(await server.link('first', a.id))
  assert.ok(await server.link('second', b.id))
  const challenge = server.challenge(a.id)!
  const signature = await a.sign(challenge)
  assert.equal(await server.resume(b.id, challenge, signature), undefined)
  assert.equal(await server.resume(a.id, challenge, signature), 'first')
  assert.equal(await server.resume(a.id, challenge, signature), undefined)
  const bad = server.challenge(b.id)!
  assert.equal(await server.resume(b.id, bad, await a.sign(bad)), undefined)
  assert.equal(await server.resume(b.id, bad, await b.sign(bad)), undefined)
  const revoked = server.challenge(a.id)!
  server.unlink('first')
  assert.equal(await server.resume(a.id, revoked, await a.sign(revoked)), undefined)
  const expiring = server.challenge(b.id)!
  live.clear()
  assert.equal(await server.resume(b.id, expiring, await b.sign(expiring)), undefined)
  assert.equal(server.challenge(b.id), undefined)
})

test('in-flight requests cannot move between sessions, replay in parallel, or outlive the deadline', async (t) => {
  const a = await browser()
  const server = windowAccess(() => true)
  await server.link('original', a.id)
  const original = server.challenge(a.id)!
  await server.link('current', a.id)
  assert.equal(await server.resume(a.id, original, await a.sign(original)), undefined)
  const current = server.challenge(a.id)!
  const signed = await a.sign(current)
  const responses = await Promise.all([
    server.resume(a.id, current, signed),
    server.resume(a.id, current, signed),
  ])
  assert.deepEqual(responses.filter(Boolean), ['current'])
  const stale = server.challenge(a.id)!
  for (let i = 1; i < 16; ++i) assert.ok(server.challenge(a.id))
  assert.equal(server.challenge(a.id), undefined)
  const future = Date.now() + 16000
  t.mock.method(Date, 'now', () => future)
  assert.equal(await server.resume(a.id, stale, await a.sign(stale)), undefined)
  assert.ok(server.challenge(a.id))
})
