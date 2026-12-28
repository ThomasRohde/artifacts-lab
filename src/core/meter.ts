import type { AgentSettings, ProviderEvent } from '../shared/agent'
import type { Registry } from './registry'
import { digest } from './build'
export const opaque = (...parts: unknown[]) => 'ref_' + digest(JSON.stringify(parts)).slice(0, 32)
export const meterKey = (s: AgentSettings) =>
  opaque('meter', s.provider, s.keyId || s.identity || 'unconfirmed')
export const mediaKey = (id: string, model: string) => opaque('meter', 'media', id, model)

export function initMetrics(db: Registry) {
  db.db.exec(`CREATE TABLE IF NOT EXISTS ai_meter(account TEXT NOT NULL, day TEXT NOT NULL,
    requests INTEGER NOT NULL, tokens INTEGER, reports INTEGER NOT NULL,
    estimatedUSD REAL, estimates INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(account,day));
    DELETE FROM ai_meter WHERE day < date('now','-366 days');`)
  if (!db.db.prepare("SELECT 1 FROM pragma_table_info('ai_meter') WHERE name='estimatedUSD'").get()) {
    db.atomic(() => {
      db.db.exec(
        'ALTER TABLE ai_meter ADD COLUMN estimatedUSD REAL; ALTER TABLE ai_meter ADD COLUMN estimates INTEGER NOT NULL DEFAULT 0;',
      )
    })
  }
}

// An incomplete day still has a request count. Avoid adding mixed units, projecting
// an estimate across missing reports or treating a context window as token use.
export function recordCompletion(db: Registry, meter: string, count?: unknown, estimate?: number) {
  const tokens = typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null
  const usd = typeof estimate === 'number' && Number.isFinite(estimate) && estimate > 0 ? estimate : null
  db.db
    .prepare(
      `INSERT INTO ai_meter(account,day,requests,tokens,reports,estimatedUSD,estimates)
    VALUES(?,date('now'),1,?,?,?,?) ON CONFLICT(account,day) DO UPDATE SET
    requests=requests+1,tokens=coalesce(tokens,0)+coalesce(excluded.tokens,0),reports=reports+excluded.reports,
    estimatedUSD=coalesce(estimatedUSD,0)+coalesce(excluded.estimatedUSD,0),estimates=estimates+excluded.estimates`,
    )
    .run(meter, tokens, tokens === null ? 0 : 1, usd, usd === null ? 0 : 1)
}
export function recordTurn(
  db: Registry,
  s: AgentSettings,
  usage?: Extract<ProviderEvent, { kind: 'usage' }>,
) {
  recordCompletion(
    db,
    meterKey(s),
    s.provider === 'agy' ? undefined : usage?.tokens,
    usage?.estimatedCostUSD,
  )
}
export function observedDays(db: Registry, meter: string, since: string) {
  return db.db
    .prepare(
      `SELECT day AS date, requests,
      CASE WHEN reports=requests THEN tokens END AS tokens,
      CASE WHEN estimates=requests THEN estimatedUSD END AS estimatedCostUSD
      FROM ai_meter WHERE account=? AND day>=? ORDER BY day`,
    )
    .all(meter, since)
    .map((d) => ({
      date: d.date,
      requests: d.requests,
      tokens: d.tokens ?? undefined,
      estimatedCostUSD: d.estimatedCostUSD ?? undefined,
    }))
}
