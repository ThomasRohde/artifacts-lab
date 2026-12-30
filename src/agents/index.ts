import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { inspectAgy, antigravity } from './antigravity'
import { auth, inspectClaude, claude } from './claude'
import { workCodex } from './work-codex'
import { inspectCodex, codex, readUsage, readCodexTool } from './codex'
import type { CodexTool } from './codex-services'
import { brief, redact } from './process'
import {
  type Agent,
  type Turn,
  type Provider,
  providers,
  type AgentSettings,
  type KeyRecord,
  accountReview,
  describe,
  selectedModel,
} from '../shared/agent'
import { copilotQuota, copilot, inspectCopilot, byok, copilotEnv } from './copilot'
import { disabledProvider, policyFor, requireProvider } from '../core/policy'
import type { Policy } from '../shared/profile'
const details = {
  copilot:
    'Local Copilot CLI · isolated SDK session. Direct GitHub sign-in and eligible model required. Development only.',
  codex: 'ChatGPT · App Server · read-only turns. No shell, inherited MCP or app tools.',
  claude:
    'Claude Code · restricted print sessions. Model aliases depend on your plan. Development only.',
  agy: 'Antigravity · ACP v1 in plan mode, hosted by your local CLI. Development only. External permission requests declined.',
}
type KeyStore = {
  record: () => KeyRecord | undefined
  token: (id: string) => Promise<string>
  mark: (id: string) => void
}
export class Gateway {
  observe?: (
    s: AgentSettings,
    u?: Extract<import('../shared/agent').ProviderEvent, { kind: 'usage' }>,
  ) => void
  connections: CodexTool[] = []
  agents = new Map<Provider, Agent>()
  constructor(
    private root: string,
    private policy: Policy = policyFor('Personal', root),
    private keys?: KeyStore,
  ) {
    mkdirSync(root, { recursive: true })
  }
  async discover(startClients = true) {
    return Promise.all(
      providers.map(async (id) => {
        const agent: Agent = {
          id,
          version: '',
          available: false,
          auth: 'Unknown',
          models: [],
          runtime: false,
          detail: details[id],
        }
        if (!this.policy.providers.includes(id)) {
          agent.auth = this.policy.profile === 'Work' ? 'Disabled in this library' : 'Policy blocked'
          agent.issue = disabledProvider(this.policy)
          this.agents.set(id, agent)
          return agent
        }
        if (!startClients) {
          agent.issue = 'Refresh Connections to start the approved agent in this workspace.'
          this.agents.set(id, agent)
          return agent
        }
        const cwd = mkdtempSync(join(this.root, 'discover-'))
        try {
          const approved = id === 'codex' ? workCodex(this.policy, cwd) : undefined
          agent.version =
            (
              await brief(
                id,
                ['--version'],
                cwd,
                20000,
                id === 'copilot' ? copilotEnv(cwd, this.policy) : approved?.env,
                id === 'copilot' ? this.policy.copilotPath : approved?.path,
              )
            ).match(/\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]*[a-zA-Z0-9])?/)?.[0] || 'Installed'
          const signal = AbortSignal.timeout(35000)
          if (id === 'codex') this.connections = []
          Object.assign(
            agent,
            id === 'copilot'
              ? await inspectCopilot(cwd, signal, this.policy)
              : id === 'codex'
                ? await inspectCodex(
                    cwd,
                    signal,
                    (tools) => {
                      if (this.policy.codexTools) this.connections = tools
                    },
                    this.policy,
                  )
                : await { agy: inspectAgy, claude: inspectClaude }[id](cwd, signal),
          )
          if (agent.available && !agent.models.length) {
            agent.available = false
            agent.runtime = false
            agent.issue = 'No models were returned. Refresh Connections before sending.'
          }
        } catch (e) {
          agent.issue = redact(e)
        } finally {
          this.cleanup(cwd)
        }
        const prev = this.agents.get(id)
        if (
          prev?.verified &&
          agent.available &&
          agent.identity &&
          prev.identity === agent.identity &&
          prev.version === agent.version
        )
          agent.verified = true
        this.agents.set(id, agent)
        return agent
      }),
    )
  }
  async readConnection(
    signal: AbortSignal,
    link?: CodexTool,
    args: Record<string, unknown> = {},
    activity = false,
  ) {
    requireProvider(this.policy, 'codex')
    if (this.policy.profile !== 'Personal' || !(link ? this.policy.codexTools : this.policy.codexUsage))
      throw Error('This connection is disabled by the profile.')
    const cwd = mkdtempSync(join(this.root, 'read-'))
    const stop = AbortSignal.any([signal, AbortSignal.timeout(link ? 35000 : 16000)])
    try {
      if (!link) return await readUsage(cwd, stop, activity)
      const value = await readCodexTool(cwd, stop, link, args)
      return { binding: link.fingerprint, value }
    } catch (error) {
      if (signal.aborted) throw Error('Cancelled')
      throw Error(
        'Could not read ' +
          (link?.public.service || (activity ? 'Codex activity' : 'Codex usage')) +
          '. ' +
          redact(error),
      )
    } finally {
      this.cleanup(cwd)
    }
  }
  apiRecord() {
    return this.policy.profile === 'Personal' ? this.keys?.record() : undefined
  }
  async readAllowance(
    provider: Provider,
    identity: string | undefined,
    signal: AbortSignal,
    history = false,
  ): Promise<{ binding: string; value: unknown }> {
    requireProvider(this.policy, provider)
    if (this.policy.profile !== 'Personal' || (provider === 'codex' && !this.policy.codexUsage))
      throw Error('Disabled by profile policy.')
    const cwd = mkdtempSync(join(this.root, 'allowance-'))
    const stop = AbortSignal.any([signal, AbortSignal.timeout(35000)])
    try {
      if (provider === 'codex') return await readUsage(cwd, stop, history, identity)
      if (provider === 'copilot')
        return { binding: identity!, value: await copilotQuota(cwd, this.policy, stop, identity) }
      if (provider === 'agy')
        return {
          binding: '',
          value: JSON.parse(await brief('agy', ['usage', '--json'], cwd, 25000)).response,
        }
      const account = await auth(cwd)
      if (identity !== account.identity) throw Error('Account changed. Refresh Connections.')
      return { binding: identity || '', value: { plan: account.auth, windows: [] } }
    } finally {
      this.cleanup(cwd)
    }
  }
  cleanup(cwd: string) {
    setTimeout(() => {
      try {
        rmSync(cwd, { recursive: true, force: true })
      } catch {}
    }, 2500).unref()
  }
  route(s: AgentSettings) {
    const agent = this.agents.get(s.provider)
    if (s.keyId) return { ...s }
    return {
      ...s,
      model: s.model || selectedModel(agent)?.id,
      identity: s.identity || agent?.identity,
    }
  }
  billing(s: AgentSettings) {
    return describe(s, [...this.agents.values()], this.keys?.record(), this.policy.profile === 'Work')
  }
  validate(s: AgentSettings, runtime = false) {
    requireProvider(this.policy, s.provider, runtime && !s.keyId)
    if (s.keyId) {
      if (
        (this.policy.profile === 'Work' &&
          (runtime ||
            !this.policy.studioApiModel ||
            this.policy.studioApiModel !== s.model ||
            !this.policy.copilotPath)) ||
        s.provider !== 'copilot' ||
        s.identity ||
        s.effort
      )
        throw Error('This API route is blocked.')
      const key = this.keys?.record()
      if (!key || key.id !== s.keyId || s.model !== key.model)
        throw Error('This API key or model changed. Review the route in Connections.')
      if (!this.agents.get('copilot')?.version)
        throw Error('Install Copilot CLI and refresh Connections.')
      return
    }
    const info = this.agents.get(s.provider)
    if (!info?.available) throw Error(info?.issue || 'Agent unavailable. Refresh Connections.')
    if (s.model && !info.models.some((m) => m.id === s.model))
      throw Error('Model unavailable. Review this connection before continuing.')
    const review = accountReview(s, info)
    if (review === 'workspace')
      throw Error('Confirm the Codex workspace in Studio or start a new session. Nothing was sent.')
    if (review === 'unconfirmed')
      throw Error('The signed-in account could not be verified. Refresh Connections.')
    if (review) throw Error('The active account changed. Review the account in Studio before sending.')
    if (runtime && !info.runtime) throw Error('This provider is not enabled for runtime requests.')
  }
  async turn(t: Omit<Turn, 'cwd'>) {
    this.validate(t, t.runtime)
    let length = 0
    let reading: Extract<import('../shared/agent').ProviderEvent, { kind: 'usage' }> | undefined
    const emit: Turn['emit'] = (event) => {
      if (event.kind === 'usage') reading = event
      if (event.kind === 'delta') {
        length += event.text.length
        if (length > 600000) throw Error('Output exceeded the source limit. Ask for a smaller change.')
      }
      t.emit(event)
    }
    if (t.keyId) {
      if (t.images.length)
        throw Error('Image support for this API model is unverified. Remove the image first.')
      const cwd = mkdtempSync(join(this.root, 'api-')),
        id = t.keyId
      try {
        const result = await byok({ ...t, cwd, emit }, this.policy, () => this.keys!.token(id))
        this.keys!.mark(id)
        this.observe?.(t, reading)
        return result
      } catch (e) {
        throw Error(t.signal.aborted ? 'Cancelled' : redact(e))
      } finally {
        this.cleanup(cwd)
      }
    }
    const info = this.agents.get(t.provider)!
    const model = selectedModel(info, t.model)
    if (!model) throw Error('Model unavailable. Choose a different model.')
    if (t.effort && !model?.efforts.includes(t.effort)) throw Error('Effort unavailable for this model.')
    if (t.images.length && !model?.images)
      throw Error('Choose an image-capable agent or remove the images.')
    const cwd = mkdtempSync(join(this.root, 'turn-'))
    try {
      const run =
        t.provider === 'copilot'
          ? (request: Turn) => copilot(request, this.policy, info.identity)
          : t.provider === 'codex'
            ? (request: Turn) => codex(request, this.policy)
            : { agy: antigravity, claude }[t.provider]
      const result = await run({
        ...t,
        model: model?.id,
        identity: t.identity || info.identity,
        cwd,
        emit,
      })
      this.observe?.({ ...t, identity: t.identity || info.identity }, reading)
      info.verified = true
      info.authorized = true
      return result
    } catch (e) {
      throw Error(t.signal.aborted ? 'Cancelled' : redact(e))
    } finally {
      this.cleanup(cwd)
    }
  }
}
