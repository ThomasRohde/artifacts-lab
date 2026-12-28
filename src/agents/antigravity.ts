import { Pipe, redact, validateResult, brief } from './process'
import type { Agent, Turn } from '../shared/agent'
async function start(cwd: string, signal: AbortSignal) {
  const p = new Pipe(
    'agy',
    ['acp', '--sandbox', '--disable-telemetry', '--include-default-customizations=false'],
    cwd,
    signal,
    true,
  )
  try {
    const info = await p.request('initialize', {
      protocolVersion: 1,
      clientCapabilities: {},
      clientInfo: { name: 'Artifacts Lab', version: '1.2.1' },
    })
    if (info.protocolVersion !== 1) throw Error('Unsupported ACP protocol')
    const session = await p.request('session/new', { cwd, mcpServers: [] })
    return { p, session, images: !!info.agentCapabilities.promptCapabilities?.image }
  } catch (e) {
    p.close()
    throw e
  }
}
export async function inspectAgy(cwd: string, signal: AbortSignal): Promise<Partial<Agent>> {
  const usage = JSON.parse(await brief('agy', ['usage', '--json'], cwd, 25000))
  if (!/limit remaining/i.test(usage.response || ''))
    throw Error('Could not confirm an Antigravity quota account. Run agy login and agy usage.')
  const { p, session, images } = await start(cwd, signal)
  try {
    const option = (id: string) => session.configOptions?.find((x: any) => x.id === id)
    const efforts = option('thought_level')?.options.map((v: any) => v.value) || []
    const model = option('model')
    return {
      auth: 'Google · quota account',
      available: true,
      runtime: false,
      models: (model?.options || []).map((m: any) => ({
        id: m.value,
        name: m.name || m.value,
        efforts,
        images,
        default: m.value === model.currentValue,
      })),
    }
  } finally {
    p.close()
  }
}
export async function antigravity(t: Turn) {
  if (t.runtime) throw Error('Antigravity ACP is available for user-initiated edits only.')
  const { p, session } = await start(t.cwd, t.signal)
  try {
    const sessionId = session.sessionId
    const set = (configId: string, value: string) =>
      p.request('session/set_config_option', { sessionId, configId, value })
    if (t.model) await set('model', t.model)
    if (t.effort) await set('thought_level', t.effort)
    if (session.modes?.currentModeId !== 'plan')
      await p.request('session/set_mode', { sessionId, modeId: 'plan' })
    t.emit({
      kind: 'session',
      model: t.model || session.models?.currentModelId || 'Antigravity',
      id: sessionId,
    })
    let text = ''
    p.stopRequest = () => p.send({ method: 'session/cancel', params: { sessionId } })
    p.onEvent = (m) => {
      if (m.id != null) {
        if (m.method === 'session/request_permission')
          p.send({ id: m.id, result: { outcome: { outcome: 'cancelled' } } })
        else p.send({ id: m.id, error: { code: -32601, message: 'No client tools available' } })
        t.emit({ kind: 'warning', text: 'Declined external request', detail: redact(m.method) })
        return
      }
      if (m.method !== 'session/update' || m.params.sessionId !== sessionId) return
      const u = m.params.update
      if (u.sessionUpdate === 'agent_message_chunk' && u.content.type === 'text') {
        text += u.content.text
        t.emit({ kind: 'delta', text: u.content.text })
      }
      if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update')
        t.emit({
          kind: 'tool',
          text: redact(u.title || u.kind || 'Agent tool'),
          detail: redact(u.status || ''),
        })
      if (u.sessionUpdate === 'usage_update' && typeof u.used === 'number')
        t.emit({ kind: 'usage', tokens: u.used, limit: u.size })
    }
    const prompt = [
      { type: 'text', text: t.system + '\n\n' + t.prompt },
      ...t.images.map((x) => ({ type: 'image', mimeType: x.mime, data: x.data })),
    ]
    const reply = await p.request('session/prompt', { sessionId, prompt })
    if (reply.stopReason !== 'end_turn')
      throw Error(t.signal.aborted ? 'Cancelled' : redact(reply.stopReason))
    return validateResult(text, t.signal)
  } finally {
    p.close()
  }
}
