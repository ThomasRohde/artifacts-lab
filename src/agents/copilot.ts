import { CopilotClient, RuntimeConnection } from '@microsoft/copilot-sdk'
import { join, parse } from 'node:path'
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import type { Agent, Turn } from '../shared/agent'
import type { Policy } from '../shared/profile'
import { requireProvider } from '../core/policy'
import { executable, cleanEnv, validateResult, redact } from './process'

export function copilotHome(policy: Policy) {
  if (policy.localCopilot) return process.env.COPILOT_HOME || join(homedir(), '.copilot')
  return policy.profile === 'Work' ? join(policy.storage, 'Copilot') : join(homedir(), '.copilot')
}
type Auth = { isAuthenticated: boolean; login?: string; authType?: string; host?: string }
export function identity(info: Auth, policy: Policy) {
  requireProvider(policy, 'copilot')
  if (!info.isAuthenticated || !info.login)
    throw Error(
      policy.localCopilot
        ? policy.copilotLogin
          ? 'Run copilot login in a terminal, then choose Refresh.'
          : 'Run copilot login in a terminal, then choose Use my Copilot CLI again.'
        : policy.profile === 'Work'
          ? 'Sign in to the Copilot CLI account configured for this library, then refresh.'
          : 'Open a terminal, run copilot login, then refresh Connections. Lab uses the CLI account, which can differ from Desktop.',
    )
  if (info.authType !== 'user' && info.authType !== 'account')
    throw Error('Direct Copilot login required. Environment, API and gh credentials are not used.')
  const host = (info.host || 'github.com')
    .replace(/^https:\/\//, '')
    .replace(/\/$/, '')
    .toLowerCase()
  if (
    (policy.localCopilot && !policy.copilotLogin
      ? !/^(?:github\.com|[a-z0-9-]+\.ghe\.com)$/.test(host)
      : host !== policy.copilotHost) ||
    (policy.copilotLogin && policy.copilotLogin.toLowerCase() !== info.login.toLowerCase())
  )
    throw Error(
      policy.localCopilot
        ? 'Copilot CLI is using a different account. Disconnect and reconnect to choose it.'
        : 'Account does not match the permitted Copilot identity.',
    )
  return info.login + '@' + host
}
type Allowance = {
  isUnlimitedEntitlement: boolean
  remainingPercentage: number
  overageAllowedWithExhaustedQuota: boolean
  hasQuota?: boolean
  usedRequests?: number
  entitlementRequests?: number
  resetDate?: string
  tokenBasedBilling?: boolean
}
export function includedUsage(snapshots: Record<string, Allowance | undefined>) {
  const items = Object.entries(snapshots)
    .filter(([key]) => /premium|credit/i.test(key))
    .map(([, value]) => value)
  if (
    !items.length ||
    items.some((x) => !x || (!x.isUnlimitedEntitlement && !Number.isFinite(x.remainingPercentage)))
  )
    throw Error(
      'Copilot could not confirm included usage. Check your plan, then refresh. No other route was tried.',
    )
  const exhausted = items.find(
    (x) => x && !x.isUnlimitedEntitlement && (x.hasQuota === false || x.remainingPercentage <= 0),
  )
  if (exhausted) {
    const { usedRequests, entitlementRequests, resetDate, tokenBasedBilling } = exhausted
    const count =
      !tokenBasedBilling && Number.isFinite(usedRequests) && Number.isFinite(entitlementRequests)
        ? ' ' + usedRequests + ' of ' + entitlementRequests + ' used.'
        : ''
    const reset =
      resetDate && Number.isFinite(Date.parse(resetDate))
        ? ' Resets ' +
          new Date(resetDate).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) +
          '.'
        : ''
    throw Error(
      'Copilot quota exhausted.' +
        count +
        reset +
        ' Refresh after renewal or choose another connection.',
    )
  }
  if (items.some((x) => x && !x.isUnlimitedEntitlement && x.overageAllowedWithExhaustedQuota !== false))
    throw Error(
      'Paid Copilot overage may apply. This route is paused. Review the plan before refreshing.',
    )
}
export function copilotEnv(cwd: string, policy: Policy) {
  requireProvider(policy, 'copilot')
  const env: Record<string, string> = {
    ...cleanEnv(),
    COPILOT_TELEMETRY_DISABLED: 'true',
    COPILOT_OTEL_ENABLED: 'false',
    COPILOT_DISABLE_LOGIN_SHELL_ENV: '1',
    ...(!policy.localCopilot || policy.copilotLogin ? { COPILOT_GH_HOST: policy.copilotHost } : {}),
    GH_CONFIG_DIR: join(cwd, 'empty-gh'),
    PATH: join(process.env.SYSTEMROOT!, 'System32'),
    COPILOT_CACHE_HOME: join(policy.storage, 'CopilotCache'),
  }
  if (policy.profile === 'Work') {
    const home = join(policy.storage, 'Account')
    const local = join(home, 'Local'),
      roaming = join(home, 'Roaming')
    for (const dir of [home, local, roaming]) mkdirSync(dir, { recursive: true })
    const drive = parse(home).root.slice(0, 2)
    Object.assign(env, {
      COPILOT_HOME: copilotHome(policy),
      USERPROFILE: home,
      HOME: home,
      HOMEDRIVE: drive,
      HOMEPATH: home.slice(2),
      APPDATA: roaming,
      LOCALAPPDATA: local,
      TEMP: cwd,
      TMP: cwd,
    })
  }
  return env
}
// Empty mode forces COPILOT_DISABLE_KEYTAR, hiding a normal Windows CLI login.
// Use the CLI's direct sign-in only when explicitly selected or bound to a configured login.
export function nativeMode(policy: Policy) {
  return policy.profile === 'Personal' ||
    (policy.copilotPath && (policy.localCopilot || (policy.copilotKeychain && policy.copilotLogin)))
    ? 'coding-agent'
    : 'empty'
}
export function eligibleModel(
  m: { id: string; provider?: { kind: string }; policy?: { state: string } },
  policy: Policy,
) {
  // The personal catalog can omit policy metadata on standard models.
  // Never pick Auto, a custom billing provider or a model requiring opt-in.
  return (
    m.id !== 'auto' &&
    m.provider?.kind === 'copilot' &&
    (m.policy?.state === 'enabled' ||
      ((policy.profile === 'Personal' || policy.localCopilot) && m.policy == null))
  )
}
async function connect(cwd: string, policy: Policy, signal: AbortSignal) {
  if (
    policy.profile === 'Work' &&
    policy.copilotKeychain &&
    !existsSync(join(copilotHome(policy), 'config.json'))
  )
    throw Error('Sign in to the Copilot CLI account configured for this library, then refresh.')
  const env = copilotEnv(cwd, policy)
  const c = new CopilotClient({
    mode: nativeMode(policy),
    observability: { logLevel: 'none' },
    github: { useLoggedInUser: true },
    runtime: RuntimeConnection.forSpawnedStdio({
      path: policy.copilotPath || executable('copilot'),
      workingDirectory: cwd,
      baseDirectory: copilotHome(policy),
      env,
      args: [
        '--sync-session=off',
        '--disable-client-telemetry',
        '--disable-builtin-mcps',
        '--no-custom-instructions',
      ],
    }),
  })
  const stop = () => void c.forceStop().catch(() => {})
  signal.throwIfAborted()
  signal.addEventListener('abort', stop, { once: true })
  try {
    await c.start()
    const account = identity(await c.getAuthStatus(), policy)
    let issue: string | undefined
    let plan: Agent['plan']
    const list = await c.listModels().catch(() => {
      issue = 'Copilot could not load models. Check that the CLI can list models, then refresh.'
      return []
    })
    const models = list
      .filter(
        (m) =>
          eligibleModel(m, policy) && (!policy.copilotModels || policy.copilotModels.includes(m.id)),
      )
      .map((m) => ({
        id: m.id,
        name: m.name,
        images: !!m.capabilities.supports?.vision,
        efforts: m.supportedReasoningEfforts || [],
      }))
    if (!models.length && !issue)
      issue =
        'GitHub returned no available Copilot models for this account. Check the model list in the CLI.'
    if (models.length)
      try {
        includedUsage((await c.rpc.account.getQuota({})).quotaSnapshots)
        plan = policy.copilotPlan ? 'standard' : 'included'
      } catch (e) {
        issue = /^(Copilot (quota|could)|Paid Copilot)/.test(redact(e))
          ? redact(e)
          : 'Signed in, but included Copilot usage could not be verified. No paid overage will be attempted.'
        // Some plans pool usage or allow overage. Never assume that a license
        // means additional spend is authorized. An exhausted account stays paused.
        if (policy.localCopilot && !issue.startsWith('Copilot quota exhausted')) {
          plan = policy.copilotPlan ? 'standard' : 'review'
          issue = policy.copilotPlan
            ? undefined
            : 'GitHub could not guarantee included usage. Copilot may charge for additional use.'
        }
      }
    return {
      c,
      plan,
      account,
      models,
      issue,
      close: async () => {
        signal.removeEventListener('abort', stop)
        await c.stop().catch(stop)
      },
    }
  } catch (e) {
    signal.removeEventListener('abort', stop)
    stop()
    throw e
  }
}
export async function copilotQuota(cwd: string, policy: Policy, signal: AbortSignal, expected?: string) {
  const handle = await connect(cwd, policy, signal)
  try {
    if (!expected || expected !== handle.account) throw Error('Account changed. Refresh Connections.')
    const result = await handle.c.rpc.account.getQuota({})
    if (identity(await handle.c.getAuthStatus(), policy) !== expected)
      throw Error('Account changed. Refresh Connections.')
    return result.quotaSnapshots
  } finally {
    await handle.close()
  }
}
export async function inspectCopilot(
  cwd: string,
  signal: AbortSignal,
  policy: Policy,
): Promise<Partial<Agent>> {
  const handle = await connect(cwd, policy, signal)
  try {
    const { models, account, issue } = handle
    return {
      auth: 'Copilot CLI · signed in',
      plan: handle.plan,
      status: issue?.startsWith('Copilot quota exhausted')
        ? 'Quota exhausted'
        : issue
          ? 'Access paused'
          : undefined,
      identity: account,
      available: !!models.length && !issue,
      authorized: !!models.length,
      runtime: false,
      models,
      issue,
    }
  } finally {
    await handle.close()
  }
}
export async function copilot(t: Turn, policy: Policy, expected?: string) {
  requireProvider(policy, 'copilot', t.runtime)
  const handle = await connect(t.cwd, policy, AbortSignal.any([t.signal, AbortSignal.timeout(600000)]))
  const { c, account, models } = handle
  try {
    if (!expected || expected !== account)
      throw Error('The active Copilot account changed. Refresh and review it first.')
    if (handle.issue) throw Error(handle.issue)
    const model = t.model || models[0]?.id
    if (!model || !models.some((m) => m.id === model))
      throw Error('Model not authorized by Copilot policy.')
    t.signal.throwIfAborted()
    return await runSession(c, t, model)
  } finally {
    await handle.close()
  }
}
export async function runSession(
  c: CopilotClient,
  t: Turn,
  model: string,
  byok?: { baseUrl: string; token: () => Promise<string> },
) {
  const s = await c.createSession({
    model: byok ? 'openai/' + model : model,
    workingDirectory: t.cwd,
    github: { telemetryEnabled: false, capi: { enabled: !byok } },
    enableConfigDiscovery: false,
    systemMessage: { mode: 'replace', content: t.system },
    inference: byok
      ? {
          defaultProvider: 'openai',
          providers: [
            {
              name: 'openai',
              type: 'openai',
              baseUrl: byok.baseUrl,
              wireApi: 'responses',
              bearerTokenProvider: async (args) => {
                if (args.providerName !== 'openai') throw Error('Unexpected provider.')
                return byok.token()
              },
              allowRequestRewrites: false,
            },
          ],
          models: [{ provider: 'openai', id: model, wireModel: model }],
        }
      : { reasoningEffort: t.effort || undefined },
    // Keep the isolated session boundaries explicit even with Windows sign-in.
    tools: { availableTools: [], manageScheduleEnabled: false },
    git: { enableHostGitOperations: false, coauthorEnabled: false },
    instructions: { skipCustomInstructions: true, onDemandDiscovery: false },
    skills: { enabled: false, includedBuiltinSkills: [] },
    agents: { localDiscoveryOnly: true },
    hooks: { enableRepositoryHooks: false, enableHostHooks: false },
    extensions: { enabled: false },
    mcp: { servers: {}, oauthTokenStorage: 'in-memory' },
    events: { streaming: true },
    state: {
      skipEmbeddingRetrieval: true,
      embeddingCacheStorage: 'in-memory',
      enableCrossSessionStore: false,
      memory: { enabled: false },
    },
    permissions: {
      onRequest: async (req) => {
        t.emit({ kind: 'warning', text: 'Tool denied by Studio', detail: redact(req.kind) })
        return { kind: 'user-not-available' }
      },
    },
  })
  let text = ''
  const cancel = () => {
    void s.abort().catch(() => c.forceStop())
  }
  t.signal.addEventListener('abort', cancel, { once: true })
  try {
    // Mirror empty mode's installed-plugin exclusion before any prompt.
    if (!byok) await s.rpc.options.update({ plugins: { installed: [] } })
    t.emit({ kind: 'session', model, id: s.sessionId })
    s.on('assistant.message_delta', (e) => {
      text += e.data.deltaContent
      t.emit({ kind: 'delta', text: e.data.deltaContent })
    })
    s.on('tool.execution_start', (e) => t.emit({ kind: 'tool', text: redact(e.data.toolName) }))
    s.on('assistant.usage', ({ data }) => {
      const { inputTokens, outputTokens } = data
      if (
        typeof inputTokens === 'number' &&
        typeof outputTokens === 'number' &&
        Number.isSafeInteger(inputTokens) &&
        inputTokens >= 0 &&
        Number.isSafeInteger(outputTokens) &&
        outputTokens >= 0
      )
        t.emit({ kind: 'usage', tokens: inputTokens + outputTokens })
    })
    t.signal.throwIfAborted()
    const answer = await s.sendAndWait(
      {
        prompt: t.prompt,
        attachments: t.images.map((x) => ({
          type: 'blob' as const,
          mimeType: x.mime,
          data: x.data,
          displayName: x.name,
        })),
      },
      590000,
    )
    return validateResult(answer?.data.content || text, t.signal)
  } finally {
    t.signal.removeEventListener('abort', cancel)
    await s.disconnect().catch(() => {})
    await c.deleteSession(s.sessionId).catch(() => {})
  }
}

