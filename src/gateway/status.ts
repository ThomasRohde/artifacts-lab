import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { description } from '../contracts/surface'
import type { Registration, Router, ClientType } from './router'
import type { RepositoryLinks } from './hooks'
const interfaces: ClientType[] = ['cli', 'http', 'mcp', 'repository', 'artifact']
export function repositoryInfo(
  router: Router,
  id: string,
  links: RepositoryLinks,
  queueFor: (r: Registration) => { queued: number; dead: number; full: boolean },
) {
  router.service(id)
  return [...router.clients.values()]
    .filter((r) => r.type === 'repository' && r.grants[0]?.app === id)
    .map((r) => {
      const installed = links.inspect(r)
      const queue = queueFor(r)
      const access = !r.revoked && router.permitted(r, r.grants[0]) && router.allowed(r.type)
      return {
        id: r.repository,
        name: r.label,
        agent: r.agent,
        installed,
        enabled: r.enabled && access && !router.settings.paused.includes(id),
        connected: r.lastEvent || null,
        last: r.lastEvent || null,
        created: r.created,
        files: !!r.files,
        excluded: r.excluded || [],
        ...queue,
        status: r.revoked
          ? 'Access removed'
          : !access
            ? 'Review access'
            : !r.enabled
              ? 'Paused'
              : !installed
                ? 'Repair hooks'
                : r.error ||
                  (queue.full
                    ? 'Queue full'
                    : queue.dead
                      ? 'Check delivery'
                      : queue.queued
                        ? 'Catching up'
                        : r.lastEvent
                          ? 'Receiving'
                          : 'Waiting for ' + r.agent),
      }
    })
}
export function gatewayStatus(
  router: Router,
  host: { root: string; exe: string; connected: (id: string) => number },
  http: { port: number; streams: number; connected: (id: string) => number },
  info: (id: string) => ReturnType<typeof repositoryInfo>,
  canWake: boolean,
  problem: string,
) {
  const basic = router.status()
  const services = basic.services.map((v) => {
    const s = router.service(v.id)
    return {
      ...v,
      revision: s.fingerprint,
      background: s.spec.background,
      maximum: Math.min(s.spec.retentionDays, router.policy.gateway?.retentionDays || 365),
      maxEvents: s.spec.maxEvents,
      open: router.opened(v.id),
      repositories: info(v.id),
      capabilities: s.spec.capabilities.map((c) => ({
        ...description(c, s.spec),
        discoverable: c.discoverable,
        development: !!c.preset,
        allowed:
          (c.handler !== 'pc' || router.nativeAvailable(s.id, c.operation)) &&
          (router.policy.profile === 'Personal' ||
            !!router.policy.gateway?.capabilities.some(
              (k) => k === c.name || k === s.id + '/' + c.name,
            )),
      })),
    }
  })
  const clients = [...router.clients.values()].map((r) => {
    const {
      id,
      label,
      type,
      grants,
      created,
      last,
      expires,
      enabled,
      repository,
      directory,
      revoked,
      error,
    } = r
    let preferred = false
    const path = join(host.root, type + '.default')
    try {
      preferred = existsSync(path) && readFileSync(path, 'utf8') === id
    } catch {
      preferred = false
    }
    return {
      id,
      label,
      type,
      grants: grants.map((g) => ({ ...g, valid: router.permitted(r, { ...g, mode: 'always' }) })),
      created,
      last,
      expires,
      enabled,
      repository,
      directory,
      revoked,
      error,
      connected: host.connected(id) + http.connected(id),
      subscriptions: router.subscriptions(id),
      preferred,
      yolo: router.settings.yolo.includes(id),
    }
  })
  return {
    ...basic,
    services,
    clients,
    settings: structuredClone(router.settings),
    allowed: interfaces.filter((i) => router.allowed(i)),
    background: router.policy.background,
    allowYolo: router.policy.yolo && router.policy.profile === 'Personal',
    canWake: canWake,
    retention: router.policy.gateway?.retentionDays || 365,
    problem: problem,
    helper: host.exe,
    port: http.port,
    streams: http.streams,
  }
}
