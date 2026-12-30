import { type Socket } from 'node:net'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  mkdirSync,
  lstatSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from 'node:fs'
import { z } from 'zod'
import { Router, command, type Registration } from './router'
import { fail, failure } from './store'

export type Cipher = { seal: (s: string) => Promise<string>; open: (s: string) => Promise<string> }
export const uid = () => randomBytes(16).toString('hex')
export const hex = z.string().regex(/^[0-9a-f]{32}$/)
export const mac = (secret: Buffer, text: string) =>
  createHmac('sha256', secret).update(text).digest('base64')
export function same(a: string, b: string) {
  const buf = Buffer.from(a),
    expected = Buffer.from(b)
  return buf.length === expected.length && timingSafeEqual(buf, expected)
}
export function regular(path: string) {
  const f = lstatSync(path, { throwIfNoEntry: false })
  if (f && (!f.isFile() || f.nlink !== 1 || f.isSymbolicLink()))
    fail('DENIED', 'Use regular Gateway files.')
}
export function localFolder(path: string) {
  mkdirSync(path, { recursive: true })
  const info = lstatSync(path)
  if (!info.isDirectory() || info.isSymbolicLink()) fail('DENIED', 'Choose a folder without redirects.')
}
export function replace(path: string, data: string | Buffer) {
  regular(path)
  const temp = path + '.' + uid()
  writeFileSync(temp, data, { flag: 'wx' })
  try {
    renameSync(temp, path)
  } catch (e) {
    unlinkSync(temp)
    throw e
  }
}
export class PipeSessions {
  constructor(readonly router: Router) {}
  readonly keys = new Map<string, Buffer>()
  protected sockets = new Map<Socket, string>()
  public mcp?: (r: Registration, s: Socket, send: (value: unknown) => void) => (value: unknown) => void
  connected(id: string) {
    return [...this.sockets.values()].filter((i) => i === id).length
  }
  protected accept(socket: Socket) {
    this.sockets.set(socket, '')
    socket.setTimeout(3000, () => socket.destroy())
    const ctrl = new AbortController()
    let buffered = '',
      auth = '',
      r: Registration | undefined,
      busy = false
    let receive: ((msg: unknown) => void) | undefined
    let unsubscribe: (() => void) | undefined
    const send = (value: unknown) => {
      if (socket.destroyed) return
      if (socket.writableLength > 1048576) {
        socket.destroy()
        return
      }
      socket.write(JSON.stringify(value) + '\n')
    }
    const dispatch = async (client: Registration, msg: unknown) => {
      if (busy) {
        socket.destroy()
        return
      }
      busy = true
      const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(60000)])
      try {
        const reply = await this.router.call(client, msg, signal)
        if (signal.aborted || socket.destroyed) return
        this.router.current(client)
        send({ value: reply })
        const parsed = command.parse(msg)
        if (parsed.op === 'subscribe') {
          unsubscribe?.()
          socket.setTimeout(0)
          let cursor = (reply as { cursor: number }).cursor
          const service = this.router.resolve(client, parsed.app)
          let timer: ReturnType<typeof setTimeout> | undefined
          const deliver = (id: string) => {
            if (id !== service.id || timer) return
            timer = setTimeout(async () => {
              timer = undefined
              try {
                const page = (await this.router.call(client, { ...parsed, cursor }, ctrl.signal)) as {
                  items: unknown[]
                  cursor: number
                }
                if (!page.items.length) return
                cursor = page.cursor
                send({ value: page })
                deliver(id)
              } catch (e) {
                send({ error: failure(e) })
                socket.end()
              }
            }, 100)
          }
          const untrack = this.router.follow(client.id, service.id, parsed.name!)
          unsubscribe = () => {
            untrack()
            if (timer) clearTimeout(timer)
            this.router.listeners.delete(deliver)
          }
          this.router.listeners.add(deliver)
          deliver(service.id)
        }
      } catch (e) {
        send({ error: failure(e) })
      } finally {
        busy = false
      }
    }
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => {
      try {
        buffered += chunk
        if (buffered.length > (receive ? 1048576 : 4096)) throw Error()
        let i
        while ((i = buffered.indexOf('\n')) >= 0) {
          const line = buffered.slice(0, i)
          buffered = buffered.slice(i + 1)
          if (!r) {
            const intro = z
              .object({ client: hex, nonce: hex, profile: z.literal(this.router.policy.profile) })
              .strict()
              .parse(JSON.parse(line))
            r = this.router.clients.get(intro.client)
            const secret = this.keys.get(intro.client)
            if (!r || !secret || !['repository', 'cli', 'mcp'].includes(r.type)) throw Error()
            this.router.current(r)
            if (this.connected(r.id) >= (r.type === 'repository' ? 20 : 8)) throw Error()
            this.sockets.set(socket, r.id)
            const challenge = uid(),
              basis = [intro.profile, intro.client, intro.nonce, challenge].join('|')
            send({ challenge, proof: mac(secret, 'server|' + basis) })
            auth = mac(secret, 'client|' + basis)
          } else if (!receive) {
            if (!auth || !same(auth, line)) throw Error()
            this.router.current(r)
            auth = ''
            r.last = Date.now()
            const client = r
            if (r.type === 'mcp') {
              if (!this.mcp) throw Error()
              socket.setTimeout(0)
              receive = this.mcp(r, socket, send)
            } else {
              socket.setTimeout(65000)
              receive = (msg) => void dispatch(client, msg)
            }
          } else {
            this.router.current(r)
            receive(JSON.parse(line))
          }
        }
      } catch {
        socket.destroy()
      }
    })
    socket.on('error', () => socket.destroy())
    socket.once('close', () => {
      ctrl.abort()
      this.sockets.delete(socket)
      unsubscribe?.()
    })
  }
}
