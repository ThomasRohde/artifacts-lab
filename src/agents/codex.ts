import { workCodex } from './work-codex'
import type { Policy } from '../shared/profile'
import { accountId, Pipe, redact, validateResult } from './process'
import type { Agent, Turn } from '../shared/agent'
import {
  accountBinding,
  activitySnapshot,
  usageBinding,
  usageSnapshot,
  codexCatalog,
  type CodexTool,
} from './codex-services'
const clientInfo = { name: 'artifacts_lab', title: 'Artifacts Lab', version: '4.1.0' }
const disabled = [
  'apps',
  'plugins',
  'hooks',
  'shell_tool',
  'multi_agent',
  'host_skills_read',
  'external_agent_memory_import',
  'skill_mcp_dependency_install',
]
const base = [
  'app-server',
  '--forced-login-method',
  'chatgpt',
  ...disabled.flatMap((k) => ['--disable', k]),
  '-c',
  'web_search="disabled"',
]
let exclude: string[] = []
async function open(cwd: string, signal: AbortSignal, skip: string[], policy?: Policy) {
  const approved = workCodex(policy, cwd)
  const p = new Pipe(
    'codex',
    [
      ...base,
      ...(approved?.options || []),
      ...skip.flatMap((name) => ['-c', 'mcp_servers.' + name + '.enabled=false']),
    ],
    cwd,
    signal,
    false,
    600000,
    approved,
  )
  try {
    await p.request('initialize', { clientInfo })
    p.send({ method: 'initialized' })
    const auth = await p.request('account/read', { refreshToken: false })
    if (auth.account?.type !== 'chatgpt')
      throw Error('Use codex login with ChatGPT, then refresh. No API billing fallback.')
    approved?.verify(accountBinding(auth))
    return {
      p,
      owner: accountBinding(auth),
      identity:
        accountId('ChatGPT', auth.account.email) +
        (auth.account.workspaceName || auth.userId ? ' · ' + accountBinding(auth)?.slice(0, 12) : ''),
      plan: auth.account.planType as string,
    }
  } catch (e) {
    p.close()
    throw e
  }
}
async function inventory(p: Pipe, threadId?: string, serverName?: string) {
  const servers = []
  let cursor
  do {
    const page = await p.request('mcpServerStatus/list', {
      cursor,
      limit: 100,
      detail: 'toolsAndAuthOnly',
      threadId,
      serverName,
    })
    servers.push(...page.data)
    cursor = page.nextCursor
  } while (cursor && servers.length < 500)
  if (cursor) throw Error('Unable to verify tool isolation.')
  return servers
}
export async function inspectCodex(
  cwd: string,
  signal: AbortSignal,
  report?: (tools: CodexTool[]) => void,
  policy?: Policy,
): Promise<Partial<Agent>> {
  const { p, identity, plan, owner } = await open(cwd, signal, [], policy)
  try {
    const [servers, list] = await Promise.all([inventory(p), p.request('model/list', {})])
    if (policy?.profile === 'Work' && servers.length)
      throw Error('Turn off external tool servers in the separate Codex connection.')
    exclude = servers.map((s) => s.name).filter((k) => /^[\w-]+$/.test(k))
    report?.(codexCatalog(servers, owner))
    const models = list.data
      .filter((m: any) => !m.hidden && (!policy?.workCodex || policy.workCodex.models.includes(m.model)))
      .map((m: any) => ({
        id: m.model,
        name: m.displayName || m.model,
        images: m.inputModalities?.includes('image') || false,
        efforts: m.supportedReasoningEfforts.map((x: any) => x.reasoningEffort),
        default: m.isDefault,
      }))
    return {
      identity,
      models,
      auth: 'ChatGPT · ' + plan,
      available: true,
      runtime: policy?.profile !== 'Work',
    }
  } finally {
    p.close()
  }
}
export async function readUsage(cwd: string, signal: AbortSignal, activity = false, expected?: string) {
  const { p, owner, plan, identity } = await open(cwd, signal, exclude)
  try {
    if (expected && expected !== identity) throw Error('Account changed. Refresh Connections.')
    if (!owner) throw Error('Confirm your ChatGPT account in Connections first.')
    const result = await p.request('account/rateLimits/read', undefined)
    signal.throwIfAborted()
    const binding = usageBinding(owner, result.accountId)
    const daily = activity ? await p.request('account/usage/read', undefined) : undefined
    const current = await p.request('account/read', { refreshToken: false })
    signal.throwIfAborted()
    if (current.account?.type !== 'chatgpt' || accountBinding(current) !== owner)
      throw Error('The active Codex account changed. Refresh Connections.')
    if (!activity) return { binding, value: usageSnapshot(result, plan) }
    return { binding, value: activitySnapshot(daily, result.rateLimitResetCredits?.availableCount) }
  } finally {
    p.close()
  }
}
export async function readCodexTool(
  cwd: string,
  signal: AbortSignal,
  tool: CodexTool,
  args: Record<string, unknown>,
) {
  const { p, owner } = await open(
    cwd,
    signal,
    exclude.filter((s) => s !== tool.server),
  )
  try {
    if (!owner || owner !== tool.owner)
      throw Error('The active Codex account changed. Refresh Connections.')
    p.onEvent = (m) => {
      if (m.id != null && m.method)
        p.send({ id: m.id, error: { code: -32601, message: 'Interactive requests unavailable' } })
    }
    const th = await p.request('thread/start', {
      cwd,
      modelProvider: 'openai',
      ephemeral: true,
      sandbox: 'read-only',
      approvalPolicy: 'never',
    })
    if (th.sandbox?.type !== 'readOnly' || th.sandbox.networkAccess || th.modelProvider !== 'openai')
      throw Error('Codex did not confirm an isolated connection.')
    const threadId = th.thread.id
    const list = codexCatalog(await inventory(p, threadId, tool.server), owner)
    if (!list.some((t) => t.fingerprint === tool.fingerprint))
      throw Error('Connection changed. Refresh Connections before continuing.')
    signal.throwIfAborted()
    return await p.request('mcpServer/tool/call', {
      threadId,
      server: tool.server,
      tool: tool.public.tool,
      arguments: args,
    })
  } finally {
    p.close()
  }
}
export async function codex(t: Turn, policy?: Policy) {
  if (policy?.profile === 'Work' && (!t.model || !policy.workCodex?.models.includes(t.model)))
    throw Error('Select an approved Codex model first.')
  const { p, identity } = await open(t.cwd, t.signal, exclude, policy)
  try {
    if (t.identity && t.identity !== identity)
      throw Error('ChatGPT identity changed. Review the account in Connections.')
    if ((await inventory(p)).some((s) => !exclude.includes(s.name) || Object.keys(s.tools || {}).length))
      throw Error('Connector isolation could not be verified. Refresh Connections before continuing.')
    const th = await p.request('thread/start', {
      cwd: t.cwd,
      modelProvider: 'openai',
      model: t.model || undefined,
      approvalPolicy: 'never',
      sandbox: 'read-only',
      baseInstructions: t.system,
      ephemeral: true,
    })
    if (th.sandbox?.type !== 'readOnly' || th.sandbox.networkAccess || th.modelProvider !== 'openai')
      throw Error('Codex did not confirm the requested read-only session.')
    if (policy?.profile === 'Work' && th.model !== t.model)
      throw Error('Codex did not confirm the requested model. No prompt was sent.')
    const threadId = th.thread.id
    t.emit({ kind: 'session', model: th.model, id: threadId })
    return await new Promise<string>((resolve, reject) => {
      let text = '',
        final = '',
        problem = '',
        turnId = ''
      p.onFail = reject
      p.stopRequest = () => {
        if (turnId) p.send({ method: 'turn/interrupt', id: 9001, params: { threadId, turnId } })
      }
      p.onEvent = (m) => {
        const a = m.params || {},
          item = a.item
        if (m.id != null && m.method) {
          if (m.method?.includes('requestApproval'))
            p.send({ id: m.id, result: { decision: 'decline' } })
          else p.send({ id: m.id, error: { code: -32601, message: 'No host tools permitted' } })
          t.emit({ kind: 'warning', text: 'Declined external request', detail: redact(m.method) })
          return
        }
        if (a.threadId && a.threadId !== threadId) return
        switch (m.method) {
          case 'turn/started':
            turnId = a.turn.id
            t.emit({ kind: 'status', text: 'Turn started' })
            break
          case 'item/agentMessage/delta':
            if (typeof a.delta === 'string') {
              text += a.delta
              t.emit({ kind: 'delta', text: a.delta })
            }
            break
          case 'item/completed':
            if (item.type === 'agentMessage' && item.phase !== 'commentary') final = item.text
            if (item.type === 'commandExecution')
              t.emit({ kind: 'tool', text: redact(item.command), detail: redact(item.aggregatedOutput) })
            if (item.type === 'fileChange')
              t.emit({ kind: 'tool', text: 'File change · ' + item.status })
            break
          case 'thread/tokenUsage/updated':
            if (a.tokenUsage?.last)
              t.emit({
                kind: 'usage',
                tokens: a.tokenUsage.last.totalTokens,
                limit: a.tokenUsage.modelContextWindow,
              })
            break
          case 'error':
            problem = redact(a.error?.message || 'Provider error')
            t.emit({ kind: 'warning', text: problem })
            break
          case 'turn/completed':
            if (a.turn.status !== 'completed')
              reject(
                Error(
                  t.signal.aborted
                    ? 'Cancelled'
                    : redact(a.turn.error?.message || problem || a.turn.status),
                ),
              )
            else resolve(validateResult(final || text, t.signal))
        }
      }
      const input = [
        { type: 'text', text: t.prompt, text_elements: [] },
        ...t.images.map((x) => ({ type: 'image', url: 'data:' + x.mime + ';base64,' + x.data })),
      ]
      p.request('turn/start', {
        threadId,
        input,
        effort: t.effort || undefined,
        sandboxPolicy: { type: 'readOnly', networkAccess: false },
        approvalPolicy: 'never',
      })
        .then((x) => {
          turnId = x.turn.id
        })
        .catch(reject)
    })
  } finally {
    p.close()
  }
}
