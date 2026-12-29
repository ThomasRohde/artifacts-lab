import { createHash } from 'node:crypto'
import { basename, join } from 'node:path'
import { homedir } from 'node:os'
import { stop } from '../contracts/errors'
import {
  pcContracts,
  pcRuntimes,
  type PcOperation,
  type PcReview,
  type PcArgument,
} from '../contracts/pc'
import { safeJSON, validate } from '../contracts/schema'
import { serviceData, forReview } from '../agents/process'
import {
  resolveProgram,
  executableDigest,
  executePc,
  workingDirectory,
  wrapper,
  launchArgs,
} from './pc-process'
import type { Request, Adapter, Environment } from './adapter'
import type { Policy } from '../shared/profile'
export type PreparedPc = { review: PcReview; binding: string; operation: PcOperation }
export const isExecution = (id: string) => id === 'pc.execute' || id === 'pc.run'
// Save only a friendly summary of common scopes. The grant remains bound to
// the exact approved request, including paths, arguments and all helper files.
export function pcScope(review: PcReview) {
  const values = JSON.parse(review.parameters)
  const count = Object.keys(values).length
  const paths = values.paths || (values.path ? [values.path] : [])
  if (Array.isArray(paths) && paths.length) {
    if (paths.length > 1) return paths.length + ' exact locations'
    if (typeof paths[0] === 'string') {
      const path = paths[0].toLowerCase()
      if (path === homedir().toLowerCase()) return 'Home'
      if (/^[a-z]:\\$/.test(path)) return 'Drive ' + path[0].toUpperCase() + ':'
      for (const dir of [
        'Projects',
        'Desktop',
        'Documents',
        'Downloads',
        'Pictures',
        'Videos',
        'Music',
      ]) {
        if (path === join(homedir(), dir).toLowerCase()) return dir
      }
      return 'One selected location'
    }
  }
  return count ? count + (count === 1 ? ' fixed input' : ' fixed inputs') : 'No input parameters'
}
export function pcBlocked(policy: Policy, id: string, app?: string, hash?: string) {
  if (!id.startsWith('pc.') || policy.profile !== 'Work') return false
  const p = policy.pc
  return (
    !policy.managed ||
    !p?.enabled ||
    !!p.locations.length ||
    !['pc.execute', 'pc.runtimes'].includes(id) ||
    !p.applications.some((a) => (!app || a.app === app) && (!hash || a.hash === hash))
  )
}
function ensure(policy: Policy, r: Request, prepared: PreparedPc) {
  const { review: v, operation: op } = prepared,
    c = r.caller
  if (r.caller.hash !== v.hash || pcBlocked(policy, r.contract.id, c.appId, c.hash)) stop('POLICY')
  if (c.target === 'background' && (!op.background || v.elevated || op.access === 'remove'))
    stop('POLICY', 'Declare a permitted, non-elevated background operation.')
  if (c.chain?.length || c.target === 'check' || c.appId === 'inventory')
    stop('DENIED', 'PC Access is available only through the owning application.')
  if (
    c.externalPc &&
    (r.contract.id !== 'pc.execute' || op.access !== 'read' || v.elevated || c.target !== 'background')
  )
    stop('DENIED')
  if (policy.profile === 'Work') {
    const p = policy.pc!
    if (
      (v.elevated && !p.elevated) ||
      (c.target === 'background' && !p.background) ||
      !p.applications.some(
        (a) =>
          a.app === c.appId &&
          a.hash === c.hash &&
          a.operations.includes(op.id) &&
          a.runtimes.includes(op.runtime) &&
          a.executables.includes(v.digest),
      )
    )
      stop('POLICY', 'This build, operation or exact program is outside the managed Work configuration.')
  }
  c.externalPc?.check()
}
function parameter(ref: PcArgument, input: Record<string, unknown>) {
  if (typeof ref === 'string') return ref
  const value = Object.hasOwn(input, ref.parameter) ? input[ref.parameter] : undefined
  if (!['number', 'string', 'boolean'].includes(typeof value))
    stop('INVALID', 'Use a string, number or boolean for ' + ref.parameter + '.')
  return String(value)
}
function checkSecrets(value: unknown) {
  const encoded = serviceData(value)
  if (
    /(?:--?(?:password|passphrase|api[-_]?key|token|secret|authorization)|(?:password|client_secret|api[_-]?key)\s*=)\s*['"=: \t]+\S/i.test(
      encoded,
    )
  )
    stop('INVALID', 'Keep credentials out of native operations.')
  if (/[\u202A-\u202E\u2066-\u2069]/u.test(encoded))
    stop('INVALID', 'Remove invisible direction overrides from the request.')
}
async function prepare(r: Request, env: Environment): Promise<PreparedPc> {
  const i = r.input,
    c = r.caller
  const named = r.contract.id === 'pc.execute',
    params = i.parameters || {}
  const bundle = env.db.bundle(c.hash)
  if (bundle.source.manifest.sdkVersion !== 2) stop('VERSION')
  checkSecrets(i)
  const op: PcOperation | undefined = named
    ? bundle.source.manifest.pc?.operations.find((o) => o.id === i.operation)
    : {
        id: 'inline',
        purpose: i.purpose,
        access: i.access,
        runtime: i.runtime,
        executable: i.executable,
        args: i.args,
        file: i.script
          ? ({ node: 'main.cjs', python: 'main.py' } as Record<string, string>)[i.runtime] || 'main.ps1'
          : undefined,
        workingDirectory: i.workingDirectory,
        elevated: i.elevated,
        alwaysReview: i.alwaysReview,
      }
  if (!op) stop('DENIED', 'This operation is not part of the installed source.')
  if (!named) {
    if (
      op.runtime === 'executable'
        ? !op.executable || i.script
        : !i.script || op.executable || op.args?.length
    )
      stop('INVALID', 'Specify an executable with literal args, or a script with JSON parameters.')
    if (/[\x00-\x1f]/.test(op.purpose) || i.script?.includes('\x00')) stop('INVALID')
  }
  if (op.inputSchema) validate(op.inputSchema, params, 'parameters')
  const program = await resolveProgram(op.runtime, op.executable)
  const args = (op.args || []).map((a) => parameter(a, params))
  if (args.some((s) => /[\0\r\n]/.test(s)) || JSON.stringify(args).length > 31000)
    stop('INVALID', 'Use JSON parameters for multiline or long input.')
  const sources = named ? { ...bundle.source.native } : op.file ? { [op.file]: i.script as string } : {}
  if (op.runtime === 'powershell' || op.runtime === 'pwsh') sources['LabStart.ps1'] = wrapper(op.file!)
  checkSecrets([sources, op, program])
  const directory = op.workingDirectory
    ? await workingDirectory(parameter(op.workingDirectory, params))
    : ''
  const review: PcReview = {
    runtime: op.runtime,
    operation: op.id,
    hash: c.hash,
    program,
    digest: await executableDigest(program, c.signal),
    directory,
    args,
    command: [program, ...launchArgs({ runtime: op.runtime, args }, '<temporary app folder>', op.file)],
    sources,
    parameters: safeJSON(params, 300000),
    access: op.access,
    elevated: !!op.elevated,
    external: c.externalPc?.label,
    ...(c.externalPc
      ? { client: { registration: c.externalPc.registration, capability: c.externalPc.capability } }
      : {}),
    timeoutMs: Math.min(op.timeoutMs || 1800000, r.timeoutMs || 1800000),
  }
  // Bind all executable inputs, including the host bootstrap, user code and
  // helpers. A display title or self-reported access label confers no authority.
  const binding = createHash('sha256')
    .update(JSON.stringify([op, review, c.externalPc?.scope]))
    .digest('hex')
  const prepared = { binding, review, operation: op }
  ensure(env.db.policy, r, prepared)
  return prepared
}

