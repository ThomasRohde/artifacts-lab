// Windows workers never run in a renderer. Code, arguments and credentials are
// deliberately absent from the controller's command line and activity records.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, writeFile, unlink, rmdir, realpath, lstat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, win32 } from 'node:path'
import { CapabilityError, stop, type Code } from '../contracts/errors'
import { safeJSON } from '../contracts/schema'
import type { PcReview, PcRuntime } from '../contracts/pc'
import { serviceData, forReview } from '../agents/process'

export const win = process.env.SystemRoot || 'C:\\Windows'
const programs = process.env.ProgramFiles || 'C:\\Program Files'
const system = join(win, 'System32')
function physical(path: string) {
  return (
    /^[a-z]:[\\/]/i.test(path) &&
    !path.slice(2).includes(':') &&
    !/[\0\r\n\u202a-\u202e\u2066-\u2069]/u.test(path)
  )
}
export async function workingDirectory(path: string) {
  if (!physical(path)) stop('INVALID', 'Choose an absolute local Windows working directory.')
  try {
    const cwd = await realpath(path)
    if (physical(cwd) && (await lstat(cwd)).isDirectory()) return cwd
  } catch {}
  stop('NOT_FOUND', 'Choose a working directory available to this Windows account.')
}
export async function resolveProgram(runtime: PcRuntime, exe?: string) {
  const name =
    runtime === 'executable'
      ? exe
      : { powershell: 'powershell.exe', pwsh: 'pwsh.exe', node: 'node.exe', python: 'python.exe' }[
          runtime
        ]
  if (!name || !/\.exe$/i.test(name) || (!physical(name) && !/^[-a-z0-9._+ ]+\.exe$/i.test(name)))
    stop('INVALID', 'Give the full Windows .exe path or executable name.')
  const roots = [
    system,
    join(system, 'WindowsPowerShell', 'v1.0'),
    join(programs, 'PowerShell', '7'),
    join(programs, 'nodejs'),
    ...(process.env.PATH || '')
      .split(';')
      .filter((p) => physical(p) && !/[\\/]WindowsApps(?:[\\/]|$)/i.test(p)),
  ]
  for (const path of physical(name) ? [name] : [...new Set(roots)].map((d) => join(d, name))) {
    if (
      runtime === 'powershell' &&
      path.toLowerCase() !== join(system, 'WindowsPowerShell', 'v1.0', name).toLowerCase()
    )
      continue
    try {
      const candidate = await realpath(path),
        st = await lstat(candidate)
      if (
        physical(candidate) &&
        /\.exe$/i.test(candidate) &&
        st.isFile() &&
        !st.isSymbolicLink() &&
        st.size > 0
      )
        return candidate
    } catch {}
  }
  stop('UNAVAILABLE', 'The selected Windows program is unavailable. Check the installation and policy.')
}
export async function executableDigest(path: string, signal: AbortSignal) {
  const hash = createHash('sha256')
  for await (const buf of createReadStream(path, { signal })) hash.update(buf)
  return hash.digest('hex')
}
export function wrapper(entry: string) {
  // entry is a validated literal basename, never a caller's path or parameter.
  return String.raw`$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
function Write-LabProgress([double]$Percent,[string]$Message,$Data=$null) {
  $line=ConvertTo-Json -InputObject @{ type='progress'; percent=$Percent; text=$Message; data=$Data } -Compress -Depth 20
  [Console]::Out.WriteLine('::lab::'+$line)
}
function Write-LabResult($Value) {
  $line=ConvertTo-Json -InputObject @{ type='result'; data=$Value } -Compress -Depth 24
  [Console]::Out.WriteLine('::lab::'+$line)
}
$LabInput = ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
& (Join-Path $PSScriptRoot '${entry}')
`
}

