// Opt in to one synthetic prompt through Personal Codex only. This never runs
// generated code or approves a native operation. Review the resulting package
// in an isolated Lab profile before using it.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { platform } from './platform.ts'
import { StudioService } from '../src/core/studio.ts'
import { archive } from '../src/core/build.ts'
if (!process.argv.includes('--reply-codex')) throw Error('Explicit subscription turn required')
const f = platform()
try {
  const { db, gateway } = f
  f.policy.providers = ['codex']
  f.policy.codexTools = false
  const agent = (await gateway.discover()).find((a) => a.id === 'codex')
  assert.ok(
    agent.available && agent.auth.startsWith('ChatGPT') && agent.identity,
    'ChatGPT session required',
  )
  const model = agent.models.find((m) => m.default)
  assert.ok(model)
  const route = gateway.route({
    provider: 'codex',
    model: model.id,
    effort: model.efforts.includes('low') ? 'low' : undefined,
  })
  assert.ok(!route.keyId && gateway.billing(route).cost === 'Subscription')
  const original = gateway.turn.bind(gateway)
  let calls = 0
  gateway.turn = async (t) => {
    assert.equal(++calls, 1, 'This opt-in test allows only one turn')
    assert.equal(t.identity, route.identity)
    assert.equal(t.provider, 'codex')
    assert.equal(t.images.length, 0)
    assert.ok(!t.keyId && gateway.billing(t).cost === 'Subscription')
    assert.match(t.system, /lab\.pc\.execute/)
    console.log('One Personal Codex subscription turn, no media or other application context')
    return original({ ...t, signal: AbortSignal.any([t.signal, AbortSignal.timeout(160000)]) })
  }
  const studio = new StudioService(db, gateway, {
    compiler: resolve('node_modules/@esbuild/win32-x64/esbuild.exe'),
    cwd: f.root,
    dir: resolve('dist'),
    check: async () => ['Desktop render requires separate review'],
    capture: async () => undefined,
    stream: () => {},
    changed: () => {},
    refresh: async () => {},
  })
  const id = studio.create(
    {
      text: 'Build a tiny Windows utility called Core Count. One button labelled Check CPU should read my actual logical CPU count with a small PowerShell script packaged in the app. Show the number, a concise declined state and a clear simulation label in preview. No automatic checks, elevation, external calls or system changes. Keep it simple.',
      media: [],
    },
    route,
  )
  while (studio.busy) await delay(400)
  const project = db.require('project', id)
  assert.equal(calls, 1)
  if (!project.draftHash)
    throw new Error('No draft: ' + String(project.failed || 'Check generation').slice(0, 200))
  const source = db.bundle(project.draftHash).source
  assert.equal(db.all('grant').length, 0)
  assert.ok(source.manifest.pc?.operations.length)
  mkdirSync('.local', { recursive: true })
  writeFileSync('.local/studio-generation.artifact.json', archive(source), { flag: 'wx' })
  console.log(
    'PASS Created a new package through Studio with no PC grants. Read the source before testing.',
  )
} finally {
  await f.close()
}