export async function byok(
  t: Turn,
  policy: Policy,
  token: () => Promise<string>,
  baseUrl = 'https://api.openai.com/v1',
) {
  if (
    !t.keyId ||
    !t.model ||
    t.provider !== 'copilot' ||
    (policy.profile === 'Work' &&
      (t.runtime || policy.studioApiModel !== t.model || !policy.copilotPath))
  )
    throw Error('This API route is blocked.')
  requireProvider(policy, 'copilot')
  if (baseUrl !== 'https://api.openai.com/v1' && !/^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(baseUrl))
    throw Error('Invalid inference endpoint.')
  const cwd = t.cwd
  const env = {
    ...copilotEnv(cwd, policy),
    COPILOT_TELEMETRY_DISABLED: 'true',
    COPILOT_OTEL_ENABLED: 'false',
    COPILOT_DISABLE_LOGIN_SHELL_ENV: '1',
    GH_CONFIG_DIR: join(cwd, 'empty-gh'),
    PATH: join(process.env.SYSTEMROOT!, 'System32'),
    // The independently installed Windows CLI extracts its own versioned runtime here.
    // Reuse it across Work calls rather than unpacking it in each short-lived session.
    COPILOT_CACHE_HOME:
      policy.profile === 'Work' ? join(policy.storage, 'CopilotCache') : join(cwd, 'cache'),
    COPILOT_HOME: join(cwd, 'private'),
  }
  const c = new CopilotClient({
    mode: 'empty',
    github: { useLoggedInUser: false },
    runtime: RuntimeConnection.forSpawnedStdio({
      path: policy.copilotPath || executable('copilot'),
      workingDirectory: cwd,
      baseDirectory: join(cwd, 'private'),
      env,
      args: ['--disable-client-telemetry', '--disable-builtin-mcps', '--no-custom-instructions'],
    }),
  })
  const stop = () => void c.forceStop().catch(() => {})
  t.signal.throwIfAborted()
  t.signal.addEventListener('abort', stop, { once: true })
  try {
    await c.start()
    return await runSession(c, t, t.model, { baseUrl, token })
  } catch (e) {
    const reason = redact(e)
    if (/429|quota|rate limit|billing/i.test(reason))
      throw Error('OpenAI API quota or rate limit reached. No other billing route was tried.')
    if (/401|403|unauthori[sz]ed/i.test(reason))
      throw Error('OpenAI denied this key or model. Review the connection. No account fallback.')
    throw Error('Copilot with OpenAI could not complete the request. ' + reason)
  } finally {
    t.signal.removeEventListener('abort', stop)
    await c.stop().catch(stop)
  }
}
