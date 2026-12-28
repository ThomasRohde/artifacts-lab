import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { cleanEnv } from '../agents/process'
import { CapabilityError, stop } from '../contracts/errors'

export type Endpoint = { id: string; battery: number | null }
export type Volume = {
  root: string
  label: string
  format: string
  serial: number
  total: number
  available: number
  cluster: number
  writable: boolean
}
export interface Link {
  send(packet: Buffer): void
  receive(count: number, deadline: number): Promise<Buffer>
  close(): void
}
export interface Radio {
  paired(model: string, signal: AbortSignal): Promise<Endpoint[]>
  open(model: string, endpoint: string, service: string, signal: AbortSignal): Promise<Link>
}

// Hidden, short-lived helper. Only host drivers can supply an endpoint or write bytes.
export class WindowsDevices implements Radio {
  constructor(private readonly binary: string | (() => string)) {}
  private get exe() {
    return typeof this.binary === 'string' ? this.binary : this.binary()
  }
  private enumerate<T>(args: string[], signal: AbortSignal) {
    signal.throwIfAborted()
    return new Promise<T[]>((resolve, reject) => {
      execFile(
        this.exe,
        args,
        {
          cwd: dirname(this.exe),
          env: cleanEnv(),
          windowsHide: true,
          signal,
          timeout: 5000,
          maxBuffer: 128000,
          encoding: 'utf8',
        },
        (err, stdout) => {
          if (!err) {
            try {
              const rows = JSON.parse(stdout)
              if (Array.isArray(rows) && rows.length <= 256) return resolve(rows)
            } catch {
              /* No device details in diagnostics. */
            }
          }
          reject(
            new CapabilityError(
              'UNAVAILABLE',
              'Windows could not read the devices. Try connecting again.',
            ),
          )
        },
      )
    })
  }
  async paired(model: string, signal: AbortSignal) {
    return (await this.enumerate<Endpoint>(['paired', model], signal)).filter(
      (row) =>
        /^[0-9A-F]{12}$/.test(row.id) &&
        (row.battery === null ||
          (Number.isInteger(row.battery) && row.battery >= 0 && row.battery <= 100)),
    )
  }
  async volumes(signal: AbortSignal) {
    return (await this.enumerate<Volume>(['volumes'], signal)).filter(
      (v) =>
        /^[A-Z]:\\$/.test(v.root) &&
        typeof v.label === 'string' &&
        v.label.length <= 128 &&
        !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(v.label) &&
        /^[a-z0-9_-]{1,32}$/i.test(v.format) &&
        Number.isSafeInteger(v.serial) &&
        Number.isSafeInteger(v.total) &&
        v.total > 0 &&
        Number.isSafeInteger(v.available) &&
        v.available >= 0 &&
        v.available <= v.total &&
        Number.isInteger(v.cluster) &&
        v.cluster >= 512 &&
        v.cluster <= 33554432,
    )
  }
  async open(model: string, endpoint: string, service: string, signal: AbortSignal) {
    signal.throwIfAborted()
    if (!/^[0-9A-F]{12}$/.test(endpoint)) stop('CHANGED')
    const child = spawn(this.exe, ['open', model, service], {
      env: cleanEnv(),
      cwd: dirname(this.exe),
      windowsHide: true,
      stdio: 'pipe',
    })
    const link = new WindowsLink(child)
    return link.start(endpoint, signal)
  }
}

class WindowsLink implements Link {
  private bytes: Buffer = Buffer.alloc(0)
  private closed = false
  private ready = false
  private wake?: () => void
  constructor(private readonly child: ChildProcessWithoutNullStreams) {
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
    const end = () => this.close()
    child.once('error', end)
    child.once('close', end)
    child.stdin.on('error', end)
    child.stdout.on('error', end)
    child.stderr.resume()
    lines.on('line', (line) => {
      if (this.closed) return
      if (!this.ready && line === 'ready') this.ready = true
      else if (
        this.ready &&
        line.length <= 11000 &&
        this.bytes.length < 262144 &&
        /^[A-Za-z0-9+/]+=*$/.test(line)
      )
        this.bytes = Buffer.concat([this.bytes, Buffer.from(line, 'base64')])
      else return this.close()
      this.wake?.()
    })
  }
  async start(endpoint: string, signal: AbortSignal) {
    const cancel = () => this.close()
    signal.addEventListener('abort', cancel, { once: true })
    this.child.stdin.write(endpoint + '\n')
    try {
      await this.until(() => this.ready, Date.now() + 11000)
      signal.throwIfAborted()
      return this
    } catch (e) {
      this.close()
      throw e
    } finally {
      signal.removeEventListener('abort', cancel)
    }
  }
  close() {
    if (this.closed) return
    this.closed = true
    this.child.stdin.end()
    this.child.kill()
    this.wake?.()
  }
  send(packet: Buffer) {
    if (this.closed || !this.ready) stop('OFFLINE', 'Reconnect the device and try again.')
    this.child.stdin.write(packet.toString('base64') + '\n')
  }
  private async until(done: () => boolean, deadline: number) {
    while (!this.closed && !done()) {
      if (Date.now() >= deadline) stop('TIMEOUT', 'No response. Check the connection and try again.')
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer)
          this.wake = undefined
          resolve()
        }
        const timer = setTimeout(finish, deadline - Date.now())
        this.wake = finish
      })
    }
    if (this.closed) stop('OFFLINE', 'The device disconnected. Close other controllers and reconnect.')
  }
  async receive(count: number, deadline: number) {
    await this.until(() => this.bytes.length >= count, deadline)
    const result = this.bytes.subarray(0, count)
    this.bytes = this.bytes.subarray(count)
    return result
  }
}
