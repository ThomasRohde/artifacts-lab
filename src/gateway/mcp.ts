import { setTimeout as delay } from 'node:timers/promises'
import type { Socket } from 'node:net'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import {
  JSONRPCMessageSchema,
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  SubscribeRequestSchema,
  UnsubscribeRequestSchema,
  McpError,
  ErrorCode,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import { safeJSON } from '../contracts/schema'
import type { Router, Registration, Command } from './router'
import { failure, fingerprint } from './store'

export function mcpChannel(
  router: Router,
  r: Registration,
  socket: Socket,
  send: (value: unknown) => void,
) {
  const server = new Server(
    { name: 'artifacts-lab', version: '4.0.0' },
    {
      capabilities: { tools: { listChanged: true }, resources: { listChanged: true, subscribe: true } },
    },
  )
  const subscriptions = new Map<string, () => void>()
  const connection = new AbortController()
  const signalFor = (call: AbortSignal) =>
    AbortSignal.any([call, connection.signal, AbortSignal.timeout(60000)])
  const map = () =>
    router.list(r).flatMap((app) =>
      app.capabilities.map((c) => {
        const suffix = fingerprint([app.id, c.name, c.version]).slice(0, 12)
        const key =
          'lab_' + c.name.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 36) + '_v' + c.version + '_' + suffix
        const uri = 'artifacts-lab://' + app.id + '/' + c.name + '/v' + c.version
        const title = app.name + ' · ' + c.title
        const base = {
          name: key,
          title,
          description: 'From ' + app.name + ' (' + app.id.slice(0, 8) + '). ' + c.description,
        }
        return { app: app.id, cap: c, base, key, uri }
      }),
    )
  const active = () => map().filter((e) => ['query', 'action', 'event'].includes(e.cap.kind))
  const resources = () => map().filter((e) => e.cap.kind === 'resource')
  const find = (uri: string) => {
    const target = resources().find((e) => e.uri === uri)
    if (!target)
      throw new McpError(ErrorCode.InvalidParams, 'Resource unavailable. Review this client in Lab.')
    return target
  }
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const tools: Tool[] = active().map(({ cap: c, base }) => ({
      ...base,
      inputSchema: c.inputSchema as Tool['inputSchema'],
      outputSchema: c.outputSchema as Tool['outputSchema'],
      annotations: {
        readOnlyHint: c.readOnly,
        destructiveHint: c.kind === 'action',
        idempotentHint: c.readOnly,
        openWorldHint: false,
      },
    }))
    return { tools }
  })
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    try {
      const e = active().find((x) => x.key === request.params.name)
      if (!e) throw new McpError(ErrorCode.InvalidParams, 'Tool unavailable. Refresh the tool list.')
      const { cap: c } = e
      const op = c.kind === 'query' ? 'query' : c.kind === 'event' ? 'emit' : 'invoke'
      const q: Command = {
        op,
        app: e.app,
        name: c.name,
        version: c.version,
        input: request.params.arguments || {},
      }
      const requestId = request.params._meta?.['artifacts-lab/idempotencyKey']
      if (requestId !== undefined && !c.readOnly) {
        if (typeof requestId !== 'string') throw Error('Use a string idempotency key.')
        q.meta = { id: requestId }
      }
      const token = extra._meta?.progressToken
      const updates: Promise<void>[] = []
      const signal = signalFor(extra.signal)
      const value = await router.call(r, q, signal, (n) => {
        if (token != null)
          updates.push(
            extra.sendNotification({
              method: 'notifications/progress',
              params: { progressToken: token, progress: n, total: 1 },
            }),
          )
      })
      if (updates.length) {
        // Stdio clients dispatch notifications asynchronously. Let the completion frame
        // drain separately before their response handler retires the progress token.
        await Promise.all(updates)
        await delay(16, undefined, { signal })
        router.current(r)
      }
      return {
        structuredContent: value as Record<string, unknown>,
        content: [{ type: 'text' as const, text: JSON.stringify(value) }],
      }
    } catch (e) {
      const detail =
        e instanceof McpError
          ? { code: 'UNAVAILABLE', message: 'Tool unavailable. Refresh access in Lab.' }
          : failure(e)
      return {
        isError: true,
        content: [{ type: 'text' as const, text: JSON.stringify({ error: detail }) }],
      }
    }
  })
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: resources().map(({ uri, base }) => ({ ...base, uri, mimeType: 'application/json' })),
  }))
  server.setRequestHandler(ReadResourceRequestSchema, async (req, extra) => {
    const { app, cap, uri } = find(req.params.uri)
    try {
      const value = await router.call(
        r,
        { op: 'resource', app, name: cap.name, version: cap.version },
        signalFor(extra.signal),
      )
      return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(value) }] }
    } catch (e) {
      throw new McpError(ErrorCode.InvalidRequest, failure(e).message)
    }
  })
  server.setRequestHandler(SubscribeRequestSchema, async (req) => {
    const { app, cap, uri } = find(req.params.uri)
    if (!r.grants.some((g) => g.app === app && g.name === cap.name && g.mode === 'always'))
      throw new McpError(ErrorCode.InvalidRequest, 'A subscription requires standing access.')
    if (!subscriptions.has(uri)) subscriptions.set(uri, router.follow(r.id, app, cap.name))
    return {}
  })
  server.setRequestHandler(UnsubscribeRequestSchema, async (req) => {
    subscriptions.get(req.params.uri)?.()
    subscriptions.delete(req.params.uri)
    return {}
  })
  const waiting = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const changes = (app: string, source: string, repository?: string) => {
    if (!subscriptions.size) return
    // A resource update is itself information. Do not signal a write to a
    // different repository or to an unrelated stream on the same service.
    const service = router.services.get(app)
    if (!service) return
    for (const grant of r.grants) {
      if (
        grant.app !== app ||
        grant.mode !== 'always' ||
        (grant.repository && grant.repository !== repository)
      )
        continue
      const cap = service.spec.capabilities.find(
        (c) => c.kind === 'resource' && c.name === grant.name && c.source === source,
      )
      if (!cap) continue
      const uri = 'artifacts-lab://' + app + '/' + cap.name + '/v' + cap.version
      if (subscriptions.has(uri)) waiting.add(uri)
    }
    if (!waiting.size) return
    timer ??= setTimeout(() => {
      timer = undefined
      try {
        for (const e of resources())
          if (
            waiting.has(e.uri) &&
            subscriptions.has(e.uri) &&
            router.state(router.service(e.app)) === 'available'
          )
            void server.sendResourceUpdated({ uri: e.uri }).catch(() => socket.destroy())
      } catch {
        socket.destroy()
      }
      waiting.clear()
    }, 200)
  }
  const catalogue = () => {
    void Promise.all([server.sendToolListChanged(), server.sendResourceListChanged()]).catch(() =>
      socket.destroy(),
    )
  }
  router.catalogueListeners.add(catalogue)
  router.listeners.add(changes)
  const transport: Transport = {
    async start() {},
    async send(value) {
      send(value)
    },
    async close() {
      socket.end()
    },
  }
  socket.once('close', () => {
    connection.abort()
    if (timer) clearTimeout(timer)
    for (const stop of subscriptions.values()) stop()
    router.catalogueListeners.delete(catalogue)
    router.listeners.delete(changes)
    transport.onclose?.()
  })
  void server.connect(transport).catch(() => socket.destroy())
  return (value: unknown) => {
    safeJSON(value, 524288)
    router.limit('mcp:' + r.id)
    const frame = JSONRPCMessageSchema.parse(value)
    transport.onmessage?.(frame)
  }
}
