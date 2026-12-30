import { createHash } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { Gateway } from '../src/agents'
import { copilotHome } from '../src/agents/copilot'
import { executable } from '../src/agents/process'
import type { Registry } from '../src/core/registry'
import type { StudioService } from '../src/core/studio'
import type { Agent } from '../src/shared/agent'
import type { Policy } from '../src/shared/profile'

// Discovery is filesystem-only. Never resolve a project-local CLI from npm's
// injected .bin directories, a network share or a path supplied by a browser.
function localPath(path: string) {
  return /^[A-Za-z]:\\/.test(path) && !/\\(?:\.bin|_npx|copilot-shim)(?:\\|$)/i.test(path)
}
function installed() {
  try {
    const path = realpathSync.native(executable('copilot', localPath))
    if (localPath(path) && basename(path).toLowerCase() === 'copilot.exe' && statSync(path).isFile())
      return path
  } catch {}
}
type Selection = { binding: string; identity: string }
function selection(db: Registry) {
  const row = db.db.prepare("SELECT value FROM settings WHERE id='browser-copilot'").get()
  if (!row) return
  const saved = JSON.parse(String(row.value)) as Selection
  if (!/^[\da-f]{64}$/.test(saved.binding) || !validIdentity(saved.identity))
    throw Error('Could not read the saved GitHub account.')
  return saved
}
function validIdentity(value: string) {
  return /^[\w-]{1,100}@(github\.com|[a-z0-9-]+\.ghe\.com)$/i.test(value)
}
function idle(issue?: string): Agent {
  return {
    id: 'copilot',
    version: '',
    auth: 'Not connected',
    available: false,
    models: [],
    runtime: false,
    detail: 'GitHub Copilot CLI',
    issue,
  }
}
export function localCopilot(db: Registry, agents: Gateway, studio: StudioService, changed: () => void) {
  const { policy } = db
  if (policy.managed || policy.profile !== 'Work') throw Error('Local connection unavailable.')
  let path = installed(),
    saved = selection(db),
    busy = false,
    first = true,
    generation = 0
  function reset() {
    policy.providers = []
    delete policy.copilotPath
    delete policy.copilotLogin
    delete policy.localCopilot
    delete policy.copilotPlan
    policy.copilotHost = 'github.com'
    agents.agents.set('copilot', idle())
  }
  async function check(action: 'connect' | 'refresh' | 'plan', reviewed?: string) {
    if (busy) throw Error('Already checking Copilot.')
    path = installed()
    if (action === 'refresh' && !saved) {
      agents.agents.set('copilot', idle())
      changed()
      return
    }
    const current = agents.agents.get('copilot')
    if (
      action === 'plan' &&
      (!saved ||
        saved.identity !== reviewed ||
        saved.identity !== current?.identity ||
        current?.plan !== 'review')
    )
      throw Error('Review your GitHub account in Connections first.')
    // Probes cannot grant permission. Publish only a directly authenticated,
    // pinned account. A configured workspace never enters this code path.
    const options: Policy = { ...policy, providers: ['copilot'], localCopilot: true, copilotPath: path }
    if (saved) [options.copilotLogin, options.copilotHost] = saved.identity.split('@')
    const home = copilotHome(options)
    const binding = createHash('sha256')
      .update(JSON.stringify([path, home]))
      .digest('hex')
    const attempt = ++generation
    busy = true
    changed()
    try {
      if (!path) {
        reset()
        agents.agents.set('copilot', idle('Install GitHub Copilot CLI, then check again.'))
        return
      }
      if (!/^[A-Za-z]:\\/.test(home) || (saved && saved.binding !== binding)) {
        reset()
        agents.agents.set(
          'copilot',
          idle('The Copilot CLI location changed. Disconnect and reconnect to review it.'),
        )
        return
      }
      options.copilotPlan = action === 'plan' || !!policy.copilotPlan
      const probe = new Gateway(join(policy.storage, 'Sessions'), options)
      await probe.discover()
      if (attempt !== generation) return
      const agent = probe.agents.get('copilot')!
      if (
        !agent.identity ||
        !validIdentity(agent.identity) ||
        (saved && agent.identity !== saved.identity)
      ) {
        reset()
        agents.agents.set('copilot', agent.issue ? agent : idle('Run copilot login, then try again.'))
        return
      }
      if (!saved) {
        const value = { binding, identity: agent.identity }
        db.db
          .prepare("INSERT OR REPLACE INTO settings VALUES('browser-copilot',?)")
          .run(JSON.stringify(value))
        saved = value
      }
      const [copilotLogin, copilotHost] = saved.identity.split('@')
      // A new billing decision never starts a previously queued request.
      if (action === 'plan' && !policy.copilotPlan) studio.pauseAll()
      Object.assign(policy, {
        providers: ['copilot'],
        localCopilot: true,
        copilotPath: path,
        copilotLogin,
        copilotHost,
        copilotPlan: options.copilotPlan,
      })
      if (
        current?.verified &&
        agent.available &&
        current.identity === agent.identity &&
        current.version === agent.version
      )
        agent.verified = true
      agents.agents.set('copilot', agent)
    } finally {
      if (attempt === generation) {
        busy = false
        changed()
      }
    }
  }
  function disconnect() {
    generation++
    busy = false
    reset()
    saved = undefined
    db.db.prepare("DELETE FROM settings WHERE id='browser-copilot'").run()
    // Copilot is the only provider offered by an unconfigured browser host.
    studio.pauseAll()
    for (const p of db.all('project'))
      if (p.active && p.settings.provider === 'copilot') studio.cancel(p.id)
    changed()
  }
  reset()
  return {
    status() {
      if (first) {
        first = false
        if (saved && !busy)
          void check('refresh').catch(() => {
            agents.agents.set(
              'copilot',
              idle('Could not reconnect to Copilot. Try again in Connections.'),
            )
            changed()
          })
      }
      return { path, remembered: !!saved }
    },
    get busy() {
      return busy
    },
    check,
    disconnect,
    close() {
      generation++
    },
  }
}
