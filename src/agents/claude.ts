import { accountId, brief, Pipe, redact, validateResult } from './process'
import type { Agent, Turn } from '../shared/agent'
export async function auth(cwd: string) {
  const status = JSON.parse(await brief('claude', ['auth', 'status', '--json'], cwd))
  if (!status.loggedIn || status.authMethod !== 'claude.ai' || status.apiProvider !== 'firstParty')
    throw Error('Sign in with your Claude subscription in Claude Code. API credentials are not used.')
  return {
    identity: accountId('Claude', status.email),
    auth: 'Claude.ai · ' + (status.subscriptionType || 'signed in'),
  }
}
export async function inspectClaude(cwd: string): Promise<Partial<Agent>> {
  const account = await auth(cwd)
  const help = await brief('claude', ['--help'], cwd)
  if (
    !['--restricted', '--strict-mcp-config', '--tools', '--include-partial-messages'].every((f) =>
      help.includes(f),
    )
  )
    throw Error('Update Claude Code for restricted, streaming sessions.')
  return {
    ...account,
    available: true,
    runtime: false,
    models: ['sonnet', 'opus', 'haiku'].map((id) => ({
      id,
      name: id.charAt(0).toUpperCase() + id.slice(1) + ' (alias)',
      images: true,
      efforts: id === 'haiku' ? [] : ['low', 'medium', 'high'],
    })),
  }
}
// The CLI computes list-price estimates locally. They are never a subscription bill.
export function claudeReading(usage?: Record<string, unknown>, estimate?: unknown) {
  if (!usage) return
  const counts = [
    usage.input_tokens,
    usage.output_tokens,
    usage.cache_read_input_tokens,
    usage.cache_creation_input_tokens,
  ]
  if (!counts.every((v): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0))
    return
  const tokens = counts.reduce((sum, n) => sum + n, 0)
  if (!Number.isSafeInteger(tokens)) return
  return {
    kind: 'usage' as const,
    tokens,
    estimatedCostUSD:
      typeof estimate === 'number' && Number.isFinite(estimate) && estimate > 0 ? estimate : undefined,
  }
}
export async function claude(t: Turn) {
  if (t.runtime) throw Error('Claude Code is offered as a development CLI only.')
  const { identity } = await auth(t.cwd)
  if (t.identity && t.identity !== identity)
    throw Error('Claude account changed. Refresh Connections first.')
  const args = [
    '-p',
    '--restricted',
    '--strict-mcp-config',
    '--tools',
    '',
    '--disable-slash-commands',
    '--permission-mode',
    'dontAsk',
    '--no-session-persistence',
    '--verbose',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--include-partial-messages',
    '--system-prompt',
    t.system,
  ]
  if (t.model) args.push('--model', t.model)
  if (t.effort) args.push('--effort', t.effort)
  const p = new Pipe('claude', args, t.cwd, t.signal)
  try {
    return await new Promise<string>((resolve, reject) => {
      p.onFail = reject
      let text = ''
      p.onEvent = (m) => {
        if (m.type === 'system' && m.subtype === 'init') {
          t.emit({ kind: 'session', model: m.model, id: m.session_id })
          if (m.tools?.length) reject(Error('Unexpected tools enabled in restricted Claude Code.'))
        }
        if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') {
          text += m.event.delta.text
          t.emit({ kind: 'delta', text: m.event.delta.text })
        }
        if (m.type === 'assistant' && m.message?.content)
          for (const item of m.message.content)
            if (item.type === 'tool_use') t.emit({ kind: 'tool', text: redact(item.name) })
        if (m.type === 'result') {
          if (m.is_error || m.subtype !== 'success')
            return reject(Error(redact(m.result || m.errors?.join(' ') || m.subtype)))
          const usage = claudeReading(m.usage, m.total_cost_usd)
          if (usage) t.emit(usage)
          resolve(validateResult(m.result || text, t.signal))
        }
      }
      p.send({
        type: 'user',
        message: {
          role: 'user',
          content: [
            ...t.images.map((x) => ({
              type: 'image',
              source: { type: 'base64', media_type: x.mime, data: x.data },
            })),
            { type: 'text', text: t.prompt },
          ],
        },
      })
      p.child.stdin.end()
    })
  } finally {
    p.close()
  }
}
