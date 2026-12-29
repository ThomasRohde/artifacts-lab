import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Registry } from '../src/core/registry'
import { policyFor } from '../src/core/policy'
import { developmentRoute } from '../src/shared/agent'
import { starter } from '../src/shared/project'
import { surface, changeSchema } from '../src/contracts/surface'
import { obj, s } from '../src/contracts/schema'
import { Router, type ClientType, type Registration } from '../src/gateway/router'
import { PipeHost, uid } from '../src/gateway/pipe'
import { mcpChannel } from '../src/gateway/mcp'
import { Loopback } from '../src/gateway/http'
import { RepositoryLinks } from '../src/gateway/hooks'
import { hashSource } from '../src/core/build'

export const sample = surface.parse({
  version: 1,
  background: true,
  capabilities: [
    {
      name: 'activity',
      kind: 'event',
      handler: 'append',
      preset: 'development',
      notify: [{ topic: 'changed' }],
    },
    { name: 'changed', kind: 'topic', handler: 'publish', inputSchema: changeSchema },
    { name: 'summary', kind: 'query', handler: 'summary', source: 'activity' },
    { name: 'groups', kind: 'query', handler: 'groups', source: 'activity', groupBy: 'tool' },
    { name: 'events', kind: 'query', handler: 'list', source: 'activity' },
    { name: 'snapshot', kind: 'resource', handler: 'summary', source: 'activity' },
    {
      name: 'save',
      kind: 'action',
      handler: 'upsert',
      key: 'label',
      inputSchema: obj({ label: s(60, 1), note: s(500) }),
    },
    { name: 'notes', kind: 'query', handler: 'list', source: 'save' },
  ].map((c) => ({ ...c, version: 1, title: c.name, description: 'Use ' + c.name })),
})
export function fixture(
  profile: 'Personal' | 'Work' = 'Personal',
  policy?: string,
  // A hosted Windows TEMP may be an alias. Create an actual physical checkout,
  // as in the other Windows fixtures. Never normalize a submitted repo for it.
  base = mkdtempSync(join(realpathSync.native(tmpdir()), 'Gateway Ø ')),
) {
  const db = new Registry(policyFor(profile, base, policy))
  function install(name = 'Observatory', spec = sample, id?: string) {
    const project = id ? db.require('project', id) : db.add('Example', developmentRoute(db.settings()))
    const source = {
      ...starter,
      manifest: { ...starter.manifest, sdkVersion: 2 as const, name, gateway: spec },
    }
    const hash = hashSource(source)
    db.publishDraft(project.id, { hash, source, js: '' }, 'Fixture')
    db.release(project.id, hash)
    return project.id
  }
  const app = install()
  const router = new Router(db)
  router.settings.enabled = true
  router.settings.http = true
  const secrets = new Map<string, string>()
  const host = new PipeHost(router, () => resolve('dist', 'LabGateway.exe'), {
    async seal(key) {
      const i = uid()
      secrets.set(i, key)
      return i
    },
    async open(i) {
      return secrets.get(i)!
    },
  })
  host.mcp = (...args) => mcpChannel(router, ...args)
  const http = new Loopback(host)
  const links = new RepositoryLinks(host)
  function client(type: ClientType = 'cli', names = ['summary', 'activity'], owner = app): Registration {
    return {
      id: uid(),
      label: 'Fixture',
      type,
      created: Date.now(),
      enabled: true,
      grants: names.map((n) => router.grant(owner, n)),
    }
  }
  function close() {
    http.close()
    host.close()
    db.close()
    rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  return { app, base, db, install, router, host, http, links, client, close }
}
export const tool = {
  phase: 'PostToolUse',
  agent: 'Codex',
  tool: 'Shell',
  category: 'Tests',
  session: 's1',
  outcome: 'failure',
}