export function launchArgs(spec: Pick<PcReview, 'runtime' | 'args'>, root: string, entry?: string) {
  if (spec.runtime === 'executable') return spec.args
  const file = join(root, entry!)
  switch (spec.runtime) {
    case 'powershell':
    case 'pwsh':
      return ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', join(root, 'LabStart.ps1')]
    case 'node':
      return [file]
    case 'python':
      return ['-E', '-s', '-B', '-u', '-X', 'utf8', file]
  }
}
type Delta = (value: string) => void
const jsonLine = (s: string) => {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}
const limit = 16 * 1024 * 1024
// Bound retained text independently from the streamed budget. Keep complete
// result envelopes separate, so diagnostic truncation cannot change JSON.
function parseOutput(delta: Delta) {
  let total = 0,
    frames = 0,
    stdout = '',
    stderr = '',
    partial = '',
    truncated = false,
    code: number | undefined,
    data: unknown = null,
    result = false
  let pending = '',
    last = performance.now()
  function send(obj: unknown) {
    if (++frames > 24000)
      stop('LIMIT', 'This operation emitted too many messages. Batch progress updates.')
    delta(JSON.stringify(obj))
  }
  function flush() {
    if (pending) {
      send({ type: 'stdout', text: forReview(pending) })
      pending = ''
      last = performance.now()
    }
  }
  function plain(t: string) {
    if (!t) return
    if (stdout.length + t.length > 524288) truncated = true
    stdout = (stdout + t).slice(0, 524288)
    pending += t
    if (pending.length >= 8192 || performance.now() - last >= 60) flush()
  }
  function stdoutLine(t: string) {
    if (!t.startsWith('::lab::')) return plain(t)
    const f = jsonLine(t.slice(7))
    if (f?.type === 'progress') {
      flush()
      const item = {
        type: 'progress',
        ...(Number.isFinite(f.percent) ? { percent: Math.max(0, Math.min(100, f.percent)) } : {}),
        text: forReview(f.text || '').slice(0, 32768),
        data: f.data ?? null,
      }
      serviceData(item)
      safeJSON(item, 262144)
      send(item)
      return
    }
    if (f?.type === 'result' && Object.hasOwn(f, 'data') && !result) {
      safeJSON(f.data, 2800000)
      serviceData(f.data)
      result = true
      data = f.data
      return
    }
    stop('BAD_RESPONSE', 'Invalid or repeated ::lab:: message. Return exactly one result.')
  }
  return {
    accept(raw: string) {
      const x = jsonLine(raw)
      if (!x || code !== undefined) stop('BAD_RESPONSE', 'Windows returned an invalid response.')
      if (x.type === 'error') {
        const cases: Record<string, [Code, string]> = {
          CHANGED: ['CHANGED', 'The program or script changed. Review it again.'],
          JOB: ['POLICY', 'Windows could not supervise this process. No operation was started.'],
          HOST: ['POLICY', 'Start Lab normally, without administrator rights.'],
          UAC: ['DENIED', 'Windows did not authorize this request for the current account.'],
        }
        if (x.code === 1223) stop('CANCELLED', 'The administrator request was cancelled.')
        if (x.code === 740) stop('DENIED', 'Windows requires administrator approval for this program.')
        if (x.code === 5 || x.code === 1260)
          stop('POLICY', 'Windows denied this program. Check your organization’s policy.')
        const [kind, message] = cases[x.error] || [
          'FAILED',
          'Windows could not complete the operation.' +
            (Number.isInteger(x.code) ? ' System error ' + x.code + '.' : ''),
        ]
        stop(kind, message)
      }
      if (x.type === 'started') {
        send({ type: 'started', pid: x.pid })
        return
      }
      if (x.type === 'exit' && Number.isInteger(x.code)) {
        code = x.code
        return
      }
      if (typeof x.text !== 'string') stop('BAD_RESPONSE')
      if ((total += Buffer.byteLength(x.text)) > limit)
        stop('LIMIT', 'Output exceeded 16 MiB. Narrow the request or report summaries.')
      if (x.type === 'stderr') {
        const text = forReview(x.text)
        if (stderr.length + text.length > 524288) truncated = true
        stderr = (stderr + text).slice(0, 524288)
        send({ type: 'stderr', text })
        return
      }
      if (x.type !== 'stdout') stop('BAD_RESPONSE')
      const lines = x.text.split('\n')
      if (lines.length === 1) partial += lines[0]
      else {
        stdoutLine(partial + lines[0] + '\n')
        for (let n = 1; n < lines.length - 1; n++) stdoutLine(lines[n] + '\n')
        partial = lines[lines.length - 1]
      }
      if (partial.startsWith('::lab::')) {
        if (partial.length > 2900000) stop('LIMIT', 'The structured result is too large.')
      } else if (partial.length >= 8192) {
        plain(partial)
        partial = ''
      }
      flush()
    },
    finish() {
      if (code === undefined)
        stop(
          'INTERRUPTED',
          'The Windows worker closed early. Check application control and memory limits.',
        )
      if (partial) stdoutLine(partial)
      flush()
      if (!result && !truncated) data = jsonLine(stdout)
      if (data !== null) serviceData(data)
      return { exitCode: code, stdout: forReview(stdout), stderr, data, truncated, simulated: false }
    },
  }
}
async function runWorker(
  helper: string,
  request: string,
  ms: number,
  signal: AbortSignal,
  delta: Delta,
) {
  signal.throwIfAborted()
  const start = performance.now(),
    sink = parseOutput(delta)
  const env: NodeJS.ProcessEnv = {
    SystemRoot: win,
    windir: win,
    PATH: system,
    TEMP: tmpdir(),
    TMP: tmpdir(),
  }
  const preference = process.env.PSExecutionPolicyPreference
  if (preference && /^(?:Restricted|AllSigned|RemoteSigned)$/i.test(preference))
    env.PSExecutionPolicyPreference = preference
  const proc = spawn(helper, [], { cwd: dirname(helper), windowsHide: true, env, stdio: 'pipe' })
  let failure: unknown,
    stream = ''
  function cancel(reason: unknown) {
    if (failure) return
    failure = reason
    proc.stdin.destroy()
    if (proc.exitCode === null && !proc.killed) proc.kill()
  }
  const abort = () => cancel(signal.reason || new CapabilityError('CANCELLED'))
  const timeout = setTimeout(
    () =>
      cancel(
        new CapabilityError(
          'TIMEOUT',
          'The Windows operation reached its time limit. Check partial results.',
        ),
      ),
    ms,
  )
  signal.addEventListener('abort', abort, { once: true })
  try {
    const exit = await new Promise<number | null>((resolve) => {
      proc.on('error', () =>
        cancel(
          new CapabilityError(
            'UNAVAILABLE',
            'Windows could not start the broker. Check the installation.',
          ),
        ),
      )
      proc.on('close', (code) => resolve(code))
      proc.stdin.on('error', () => {})
      proc.stderr.resume()
      proc.stdout.setEncoding('utf8')
      proc.stdout.on('data', (s: string) => {
        if (failure) return
        try {
          const lines = (stream + s).split('\n')
          stream = lines.pop()!
          if (stream.length > 128 * 1024) stop('BAD_RESPONSE')
          for (const line of lines) sink.accept(line)
        } catch (e) {
          cancel(e)
        }
      })
      // Keep stdin open as the lifetime signal. EOF also works if Electron crashes.
      proc.stdin.write(request + '\n')
    })
    if (failure) throw failure
    signal.throwIfAborted()
    if (exit === 122) stop('TIMEOUT')
    return { ...sink.finish(), elapsedMs: Math.round(performance.now() - start) }
  } finally {
    signal.removeEventListener('abort', abort)
    clearTimeout(timeout)
    proc.stdin.destroy()
  }
}
export async function executePc(
  helper: string,
  spec: PcReview,
  entry: string | undefined,
  signal: AbortSignal,
  delta: Delta,
) {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'LabPc-'))
  const files: Record<string, string> = {}
  const identity = await lstat(dir, { bigint: true })
  try {
    for (const [name, text] of Object.entries(spec.sources)) {
      signal.throwIfAborted()
      if (win32.basename(name) !== name || !/^[a-z0-9][a-z0-9_.-]*$/i.test(name)) stop('INVALID')
      const file = join(dir, name),
        bytes = Buffer.from((/\.ps[md]?1$/i.test(name) ? '\ufeff' : '') + text, 'utf8')
      await writeFile(file, bytes, { flag: 'wx' })
      files[file] = createHash('sha256').update(bytes).digest('hex')
    }
    const args = launchArgs(spec, dir, entry)
    if (JSON.stringify(args).length > 31000) stop('LIMIT', 'Pass large inputs as JSON parameters.')
    return await runWorker(
      helper,
      JSON.stringify({
        program: spec.program,
        digest: spec.digest,
        args,
        directory: spec.directory || dir,
        files,
        input: spec.parameters,
        elevated: spec.elevated,
        timeout: spec.timeoutMs,
      }),
      spec.timeoutMs,
      signal,
      delta,
    )
  } finally {
    // Never recursively delete the contents of a directory touched by native code.
    try {
      const after = await lstat(dir, { bigint: true })
      if (
        !after.isSymbolicLink() &&
        after.isDirectory() &&
        after.ino === identity.ino &&
        after.dev === identity.dev &&
        (await realpath(dir)) === dir
      ) {
        for (const f of Object.keys(files)) await unlink(f).catch(() => {})
        await rmdir(dir)
      }
    } catch {
      /* An application may have retained a non-temporary output. */
    }
  }
}