export function pcAdapter(env: Environment): Adapter {
  let active = 0
  const byApp = new Map<string, number>()
  return {
    name: 'Windows PC',
    ids: pcContracts.map((d) => d.id),
    async prepare(r) {
      if (isExecution(r.contract.id)) {
        if (!env.hooks.pcHelper) stop('UNAVAILABLE', 'The Windows execution helper is not installed.')
        r.pc = await prepare(r, env)
      }
    },
    plan(r) {
      if (r.contract.id === 'pc.pickFolder') return { trustedPicker: true, once: true, noYolo: true }
      if (!r.pc) return {}
      ensure(env.db.policy, r, r.pc)
      const { operation: op, binding, review } = r.pc
      const once = !!(review.elevated || op.alwaysReview || op.access === 'remove')
      return {
        binding,
        pc: review,
        label:
          basename(review.program) + ' · ' + op.id + (review.external ? ' · ' + review.external : ''),
        resource: op.id,
        detail: forReview(op.purpose),
        write: true,
        confirm: true,
        once,
        noYolo: once || !!r.caller.externalPc,
      }
    },
    async execute(r) {
      const c = r.caller,
        id = c.appId
      if (r.contract.id === 'pc.pickFolder') {
        // The broker already requires a trusted gesture or a one-time approval.
        // The owner temporarily hides the guest while displaying that approval.
        if (c.target !== 'installed' && c.target !== 'preview') stop('DENIED')
        return env.hooks.native(c, 'pc.folder', [])
      }
      if (r.contract.id === 'pc.runtimes') {
        const results = await Promise.all(
          pcRuntimes.map(async (k) => {
            if (
              env.db.policy.profile === 'Work' &&
              !env.db.policy.pc?.applications.some(
                (a) => a.app === id && a.hash === c.hash && a.runtimes.includes(k),
              )
            )
              return
            if (k === 'executable') return k
            try {
              await resolveProgram(k)
              return k
            } catch {
              return
            }
          }),
        )
        return results.filter(Boolean)
      }
      if (!r.pc || !env.hooks.pcHelper) stop('UNAVAILABLE')
      const { operation, review } = r.pc
      ensure(env.db.policy, r, r.pc)
      if (active >= 4 || (byApp.get(id) || 0) >= 2)
        stop('LIMIT', 'Wait for the current Windows operations to finish.')
      active++
      byApp.set(id, (byApp.get(id) || 0) + 1)
      try {
        const answer = await executePc(
          env.hooks.pcHelper(),
          review,
          operation.file,
          c.signal,
          (frame) => {
            c.signal.throwIfAborted()
            c.externalPc?.check()
            c.delta(r.key, frame)
          },
        )
        ensure(env.db.policy, r, r.pc)
        r.pcExit = answer.exitCode
        return answer
      } finally {
        active--
        const n = (byApp.get(id) || 1) - 1
        if (n) byApp.set(id, n)
        else byApp.delete(id)
      }
    },
  }
}
