import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import type { CopilotClient } from '@microsoft/copilot-sdk'
import { runSession } from '../src/agents/copilot'
import type { ProviderEvent, Turn } from '../src/shared/agent'

test('controlled Copilot SDK events use a fresh session with no inherited tools or host approval', async () => {
  const events: ProviderEvent[] = []
  const handlers = new Map<string, (event: unknown) => void>()
  let deleted = '',
    disconnected = false
  type Options = {
    permissions: { onRequest: (req: { kind: string }) => Promise<{ kind: string }> }
    tools: { availableTools: string[] }
    mcp: { servers: object }
    enableConfigDiscovery: boolean
    extensions: { enabled: boolean }
  }
  const c = {
    createSession: async (options: Options) => {
      assert.equal(options.enableConfigDiscovery, false)
      assert.ok('skills' in options && (options.skills as { enabled: boolean }).enabled === false)
      assert.ok(
        'git' in options &&
          (options.git as { enableHostGitOperations: boolean }).enableHostGitOperations === false,
      )
      assert.deepEqual(options.tools.availableTools, [])
      assert.deepEqual(options.mcp.servers, {})
      assert.equal(options.extensions.enabled, false)
      return {
        rpc: {
          options: {
            update: async (config: unknown) => {
              assert.deepEqual(config, { plugins: { installed: [] } })
            },
          },
        },
        sessionId: 'synthetic-session',
        on: (key: string, cb: (v: unknown) => void) => handlers.set(key, cb),
        sendAndWait: async () => {
          const answer = await options.permissions.onRequest({ kind: 'write' })
          assert.equal(answer.kind, 'user-not-available')
          handlers.get('assistant.message_delta')?.({ data: { deltaContent: 'controlled' } })
          handlers.get('assistant.usage')?.({ data: { inputTokens: 3, outputTokens: 2 } })
        },
        disconnect: async () => {
          disconnected = true
        },
      }
    },
    deleteSession: async (id: string) => {
      deleted = id
    },
  } as unknown as CopilotClient
  const t: Turn = {
    provider: 'copilot',
    cwd: tmpdir(),
    images: [],
    system: 'test',
    prompt: 'test',
    emit: (e) => events.push(e),
    signal: AbortSignal.timeout(2000),
  }
  assert.equal(await runSession(c, t, 'test-model'), 'controlled')
  assert.equal(deleted, 'synthetic-session')
  assert.equal(disconnected, true)
  assert.deepEqual(
    events.map((x) => x.kind),
    ['session', 'warning', 'delta', 'usage'],
  )
})
