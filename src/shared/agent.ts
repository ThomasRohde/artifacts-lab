export const providers = ['codex', 'claude', 'agy', 'copilot'] as const
export type Provider = (typeof providers)[number]
export const names: Record<Provider, string> = {
  codex: 'Codex',
  claude: 'Claude Code',
  agy: 'Antigravity',
  copilot: 'GitHub Copilot',
}
export type Model = { id: string; name: string; efforts: string[]; images: boolean; default?: boolean }
export type Agent = {
  id: Provider
  version: string
  auth: string
  identity?: string
  verified?: boolean
  authorized?: boolean
  available: boolean
  runtime: boolean
  models: Model[]
  status?: 'Quota exhausted' | 'Access paused'
  plan?: 'included' | 'review' | 'standard'
  issue?: string
  detail: string
}
export type Attachment = { name: string; mime: string; data: string }
export type KeyRecord = { id: string; model: string; label: string; verified?: boolean }
export type AgentSettings = {
  provider: Provider
  identity?: string
  keyId?: string
  model?: string
  effort?: string
  review?: boolean
}
// A shorter label can explain the mismatch, but is never evidence that
// the workspace is the same. Keep exact comparisons at dispatch.
export function accountReview(settings: AgentSettings, agent?: Agent) {
  if (
    settings.keyId ||
    !settings.identity ||
    !agent?.available ||
    agent.id !== settings.provider ||
    settings.identity === agent.identity
  )
    return
  if (!agent.identity) return 'unconfirmed'
  if (
    agent.id === 'codex' &&
    /^ChatGPT · [a-f0-9]{8}$/.test(settings.identity) &&
    agent.identity.startsWith(settings.identity + ' · ')
  )
    return 'workspace'
  return 'changed'
}
export type DevelopmentDefaults = {
  preferred: Provider
  developmentModels?: Partial<Record<Provider, string>>
}
export function developmentRoute(
  settings: DevelopmentDefaults,
  provider = settings.preferred,
  review = false,
): AgentSettings {
  return { provider, model: settings.developmentModels?.[provider] || undefined, review }
}
export function selectedModel(agent: Agent | undefined, id?: string) {
  const models = agent?.models || []
  return id ? models.find((m) => m.id === id) : models.find((m) => m.default) || models[0]
}
export type Billing = { agent: string; provider: string; model: string; identity: string; cost: string }
export function describe(
  settings: AgentSettings,
  agents: Agent[],
  key?: KeyRecord,
  work = false,
): Billing {
  const a = agents.find((x) => x.id === settings.provider)
  const model = settings.model || selectedModel(a)?.id || 'Unknown model'
  const agent = names[settings.provider]
  if (settings.keyId)
    return {
      agent,
      model,
      provider: 'OpenAI',
      identity: key?.id === settings.keyId ? key.label : 'Key unavailable',
      cost: 'Metered API',
    }
  const choice = selectedModel(a, settings.model)
  const family = [choice?.name, model].filter(Boolean).join(' ')
  const author = /\bclaude\b/i.test(family)
    ? 'Anthropic'
    : /\bgemini\b/i.test(family)
      ? 'Google'
      : /\b(?:gpt[- ]|o[134](?:-|\b))/i.test(family)
        ? 'OpenAI'
        : undefined
  const provider =
    settings.provider === 'agy'
      ? author
        ? author === 'Google'
          ? 'Google'
          : author + ' via Google'
        : 'Google · model origin unknown'
      : settings.provider === 'copilot'
        ? author
          ? author + ' via GitHub'
          : 'GitHub · model origin unknown'
        : settings.provider === 'claude'
          ? 'Anthropic'
          : 'OpenAI'
  return {
    agent,
    model,
    provider,
    identity:
      settings.identity ||
      a?.identity ||
      (settings.provider === 'agy' ? 'Identity unconfirmed' : a?.auth) ||
      'Identity unknown',
    cost: work
      ? settings.provider === 'copilot'
        ? a?.plan === 'standard'
          ? 'Copilot plan · charges possible'
          : a?.plan === 'review'
            ? 'Review Copilot billing'
            : 'Copilot allowance'
        : 'ChatGPT subscription'
      : settings.provider === 'copilot'
        ? 'Copilot allowance'
        : settings.provider === 'agy'
          ? 'Google quota'
          : 'Subscription',
  }
}
export function billingLine(b: Billing) {
  return [b.agent, b.provider + ' / ' + b.model, b.identity, b.cost].join(' · ')
}
export type ProviderEvent =
  | { kind: 'delta'; text: string }
  | { kind: 'status' | 'tool' | 'warning'; text: string; detail?: string }
  | { kind: 'usage'; tokens: number; limit?: number; estimatedCostUSD?: number }
  | { kind: 'session'; model: string; id: string }
export type Turn = AgentSettings & {
  prompt: string
  system: string
  images: Attachment[]
  cwd: string
  signal: AbortSignal
  emit: (event: ProviderEvent) => void
  runtime?: boolean
}
