import type { MigrationPlan } from '../shared/migration'
import { Worker } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { contracts } from '../contracts/catalog'
import { declared } from '../contracts/manifest'
import type { Source } from '../shared/project'

export type SemanticCheck = {
  javascript?: string
  warnings: string[]
  uses: string[]
  errors: string[]
  proposal?: MigrationPlan
}
let warmed: Worker | undefined,
  idle: NodeJS.Timeout | undefined,
  tail = Promise.resolve()
function checkOnce(
  source: Source,
  signal?: AbortSignal,
  migrate = false,
  emit = false,
): Promise<SemanticCheck> {
  signal?.throwIfAborted()
  clearTimeout(idle)
  if (!warmed) {
    // In production both inputs live inside the application archive. Never look them up in a guest folder.
    const dist = typeof __dirname === 'string' ? __dirname : resolve('dist')
    warmed = new Worker(readFileSync(join(dist, 'semantic.cjs'), 'utf8'), {
      eval: true,
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 384, stackSizeMb: 6 },
      workerData: {
        files: JSON.parse(readFileSync(join(dist, 'type-libs.json'), 'utf8')),
        contracts: contracts.map((c) => ({
          id: c.id,
          path: c.path,
          access: c.access,
          effect: c.effect,
          background: c.background,
          input: c.input,
          positional: c.positional,
        })),
      },
    })
  }
  const worker = warmed
  worker.ref()
  return new Promise((resolve, reject) => {
    const done = (err?: Error, value?: SemanticCheck) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      worker.off('error', fail)
      worker.off('exit', exit)
      worker.off('message', message)
      if (err) {
        warmed = undefined
        void worker.terminate()
        reject(err)
      } else {
        worker.unref()
        idle = setTimeout(() => {
          if (warmed === worker) {
            warmed = undefined
            void worker.terminate()
          }
        }, 20000)
        idle.unref()
        resolve(value!)
      }
    }
    const fail = () =>
      done(
        Error(
          'Type checking could not complete within the memory limit. Simplify the app or the types.',
        ),
      )
    const cancel = () => done(Error('Validation cancelled.'))
    const exit = () => done(Error('Type checker stopped unexpectedly.'))
    const message = (result: SemanticCheck) => done(undefined, result)
    const timer = setTimeout(
      () => done(Error('Type check timed out. Simplify complex types and try again.')),
      18000,
    )
    worker.once('error', fail)
    worker.once('exit', exit)
    worker.once('message', message)
    signal?.addEventListener('abort', cancel, { once: true })
    worker.postMessage({
      source,
      migrate,
      emit,
      allowed: contracts.filter((c) => declared(source.manifest, c)).map((d) => d.id),
    })
  })
}
export async function inspectSource(
  source: Source,
  signal?: AbortSignal,
  migrate = false,
  emit = false,
) {
  const result = tail.then(() => checkOnce(source, signal, migrate, emit))
  tail = result.then(
    () => {},
    () => {},
  )
  return result
}

export async function migrationPlan(source: Source): Promise<MigrationPlan> {
  if (source.manifest.sdkVersion === 2) throw Error('This source already uses SDK v2.')
  const result = await inspectSource(source, undefined, true)
  const plan = result.proposal
  if (!plan) throw Error(result.errors[0] || 'Unable to inspect this file. Use the source editor.')
  const next = await inspectSource(plan.source)
  plan.checks = next.errors
  return plan
}
