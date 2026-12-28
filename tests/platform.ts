import { rm as removeFixture } from 'node:fs/promises'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Registry } from '../src/core/registry'
import { policyFor } from '../src/core/policy'
import { Connectors } from '../src/core/connectors'
import { Gateway } from '../src/agents'
import { Broker, type Caller } from '../src/core/broker'
import { starter, type Manifest, type Target } from '../src/shared/project'
import { hashSource } from '../src/core/build'
import { validateManifest } from '../src/core/manifest'
import type { Choice } from '../src/shared/types'
import type { Hooks } from '../src/core/adapter'
export function platform(
  profile: 'Personal' | 'Work' = 'Personal',
  policyDoc?: string,
  overrides: Partial<Hooks> = {},
  keys?: ConstructorParameters<typeof Gateway>[2],
) {
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'ArtifactsLab-test-contracts-'))
  const policy = policyFor(profile, root, policyDoc)
  const db = new Registry(policy),
    gateway = new Gateway(join(policy.storage, 'Sessions'), policy, keys)
  const mcp = new Connectors(db, gateway)
  let win = 0,
    key = 0
  const noop = () => {}
  const broker = new Broker(db, mcp, gateway, {
    changed: noop,
    attention: noop,
    approvals: noop,
    storage: noop,
    native: async () => null,
    ...overrides,
  })
  function install(fields: Partial<Manifest> = {}, existing?: string) {
    const id = existing || db.add('Example', { provider: 'codex' }).id
    const source = { ...starter, manifest: { ...starter.manifest, ...fields } }
    validateManifest(source.manifest)
    const hash = hashSource(source)
    db.publishDraft(id, { source, hash, js: '/* test */' }, 'Test app')
    db.release(id, hash)
    return id
  }
  function view(appId: string, target: Target = 'installed') {
    const abort = new AbortController(),
      p = db.require('project', appId)
    const caller: Caller = {
      hash: p.installed!.hash,
      appId,
      target,
      windowId: ++win,
      signal: abort.signal,
      focused: () => true,
      activated: () => true,
      delta: noop,
    }
    return {
      caller,
      abort,
      request: (id: string, input: Record<string, unknown> = {}, timeout?: number) =>
        broker.invoke(caller, id, input, ++key, timeout),
    }
  }
  async function respond(choice: Choice = 'allow') {
    for (let i = 0; i < 100 && !broker.approvals().length; i++)
      await new Promise((r) => setTimeout(r, 5))
    const a = broker.approvals()[0]
    if (!a) throw Error('Missing approval')
    broker.respond(a.id, choice)
    return a
  }
  const close = async () => {
    await mcp.close()
    db.close()
    if (root.startsWith(join(realpathSync.native(tmpdir()), 'ArtifactsLab-test-contracts-')))
      await removeFixture(root, { recursive: true, force: true, maxRetries: 9, retryDelay: 200 })
  }
  return { root, policy, db, gateway, mcp, broker, install, view, respond, close }
}
