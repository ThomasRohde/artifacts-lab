// Make two synthetic applications ahead of the checkout-free Windows test.
// No UI, credentials, actual notifications or host services are used here.
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Registry } from '../src/core/registry'
import { policyFor } from '../src/core/policy'
import { unpack, compile } from '../src/core/build'
import { Broker } from '../src/core/broker'
import { Connectors } from '../src/core/connectors'
import { Gateway } from '../src/agents'

const dest = resolve('out/registry-fixtures')
mkdirSync(dest, { recursive: true })
const root = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-seed-'))
try {
  for (const profile of ['Work', 'Personal'] as const) {
    const policy = policyFor(profile, root)
    const name = profile + ' roast'
    const source = unpack(readFileSync('examples/v2/Daybreak.artifact.json', 'utf8'))
    source.manifest.background = true
    source.manifest.capabilities!.optional = ['notifications.show']
    const bundle = await compile(source, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), root)
    const db = new Registry(policy)
    try {
      const p = db.add('Registry test', { provider: profile === 'Work' ? 'copilot' : 'codex' })
      db.publishDraft(p.id, bundle, 'Synthetic registry app')
      db.release(p.id, bundle.hash)
      db.write(p.id, 'installed', 'brews', [
        { id: 'one', name, beans: 18, method: 'Pour over', ratio: 16, water: 288, date: '2026-01-01' },
      ])
      db.saveSettings({ ...db.settings(), theme: profile === 'Work' ? 'Dark' : 'Light', desktop: false })
      const mcp = new Connectors(db)
      const noop = () => {}
      const broker = new Broker(db, mcp, new Gateway(join(policy.storage, 'test'), policy), {
        storage: noop,
        changed: noop,
        approvals: noop,
        native: async () => null,
      })
      const task = broker.invoke(
        {
          appId: p.id,
          target: 'installed',
          windowId: 1,
          hash: bundle.hash,
          signal: AbortSignal.timeout(4000),
          focused: () => true,
          delta: noop,
        },
        'notifications.show',
        { title: 'Fixture', body: 'No operating system notifications' },
      )
      const approval = broker.approvals()[0]
      if (approval) broker.respond(approval.id, 'allow')
      await task
      const grant = db.all('grant', p.id).find((g) => g.capability === 'notifications.show')
      assert.ok(grant)
      const schedule = () =>
        broker.flows.save(p.id, {
          name: 'Startup record',
          trigger: { type: 'startup' },
          steps: [{ id: 'save', capability: 'data.set', input: { key: 'started', value: 'Personal' } }],
        })
      if (profile === 'Personal') schedule()
      else assert.throws(schedule)
      await mcp.close()
      writeFileSync(join(dest, profile + '.json'), JSON.stringify({ name, id: p.id, hash: bundle.hash, grant }))
      console.log(profile, 'fixture', p.id)
    } finally {
      db.close()
    }
    const file = join(dest, profile)
    copyFileSync(join(policy.storage, 'library.sqlite'), file + '.sqlite')
  }
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })
}
