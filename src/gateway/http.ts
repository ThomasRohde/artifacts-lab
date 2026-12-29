import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { existsSync, unlinkSync } from 'node:fs'
import { fail, failure } from './store'
import { mac, same, replace, uid, type PipeHost } from './pipe'
import { command, type Command, type Registration } from './router'
import { safeJSON } from '../contracts/schema'

const paths: Record<string, Command['op']> = {
  queries: 'query',
  actions: 'invoke',
  events: 'emit',
  resources: 'resource',
  subscriptions: 'subscribe',
  batches: 'batch',
}
export function spec(router: PipeHost['router'], r: Registration) {
  const operations: Record<string, unknown> = {}
  for (const app of router.list(r)) {
    const prefix = '/v1/apps/' + app.id
    operations[prefix + '/capabilities'] = {
      get: {
        summary: 'Approved capabilities for ' + app.name,
        responses: { 200: { description: 'Typed operations for this registration' } },
      },
    }
    for (const c of app.capabilities) {
      if (c.kind === 'event') {
        const entry = {
          type: 'object',
          additionalProperties: false,
          required: ['input'],
          properties: { input: c.inputSchema, meta: { $ref: '#/components/schemas/Meta' } },
        }
        operations[prefix + '/batches/' + c.name] = {
          post: {
            summary: 'Batch · ' + c.title,
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['batch'],
                    properties: { batch: { type: 'array', minItems: 1, maxItems: 100, items: entry } },
                  },
                },
              },
            },
            responses: {
              200: {
                description: 'One transaction',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      properties: { results: { type: 'array', items: c.outputSchema } },
                    },
                  },
                },
              },
            },
          },
        }
      }
      const route = (
        {
          query: 'queries',
          action: 'actions',
          event: 'events',
          topic: 'subscriptions',
          resource: 'resources',
        } as const
      )[c.kind]
      const method = c.kind === 'resource' ? 'get' : 'post'
      operations['/v1/apps/' + app.id + '/' + route + '/' + c.name] = {
        [method]: {
          summary: c.title,
          description: c.description,
          ...(method === 'post'
            ? {
                requestBody: {
                  content: {
                    'application/json': {
                      schema:
                        c.kind === 'topic'
                          ? {
                              type: 'object',
                              properties: {
                                cursor: { type: 'integer' },
                                repository: { type: 'string' },
                              },
                            }
                          : c.inputSchema,
                    },
                  },
                },
              }
            : {}),
          responses: {
            200: {
              description: 'Authorized result',
              content: {
                [c.kind === 'topic' ? 'text/event-stream' : 'application/json']: {
                  schema: c.outputSchema,
                },
              },
            },
          },
        },
      }
    }
  }
  operations['/v1/openapi.json'] = {
    get: {
      summary: 'Current per-client API',
      responses: { 200: { description: 'This OpenAPI document' } },
    },
  }
  operations['/v1/request'] = {
    post: {
      summary: 'Execute one broker command',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['op'],
              properties: {
                op: { type: 'string', enum: command.shape.op.options.filter((op) => op !== 'publish') },
                app: { type: 'string' },
                name: { type: 'string' },
                version: { type: 'integer' },
                input: { type: 'object' },
                meta: { $ref: '#/components/schemas/Meta' },
                batch: { type: 'array', maxItems: 100 },
                cursor: { type: 'integer' },
                repository: { type: 'string' },
              },
              additionalProperties: false,
            },
          },
        },
      },
      responses: { 200: { description: 'JSON result wrapped in value' } },
    },
  }
  const tag = { type: 'string', pattern: '^[A-Za-z0-9._:-]{1,100}$' }
  const schemas = {
    Meta: {
      type: 'object',
      properties: { id: tag, correlation: tag, cause: tag, at: { type: 'integer', minimum: 0 } },
      additionalProperties: false,
    },
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Artifacts Lab · ' + router.policy.profile, version: '1.0.0' },
    security: [{ Lab: [] }],
    components: {
      schemas,
      securitySchemes: {
        Lab: {
          type: 'apiKey',
          in: 'header',
          name: 'Authorization',
          description: 'Lab HMAC proof. See the local Gateway guide.',
        },
      },
    },
    paths: {
      '/v1/apps': { get: { responses: { 200: { description: 'Authorized apps' } } } },
      ...operations,
    },
  }
}
export class Loopback {
  private server?: Server
  private nonce = new Map<string, number>()
  private sessions = new Map<ServerResponse, string>()
  private generation = uid()
  port = 0
  constructor(readonly host: PipeHost) {
    host.otherClose = (id) => {
      for (const [res, key] of this.sessions)
        if (!id || id === key) {
          this.sessions.delete(res)
          res.destroy()
        }
    }
  }
  private get endpoint() {
    return join(this.host.root, 'endpoint.json')
  }
  async open() {
    if (this.server) return
    const router = this.host.router
    if (!router.settings.enabled || !router.settings.http || !router.allowed('http')) return
    await this.host.start()
    this.generation = uid()
    const server = (this.server = createServer(
      { maxHeaderSize: 8192, requestTimeout: 10000, headersTimeout: 5000, keepAliveTimeout: 1500 },
      (req, res) => {
        void this.handle(req, res)
      },
    ))
    server.maxConnections = 36
    server.maxRequestsPerSocket = 30
    server.on('clientError', (_, socket) => socket.destroy())
    server.on('checkContinue', (_, res) => {
      res.writeHead(417).end()
    })
    try {
      await new Promise<void>((ok, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => {
          server.off('error', reject)
          ok()
        })
      })
      server.on('error', () => this.close())
      const bound = server.address()
      if (!bound || typeof bound === 'string' || bound.address !== '127.0.0.1') throw Error()
      this.port = bound.port
      replace(
        this.endpoint,
        JSON.stringify({ profile: router.policy.profile, port: this.port, instance: this.generation }),
      )
    } catch {
      this.close()
      fail('UNAVAILABLE', 'The loopback endpoint could not start. Check local policy and retry.')
    }
  }
  close() {
    if (!this.server) return
    for (const res of this.sessions.keys()) res.destroy()
    this.server.close()
    this.server.closeAllConnections()
    this.server = undefined
    this.nonce.clear()
    this.port = 0
    if (existsSync(this.endpoint)) unlinkSync(this.endpoint)
  }
  connected(id: string) {
    return [...this.sessions.values()].filter((x) => x === id).length
  }
  get streams() {
    return this.sessions.size
  }
  private async handle(req: IncomingMessage, res: ServerResponse) {
    const router = this.host.router
    const signal = new AbortController()
    res.once('close', () => {
      this.sessions.delete(res)
      signal.abort()
    })
    res.on('error', () => res.destroy())
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    try {
      const path = req.url || '',
        method = req.method || ''
      const hdr = req.headers
      if (
        !this.port ||
        req.socket.remoteAddress !== '127.0.0.1' ||
        hdr.host !== '127.0.0.1:' + this.port ||
        hdr.origin !== undefined ||
        hdr.referer !== undefined ||
        hdr.cookie !== undefined ||
        Object.keys(hdr).some((k) => k.startsWith('sec-fetch-') || k.startsWith('x-forwarded-')) ||
        !['GET', 'POST'].includes(method) ||
        !/^\/v1\/[a-zA-Z0-9._/-]{1,250}$/.test(path) ||
        hdr['content-encoding'] ||
        hdr['transfer-encoding']
      )
        fail('DENIED', 'Use an approved local application.')
      const match = /^Lab ([a-f0-9]{32}):(\d{13}):([a-f0-9]{32}):([a-zA-Z0-9+/]{43}=)$/.exec(
        hdr.authorization || '',
      )
      if (!match) fail('DENIED', 'A local request signature is required.')
      const [, id, time, salt, proof] = match
      const client = router.clients.get(id),
        key = this.host.keys.get(id)
      if (!client || client.type !== 'http' || !key || Math.abs(Date.now() - Number(time)) > 30000)
        fail('DENIED', 'Request authentication failed.')
      if (
        method === 'POST' &&
        !/^application\/json(?:;\s*charset=utf-8)?$/i.test(hdr['content-type'] || '')
      )
        fail('INVALID', 'Send a JSON body.')
      const length = Number(hdr['content-length'] || 0)
      if (length > 524288 || (method === 'GET' && length)) fail('LIMIT', 'Check the request size.')
      const pieces: Buffer[] = []
      let size = 0
      req.setTimeout(8000, () => req.destroy())
      for await (const piece of req) {
        size += piece.length
        if (size > 524288) fail('LIMIT', 'Request too large.')
        pieces.push(piece)
      }
      req.setTimeout(0)
      const body = Buffer.concat(pieces)
      const digest = createHash('sha256').update(body).digest('hex')
      const expected = mac(
        key,
        [router.policy.profile, this.generation, method, path, time, salt, digest].join('|'),
      )
      if (
        Math.abs(Date.now() - Number(time)) > 30000 ||
        !same(proof, expected) ||
        this.nonce.has(id + salt)
      )
        fail('DENIED', 'Request authentication failed.')
      const now = Date.now()
      for (const [k, v] of this.nonce) {
        if (v >= now) break
        this.nonce.delete(k)
      }
      if (this.nonce.size >= 12000) fail('BUSY', 'Try again later.')
      this.nonce.set(id + salt, now + 61000)
      router.current(client)
      this.sessions.set(res, id)
      const input = size ? JSON.parse(body.toString('utf8')) : {}
      safeJSON(input, 524288)
      if (!input || typeof input !== 'object' || Array.isArray(input))
        fail('INVALID', 'Send a JSON object.')
      if (path === '/v1/openapi.json' && method === 'GET') {
        router.limit(id)
        res.end(JSON.stringify(spec(router, client)))
        return
      }
      const q = this.parse(method, path, input)
      const stream = path !== '/v1/request' && q.op === 'subscribe'
      const value = await router.call(
        client,
        q,
        AbortSignal.any([signal.signal, AbortSignal.timeout(30000)]),
      )
      router.current(client)
      if (signal.signal.aborted) return
      if (stream) {
        this.stream(res, client, q, value, signal.signal)
        return
      }
      res.end(JSON.stringify(path === '/v1/request' ? { value } : value))
    } catch (err) {
      const error = failure(err)
      if (res.headersSent || res.destroyed) {
        res.destroy()
        return
      }
      res.statusCode =
        (
          {
            DENIED: 403,
            INVALID: 400,
            BUSY: 429,
            LIMIT: 413,
            CONFLICT: 409,
            UNAVAILABLE: 503,
          } as Record<string, number>
        )[error.code] || 400
      res.setHeader('Connection', 'close')
      res.end(JSON.stringify({ error }))
    }
  }
  private parse(method: string, path: string, input: any): Command {
    if (path === '/v1/request' && method === 'POST') return command.parse(input)
    if (path === '/v1/apps' && method === 'GET') return { op: 'apps' }
    const [, v, apps, app, group, name, ...more] = path.split('/')
    if (v !== 'v1' || apps !== 'apps' || !app || more.length)
      fail('INVALID', 'Use a documented v1 endpoint.')
    if (group === 'capabilities' && !name && method === 'GET') return { op: 'capabilities', app }
    if (!Object.hasOwn(paths, group) || !name || method !== (group === 'resources' ? 'GET' : 'POST'))
      fail('INVALID', 'Check the operation name and method.')
    const op = paths[group]
    if (op === 'subscribe' || op === 'batch') {
      const allowed = op === 'subscribe' ? ['repository', 'cursor'] : ['batch']
      if (Object.keys(input).some((k) => !allowed.includes(k)))
        fail('INVALID', 'Check the event options.')
      return command.parse({ ...input, op, app, name })
    }
    return { op, app, name, input }
  }
  private stream(res: ServerResponse, r: Registration, q: Command, initial: any, signal: AbortSignal) {
    const router = this.host.router
    const app = router.resolve(r, q.app).id
    let cursor = 0,
      busy: ReturnType<typeof setTimeout> | undefined
    res.setHeader('Content-Type', 'text/event-stream')
    res.flushHeaders()
    const push = (page: any) => {
      if (page.gap) res.write('event: gap\ndata: {}\n\n')
      for (const item of page.items) {
        if (res.writableLength > 1048576) {
          res.destroy()
          return
        }
        res.write('id: ' + item.sequence + '\nevent: change\ndata: ' + JSON.stringify(item) + '\n\n')
      }
      cursor = page.cursor
    }
    const changed = (id: string) => {
      if (id !== app || busy || signal.aborted) return
      busy = setTimeout(async () => {
        busy = undefined
        try {
          const page = (await router.call(r, { ...q, cursor }, signal)) as any
          if (page.items.length) {
            push(page)
            changed(id)
          }
        } catch {
          res.end()
        }
      }, 100)
    }
    router.listeners.add(changed)
    const untrack = router.follow(r.id, app, q.name!)
    const heartbeat = setInterval(() => {
      try {
        router.current(r)
        if (router.state(router.service(app)) !== 'available' || res.writableLength > 1048576)
          throw Error()
        res.write(': connected\n\n')
      } catch {
        res.end()
      }
    }, 15000)
    res.once('close', () => {
      untrack()
      clearInterval(heartbeat)
      if (busy) clearTimeout(busy)
      router.listeners.delete(changed)
    })
    push(initial)
    changed(app)
  }
}
