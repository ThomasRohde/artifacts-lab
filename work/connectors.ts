import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { z } from 'zod'
import type { Server } from '../src/shared/types'
import type { Policy } from '../src/shared/profile'
import type { Connectors } from '../src/core/connectors'

export function workServers(input: unknown, policy: Policy) {
  const entries = z
    .array(
      z
        .object({
          name: z.string().regex(/^[\p{L}\d._ -]{1,60}$/u),
          script: z.string().regex(/^[A-Za-z]:\\[^"\r\n:]+\.[mc]js$/i),
          sha256: z.string().regex(/^[\da-f]{64}$/),
          tools: z
            .array(z.string().regex(/^[\w.-]{1,128}$/))
            .min(1)
            .max(64),
        })
        .strict(),
    )
    .max(8)
    .parse(input ?? [])
  const servers: Server[] = entries.map(({ name, script, sha256, tools }) => {
    const id =
      'work.' +
      createHash('sha256')
        .update(JSON.stringify([name, script, sha256, tools]))
        .digest('hex')
    policy.tools.push(...tools.map((t) => id + '/' + t))
    return { id, name, command: script, enabled: false, args: [] }
  })
  if (new Set(servers.map((s) => s.name)).size !== servers.length)
    throw Error('Use distinct connector names.')
  policy.serviceAccess = servers.length > 0
  function transport(server: Server, cwd: string) {
    const entry = entries[servers.indexOf(server)]
    if (!entry) throw Error('Connector unavailable.')
    const { script, sha256 } = entry
    const info = statSync(script)
    if (
      !info.isFile() ||
      info.size > 16e6 ||
      createHash('sha256').update(readFileSync(script)).digest('hex') !== sha256
    )
      throw Error('Connector changed. Review the script and its permissions again.')
    return new StdioClientTransport({
      command: process.execPath,
      args: [script],
      cwd,
      stderr: 'ignore',
      env: {
        HOME: cwd,
        USERPROFILE: cwd,
        HOMEDRIVE: cwd.slice(0, 2),
        HOMEPATH: cwd.slice(2),
        LOCALAPPDATA: cwd,
        APPDATA: cwd,
        TMP: cwd,
        TEMP: cwd,
        PATH: join(process.env.SYSTEMROOT!, 'System32'),
      },
    })
  }
  const busy = new Set<string>()
  async function change(
    mcp: Connectors,
    input: unknown,
    approve: (title: string, detail: string, choices: string[]) => Promise<number>,
  ) {
    const { id, action } = z
      .object({ id: z.string(), action: z.enum(['retry', 'remove']) })
      .strict()
      .parse(input)
    const server = servers.find((s) => s.id === id)
    if (!server || busy.has(id)) throw Error('The connector is unavailable or busy.')
    busy.add(id)
    try {
      if (action === 'retry') {
        const entry = entries[servers.indexOf(server)]
        if (
          !(await approve(
            'Connect ' + server.name + '?',
            'This starts ' +
              entry.script +
              ' with Node.js under your Windows account until disconnected. It can access files and the network. Only these tools can be mapped to apps — ' +
              entry.tools.join(', ') +
              '. Each call needs separate approval.',
            ['Cancel', 'Connect this session'],
          ))
        )
          return
      }
      server.enabled = false
      delete server.error
      await mcp.closeOne(id)
      if (action === 'retry') await mcp.connect(server)
    } finally {
      busy.delete(id)
    }
  }
  return { servers, transport, change }
}
