import type { Issue } from '../shared/activity'
export type Withdraw = () => void

// The tray and in-app centre always have the complete list. Native toasts are
// an edge notification, not another queue. Never replay a backlog on startup.
export class Notices {
  private known: Set<string>
  private visible = new Map<string, Withdraw>()
  private times: number[] = []
  constructor(initial: Issue[] = []) {
    this.known = new Set(initial.map((x) => x.id))
  }
  update(issues: Issue[], enabled: boolean, show: (issue: Issue) => Withdraw | void, now = Date.now()) {
    const current = new Set(issues.filter((x) => !x.seen).map((x) => x.id))
    for (const [id, close] of this.visible) {
      if (!enabled || !current.has(id)) {
        this.visible.delete(id)
        close()
      }
    }
    const next = issues.find((x) => !x.seen && !this.known.has(x.id))
    this.known = new Set(issues.map((x) => x.id))
    this.times = this.times.filter((t) => now - t < 60000)
    if (!enabled || !next || this.times.length >= 3 || now - (this.times.at(-1) ?? -Infinity) < 5000)
      return
    this.times.push(now)
    const close = show(next)
    if (close) this.visible.set(next.id, close)
  }
  close() {
    for (const withdraw of this.visible.values()) withdraw()
    this.visible.clear()
  }
}
