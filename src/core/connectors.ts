import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { cpus, freemem, totalmem, uptime } from 'node:os'
import { join, resolve } from 'node:path'
import { mkdirSync, statSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { Registry } from './registry'
import { cleanEnv, redact, serviceData } from '../agents/process'
import { canUseTool, requireOption, requireTool } from './policy'
import type { Server, Tool } from '../shared/types'
import type { Gateway } from '../agents'
import { builtin, usageServer, usageTool, activityTool, pretty } from '../shared/capabilities'
const deviceId = 'lab-device'
const load = () =>
  cpus().reduce(
    (s, c) => {
      const a = c.times
      return { idle: a.idle + s.idle, total: s.total + a.sys + a.user + a.idle + a.nice + a.irq }
    },
    { idle: 0, total: 0 },
  )
async function vitals() {
  const a = load()
  await new Promise((resolve) => setTimeout(resolve, 240))
  const b = load(),
    loadPercent = Math.max(
      0,
      Math.min(100, Math.round((1 - (b.idle - a.idle) / Math.max(1, b.total - a.total)) * 100)),
    )
  return {
    at: new Date().toISOString(),
    totalMB: Math.round(totalmem() / 1048576),
    freeMB: Math.round(freemem() / 1048576),
    cores: cpus().length,
    uptimeHours: +(uptime() / 3600).toFixed(2),
    loadPercent,
  }
}
export class Connectors {
  private clients = new Map<string, Client>()
  private local?: McpServer
  private localTools: Tool[] = []
  private reads = new Set<string>()
  private lastUsage = new Map<string, number>()
  constructor(
    public db: Registry,
    private gateway?: Gateway,
    readonly managed?: {
      servers: Server[]
      transport: (server: Server, cwd: string) => StdioClientTransport
    },
  ) {}
  get tools(): Tool[] {
    const tools = this.localTools.slice()
    if (this.gateway) {
      tools.push(builtin(usageServer, usageTool)!, builtin(usageServer, activityTool)!)
      if (this.db.policy.codexTools) tools.push(...this.gateway.connections.map((x) => x.public))
    }
    return tools.filter((t) => canUseTool(this.db.policy, t.server, t.tool))
  }
  servers() {
    if (this.managed) return this.managed.servers
    const list = this.db.policy.customMcp ? this.db.all('server') : []
    if (canUseTool(this.db.policy, 'lab-device', 'vitals'))
      list.unshift({
        id: deviceId,
        name: 'Device vitals',
        enabled: true,
        command: 'Built-in MCP',
        args: [],
      })
    if (this.gateway) {
      const inherited = new Map(
        this.tools
          .filter((t) => t.source === 'codex' || t.server === usageServer)
          .map((t) => [t.server, t]),
      )
      for (const [id, t] of inherited)
        list.push({
          id,
          name: t.server === usageServer ? 'Codex usage' : t.service!,
          enabled: true,
          command: t.server === usageServer ? 'Built in' : 'From Codex',
          args: [],
        })
    }
    return list
  }
  async sync() {
    const servers = this.servers().filter(
      (s) => s.id !== usageServer && !s.id.startsWith('codex.') && s.enabled,
    )
    for (const id of this.clients.keys()) if (!servers.some((s) => s.id === id)) await this.closeOne(id)
    await Promise.all(servers.filter((s) => !this.clients.has(s.id)).map((s) => this.connect(s)))
  }
  async start() {
    await this.sync()
  }
  async connect(server: Server) {
    const id = server.id
    await this.closeOne(id)
    const client = new Client({ name: 'artifacts-lab', version: '3.1.1' }, { capabilities: {} })
    try {
      if (id === deviceId) {
        const local = (this.local = new McpServer({ name: deviceId, version: '3.1.1' }))
        local.registerTool(
          'vitals',
          {
            description:
              'Read current device CPU load, memory, uptime and logical cores. No file or network access.',
            inputSchema: {},
            annotations: { readOnlyHint: true },
          },
          async () => ({ content: [{ type: 'text', text: JSON.stringify(await vitals()) }] }),
        )
        const [c, s] = InMemoryTransport.createLinkedPair()
        await local.connect(s)
        await client.connect(c)
      } else {
        if (!this.managed) requireOption(this.db.policy, 'customMcp')
        const cwd = join(this.db.policy.storage, 'Connectors', id)
        mkdirSync(cwd, { recursive: true })
        const transport = this.managed
          ? this.managed.transport(server, cwd)
          : new StdioClientTransport({
              command: server.command,
              args: server.args,
              env: cleanEnv(),
              cwd,
              stderr: 'ignore',
            })
        await client.connect(transport, { timeout: 10000 })
      }
      const available = await client.listTools({}, { timeout: 10000 })
      if (!this.managed && !canUseTool(this.db.policy, id, id === deviceId ? 'vitals' : '*')) {
        await client.close()
        return
      }
      this.localTools.push(
        ...available.tools
          .filter((t) => {
            try {
              return (
                /^[\w.-]{1,128}$/.test(t.name) && serviceData([t.name, t.inputSchema]).length <= 26000
              )
            } catch {
              return false
            }
          })
          .map((t) => ({
            server: id,
            service: id === deviceId ? 'This PC' : server.name,
            label: builtin(id, t.name)?.label || pretty(t.name),
            source: id === deviceId ? ('built-in' as const) : ('local' as const),
            readOnly:
              id === deviceId ||
              (t.annotations?.readOnlyHint === true && t.annotations.destructiveHint !== true),
            tool: t.name,
            description: redact(t.description || ''),
            inputSchema: t.inputSchema,
          })),
      )
      if (this.managed) {
        server.enabled = true
        client.onclose = () => {
          if (this.clients.get(id) !== client) return
          server.enabled = false
          server.error = 'Disconnected. Review and reconnect the server.'
          void this.closeOne(id)
        }
      }
      this.clients.set(id, client)
      delete server.error
    } catch (e) {
      server.error = redact(e)
      await client.close().catch(() => {})
    }
    if (id !== deviceId && !this.managed) this.db.put('server', server)
  }
  async add(name: string, command: string, args: string[]) {
    requireOption(this.db.policy, 'customMcp')
    if (
      !/^[a-zA-Z]:[\\/].+\.exe$/i.test(command) ||
      !statSync(command).isFile() ||
      !name.trim() ||
      args.length > 24 ||
      args.some((a) => a.length > 2048 || /token|secret|password|api[-_]?key/i.test(a))
    )
      throw Error('Choose a trusted local executable. Credentials are not accepted in arguments.')
    const server: Server = {
      id: randomUUID(),
      name: name.slice(0, 60),
      command: resolve(command),
      args,
      enabled: true,
    }
    this.db.put('server', server)
    await this.connect(server)
  }
  async remove(id: string) {
    requireOption(this.db.policy, 'customMcp')
    this.db.require('server', id)
    await this.closeOne(id)
    this.db.delete('server', id)
    for (const g of this.db.all('grant'))
      if (g.action.startsWith('tool/' + id + '/') || g.action.startsWith('refresh/' + id + '/'))
        this.db.delete('grant', g.id)
    for (const job of this.db.all('job'))
      if (job.server === id) {
        job.enabled = false
        delete job.blocked
        job.error = 'Connector removed'
        this.db.put('job', job)
      }
  }
  async closeOne(id: string) {
    this.localTools = this.localTools.filter((t) => t.server !== id)
    const c = this.clients.get(id)
    this.clients.delete(id)
    await c?.close().catch(() => {})
    if (id === deviceId) await this.local?.close().catch(() => {})
  }
  async close() {
    await Promise.all([...this.clients.keys()].map((id) => this.closeOne(id)))
  }
  async invoke(
    server: string,
    tool: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    bind?: (fingerprint: string) => void,
  ) {
    signal.throwIfAborted()
    requireTool(this.db.policy, server, tool)
    if (!this.tools.some((t) => t.server === server && t.tool === tool))
      throw Error('This connection is unavailable. Refresh Connections.')
    const link = this.gateway?.connections.find(
      (t) => t.public.server === server && t.public.tool === tool,
    )
    if (this.gateway && (server === usageServer || link)) {
      if (server === usageServer && Object.keys(args).length) throw Error('Usage takes no arguments.')
      const key = server + '/' + tool
      if (this.reads.has(key)) throw Error('A reading is already in progress.')
      if (server === usageServer && Date.now() - (this.lastUsage.get(key) || 0) < 1500)
        throw Error('Please wait a moment before refreshing usage.')
      this.reads.add(key)
      try {
        if (link) {
          serviceData(args)
          bind?.(link.fingerprint)
        }
        const { value, binding } = await this.gateway.readConnection(
          signal,
          link,
          args,
          server === usageServer && tool === activityTool,
        )
        signal.throwIfAborted()
        requireTool(this.db.policy, server, tool)
        bind?.(binding)
        if (!link) {
          this.lastUsage.set(key, Date.now())
          return value
        }
        const result = this.unwrap(value)
        serviceData(result)
        return result
      } finally {
        this.reads.delete(key)
      }
    }
    const client = this.clients.get(server)
    if (!client) throw Error('This connection is not running. Refresh Connections.')
    const result = await client.callTool({ name: tool, arguments: args }, undefined, {
      signal,
      timeout: 30000,
    })
    requireTool(this.db.policy, server, tool)
    if (!('content' in result)) throw Error('Unsupported tool response.')
    const value = this.unwrap({
      content: result.content,
      isError: result.isError,
      structuredContent: result.structuredContent,
    })
    serviceData(value)
    return value
  }
  private unwrap(result: { content?: unknown; isError?: unknown; structuredContent?: unknown }) {
    const content = Array.isArray(result.content)
      ? result.content
          .filter((c) => c.type === 'text')
          .map((c) => c.text)
          .join('\n')
      : ''
    if (result.isError) throw Error(redact(content || 'MCP call failed'))
    if (content.length > 900000) throw Error('Tool result too large')
    if (result.structuredContent && JSON.stringify(result.structuredContent).length <= 900000)
      return result.structuredContent
    try {
      return JSON.parse(content)
    } catch {
      return content
    }
  }
}
