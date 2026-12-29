import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import { GatewayError, fail, type Service } from './store'
import type { Capability } from '../contracts/surface'

export type ReadJob = {
  service: Service
  contract: Capability
  input: Record<string, unknown>
  scope?: string
}
type Task = {
  job: ReadJob
  finish: (value?: unknown, error?: Error) => void
  cutoff: number
  signal?: AbortSignal
}
export class Reads {
  private thread?: Worker
  private timer?: ReturnType<typeof setTimeout>
  private pending: Task[] = []
  private active?: Task
  private closed = false
  constructor(
    private storage: string,
    private path = join(__dirname, 'gateway-reader.cjs'),
  ) {}
  private disconnect() {
    const w = this.thread
    this.thread = undefined
    if (w) void w.terminate()
  }
  close() {
    this.closed = true
    clearTimeout(this.timer)
    this.disconnect()
    const e = new GatewayError('UNAVAILABLE', 'The profile is closing.')
    this.active?.finish(undefined, e)
    this.active = undefined
    this.pending.splice(0).forEach((task) => task.finish(undefined, e))
  }
  run(job: ReadJob, signal?: AbortSignal) {
    if (this.closed) fail('UNAVAILABLE', 'The profile is closing.')
    signal?.throwIfAborted()
    if (
      this.pending.length >= 48 ||
      this.pending.filter((t) => t.job.service.id === job.service.id).length >= 19
    )
      fail('BUSY', 'Wait for the previous report to finish.')
    return new Promise<unknown>((resolve, reject) => {
      const abort = () => {
        this.pending = this.pending.filter((v) => v !== task)
        reject(new GatewayError('CANCELLED', 'Reading stopped.'))
      }
      const task: Task = {
        job,
        signal,
        cutoff: Date.now() + 14000,
        finish(value, error) {
          signal?.removeEventListener('abort', abort)
          if (error) reject(error)
          else resolve(value)
        },
      }
      signal?.addEventListener('abort', abort, { once: true })
      this.pending.push(task)
      this.next()
    })
  }
  private finish(value?: unknown, error?: Error) {
    clearTimeout(this.timer)
    const previous = this.active
    this.active = undefined
    previous?.finish(value, error)
    this.next()
  }
  private next() {
    if (this.closed || this.active) return
    clearTimeout(this.timer)
    const task = this.pending.shift()
    if (!task) {
      this.timer = setTimeout(() => this.disconnect(), 45000)
      this.timer.unref()
      return
    }
    this.active = task
    if (task.cutoff < Date.now() || task.signal?.aborted)
      return this.finish(undefined, new GatewayError('TIMEOUT', 'Try a shorter range.'))
    const failed = () => {
      this.disconnect()
      this.finish(
        undefined,
        new GatewayError('UNAVAILABLE', 'Could not read the local history. Retry with a smaller range.'),
      )
    }
    try {
      if (!this.thread) {
        const w = (this.thread = new Worker(this.path, {
          workerData: join(this.storage, 'library.sqlite'),
          env: {},
          execArgv: [],
          resourceLimits: { maxOldGenerationSizeMb: 128 },
        }))
        w.once('error', () => {
          if (this.thread === w) failed()
        })
        w.once('exit', () => {
          if (this.thread === w) failed()
        })
        w.on('message', ({ value, error }) => {
          if (this.thread === w)
            this.finish(value, error ? new GatewayError(error.code, error.message) : undefined)
        })
      }
      this.timer = setTimeout(failed, Math.min(8000, task.cutoff - Date.now()))
      this.thread.postMessage(task.job)
    } catch {
      failed()
    }
  }
}
