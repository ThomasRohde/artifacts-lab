import type { Router } from './router'
import { opaque } from '../core/meter'

type Health = {
  status: string
  enabled?: boolean
  installed: boolean
  queued: number
  dead: number
  full: boolean
}
type Problem = 'endpoint' | 'queue' | 'hooks'
type Last = { delivered: number; problems: Problem[] }

// A stable row per service. State transitions survive restarts so dismissal
// isn't undone by a new sample. Only the Gateway diagnostics carry detail.
export class GatewayActivity {
  private last: Record<string, Last>
  constructor(
    private router: Router,
    private health: (app: string) => Health[],
  ) {
    this.last = router.store.get('activity', {})
  }
  forget(id: string) {
    delete this.last[id]
    this.router.store.set('activity', this.last)
    this.router.db.activity.resolve(id, ['gateway'])
  }
  update(endpoint = '') {
    const r = this.router,
      db = r.db
    let dirty = false
    for (const s of r.services.values()) {
      const state = this.last[s.id] || { delivered: 0, problems: [] }
      const integrations =
        r.settings.enabled && !r.settings.paused.includes(s.id)
          ? this.health(s.id).filter((v) => v.status !== 'Access removed')
          : []
      const checks: Problem[] = []
      if (endpoint && r.settings.enabled) checks.push('endpoint')
      if (
        integrations.some(
          (x) => x.full || x.dead || x.queued >= 192 || x.status === 'Queue could not be delivered',
        )
      )
        checks.push('queue')
      if (
        integrations.some(
          (x) =>
            (x.enabled && !x.installed) ||
            [
              'Review access',
              'Repair hooks',
              'Check service and access',
              'Repair the local helper',
            ].includes(x.status),
        )
      )
        checks.push('hooks')
      for (const reason of new Set([...checks, ...state.problems])) {
        const active = checks.includes(reason)
        if (active === state.problems.includes(reason)) continue
        const facts = { source: 'gateway' as const, gateway: reason, scope: reason }
        if (active) db.log('error', 'Gateway', '', s.id, { facts })
        else db.activity.recover(s.id, facts)
        dirty = true
      }
      const delivered = r.metrics(s.id).delivered
      if (delivered !== state.delivered) {
        db.activity.record({
          id: opaque('gateway', s.id),
          at: Date.now(),
          kind: 'done',
          title: 'Gateway',
          detail: '',
          appId: s.id,
          facts: {
            source: 'gateway',
            scope: 'aggregate',
            gateway: 'aggregate',
            delivered,
            repositories: integrations.length,
          },
        })
        dirty = true
      }
      this.last[s.id] = { problems: checks, delivered }
    }
    if (dirty) {
      r.store.set('activity', this.last)
      r.changed()
    }
  }
}
