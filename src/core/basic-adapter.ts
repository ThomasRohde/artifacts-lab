import { reportTitles, type ReportReason } from '../shared/activity'
import type { Adapter, Environment } from './adapter'
import { basics } from '../contracts/basics'
import { publicEndpoint, readPublic } from './public-data'
import { stop } from '../contracts/errors'
import { redact } from '../agents/process'
export function basicAdapter({ db, hooks, mcp }: Environment): Adapter {
  const times = new Map<string, number[]>()
  const reports = new Map<string, number[]>()
  return {
    name: 'Workspace',
    ids: basics.map((d) => d.id).filter((k) => !k.startsWith('ai.usage.')),
    plan: ({ contract, input }) => {
      if (contract.id === 'app.attention') {
        const title = reportTitles[input.reason as ReportReason]
        return {
          binding: input.reason,
          resource: input.reason,
          label: title,
          noYolo: true,
          detail:
            'Show “' +
            title +
            '” in Activity and on this app. Lab may send a Windows notification. The app can clear its own report on recovery.',
        }
      }
      if (contract.id.startsWith('web.')) {
        const url = publicEndpoint(input.url)
        return {
          binding: url.origin,
          resource: url.hostname,
          label: url.hostname,
          detail:
            'Anonymous HTTPS request. This address, including any query, goes to the site.\n' + url.href,
        }
      }
      if (contract.id === 'notifications.show') return { detail: input.title + '\n' + input.body }
      return {}
    },
    async execute(r) {
      const { caller, contract, manifest, scope, host, input } = r,
        id = caller.appId,
        method = contract.id
      if (method.startsWith('settings.') || method.startsWith('data.')) {
        const [ns, op] = method.split('.'),
          pref = ns === 'settings',
          key = (pref ? 'settings.' : '') + String(input.key || '')
        if (!pref && key.startsWith('settings.')) stop('INVALID', 'Use lab.settings for preferences.')
        if (op === 'keys')
          return db
            .keys(id, scope)
            .filter((k) => k.startsWith('settings.') === pref)
            .map((k) => (pref ? k.slice(9) : k))
        if (op === 'get') {
          const v = db.read(id, scope, key)
          return v === null &&
            pref &&
            Object.hasOwn(manifest.settings || {}, input.key) &&
            !db.keys(id, scope).includes(key)
            ? manifest.settings![input.key]
            : v
        }
        if (!['set', 'remove'].includes(op)) stop('UNSUPPORTED')
        db.write(id, scope, key, op === 'set' ? input.value : undefined)
        hooks.storage(id, scope, key)
        return null
      }
      switch (method) {
        case 'app.info':
          return {
            id,
            name: manifest.name,
            version: db.get('project', id)?.installed?.version || 0,
            profile: db.policy.profile,
            theme: hooks.theme?.() || 'light',
            preview: scope === 'preview',
          }
        case 'app.attention': {
          if (caller.target !== 'installed') stop('DENIED')
          const reason = input.reason as ReportReason
          if (db.activity.reportActive(id, reason) === input.active) return null
          if (input.active) {
            const now = Date.now(),
              recent = (reports.get(id) || []).filter((at) => now - at < 60000)
            if (recent.length >= 6) stop('LIMIT')
            reports.set(id, [...recent, now])
          }
          db.log(input.active ? 'info' : 'done', 'App report', '', id, {
            facts: { source: 'report', report: reason, capability: method },
          })
          hooks.changed()
          return null
        }
        case 'capabilities.list':
          return host.list(r)
        case 'capabilities.describe':
          return host.describe(r, input.id)
        case 'permissions.list':
          return scope === 'installed'
            ? db
                .all('grant', id)
                .filter((g) => g.capability)
                .map((g) => ({
                  id: g.id,
                  capability: g.capability,
                  scope: g.service || 'This app',
                  background: !!g.background,
                }))
            : []
        case 'permissions.revoke': {
          if (scope !== 'installed' || db.get('grant', input.grant)?.appId !== id) stop('DENIED')
          host.revoke(input.grant)
          return null
        }
        case 'connections.disconnect':
          if (caller.target !== 'installed') stop('DENIED')
          host.disconnect(id, input.connection)
          return null
        case 'connections.list':
        case 'connections.connect':
          return host.connection(r, method.endsWith('connect'))
        case 'diagnostics.log':
          if (caller.target !== 'check') {
            db.log('info', 'App log', redact(input.message), id)
            hooks.changed()
          }
          return null
        case 'testing.scenario':
          return scope === 'preview' ? host.scenario(id) : null
        case 'system.resources.read':
          return mcp.invoke('lab-device', 'vitals', {}, caller.signal)
        case 'web.text':
        case 'web.json': {
          const now = Date.now(),
            recent = (times.get(id) || []).filter((t) => t > now - 60000)
          if (recent.length >= 30) stop('LIMIT')
          times.set(id, [...recent, now])
          const result = await readPublic(
            publicEndpoint(input.url),
            AbortSignal.any([caller.signal, AbortSignal.timeout(15000)]),
          )
          return method === 'web.text' ? result : JSON.parse(result)
        }
        case 'notifications.show':
          await hooks.native(caller, 'notify', [input.title, input.body, input.open])
          return null
        default:
          stop('UNSUPPORTED')
      }
    },
  }
}
