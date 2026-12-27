// Real CLI and SDK. The only model endpoint is loopback. The string used here is synthetic.
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { strict as assert } from 'node:assert'
import { byok } from '../src/agents/copilot'
import { policyFor } from '../src/core/policy'
import { randomUUID } from 'node:crypto'
const id = randomUUID(),
  key = 'sk-fixture-' + randomUUID(),
  model = 'gpt-5.4'
let mode = 'ok',
  reads = 0
const cwd = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-sdk-'))
const requests: { route: string; authenticated: boolean; model: string; tools: number }[] = []
const server = createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const input = JSON.parse(raw || '{}')
  requests.push({
    route: req.url!,
    authenticated: req.headers.authorization === 'Bearer ' + key,
    model: input.model,
    tools: input.tools?.length || 0,
  })
  if (mode === 'blocked') {
    res.writeHead(429, { 'content-type': 'application/json', 'x-should-retry': 'false' })
    return res.end(
      JSON.stringify({
        error: { message: 'fixture quota exhausted', type: 'insufficient_quota', code: 'insufficient_quota' },
      }),
    )
  }
  if (mode === 'cancel') {
    controller.abort()
    return res.end()
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
  let i = 0
  const send = (type: string, data: object) =>
    res.write(
      'event: ' + type + '\ndata: ' + JSON.stringify({ type, sequence_number: i++, ...data }) + '\n\n',
    )
  const r = {
    id: 'resp_synthetic',
    object: 'response',
    model,
    created_at: Math.floor(Date.now() / 1000),
    status: 'in_progress',
    output: [],
  }
  const item = { id: 'msg_synthetic', type: 'message', role: 'assistant', content: [], status: 'in_progress' }
  const ref = { item_id: item.id, output_index: 0, content_index: 0 }
  const part = { type: 'output_text', text: '', annotations: [] }
  send('response.created', { response: r })
  send('response.in_progress', { response: r })
  send('response.output_item.added', { output_index: 0, item })
  send('response.content_part.added', { ...ref, part })
  part.text = 'Studio fixture'
  for (const delta of ['Studio ', 'fixture']) send('response.output_text.delta', { ...ref, delta })
  send('response.output_text.done', { ...ref, text: part.text })
  send('response.content_part.done', { ...ref, part })
  const output = { ...item, status: 'completed', content: [part] }
  send('response.output_item.done', { output_index: 0, item: output })
  send('response.completed', {
    response: {
      ...r,
      status: 'completed',
      output: [output],
      usage: { input_tokens: 3, output_tokens: 2, total_tokens: 5 },
    },
  })
  res.end()
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
let controller = new AbortController()
const policy = policyFor('Personal', cwd),
  events: string[] = []
const run = () =>
  byok(
    {
      cwd,
      provider: 'copilot',
      keyId: id,
      model,
      system: 'Reply only with the requested text.',
      prompt: 'Say Studio fixture',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
      images: [],
      emit: (e) => {
        events.push(e.kind)
      },
    },
    policy,
    async () => {
      reads++
      return key
    },
    'http://127.0.0.1:' + (server.address() as { port: number }).port + '/v1',
  )
try {
  assert.equal(await run(), 'Studio fixture')
  assert.ok(events.includes('delta') && events.includes('session'))
  mode = 'blocked'
  await assert.rejects(run, /quota/)
  mode = 'cancel'
  controller = new AbortController()
  await assert.rejects(run)
  assert.equal(controller.signal.aborted, true)
  assert.equal(requests.length, 3)
  assert.ok(
    requests.every((x) => x.model === model && x.authenticated && x.route === '/v1/responses' && !x.tools),
  )
  console.log(
    JSON.stringify(
      {
        fixture: 'localhost Responses API',
        requests,
        tokenCallbacks: reads,
        events,
        blocked: true,
        cancel: true,
      },
      null,
      2,
    ),
  )
} finally {
  server.closeAllConnections()
  server.close()
  console.error('Requests', requests.length, 'Events', events.join(','))
  rmSync(cwd, { recursive: true, force: true, maxRetries: 5 })
}
