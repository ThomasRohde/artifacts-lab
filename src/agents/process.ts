import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { homedir } from 'node:os'
import type { Provider } from '../shared/agent'

import { createHash } from 'node:crypto'
export function accountId(name: string, account?: string) {
  return account
    ? name + ' · ' + createHash('sha256').update(account.toLowerCase()).digest('hex').slice(0, 8)
    : name + ' · identity unknown'
}
export function executable(id: Provider, accept?: (path: string) => boolean) {
  const env = process.env,
    home = homedir(),
    bin = env.APPDATA || join(home, 'AppData', 'Roaming')
  const native = join(
    bin,
    'npm',
    'node_modules',
    '@openai',
    'codex',
    'node_modules',
    '@openai',
    'codex-win32-x64',
    'vendor',
    'x86_64-pc-windows-msvc',
  )
  const list = [
    join(home, '.local', 'bin', id + '.exe'),
    join(env.LOCALAPPDATA || join(home, 'AppData', 'Local'), id, 'bin', id + '.exe'),
  ]
  if (id === 'copilot')
    list.push(
      join(bin, 'npm/node_modules/@github/copilot/node_modules/@github/copilot-win32-x64/copilot.exe'),
    )
  if (id === 'codex') list.push(join(native, 'bin', 'codex.exe'), join(native, 'codex', 'codex.exe'))
  for (const folder of (env.PATH || '').split(';')) {
    if (!isAbsolute(folder) || folder.startsWith('\\\\')) continue
    list.push(join(folder, id + '.exe'))
    // A global npm install can use a custom prefix. Resolve the actual CLI
    // alongside its command shim without executing a .cmd or .ps1 script.
    if (id === 'copilot' && accept && accept(folder) && existsSync(join(folder, 'copilot.cmd'))) {
      const module = join(folder, 'node_modules', '@github')
      const binary = 'copilot-win32-' + process.arch
      list.push(
        join(module, 'copilot', 'node_modules', '@github', binary, 'copilot.exe'),
        join(module, binary, 'copilot.exe'),
      )
    }
  }
  const found = list.find((p) => (!accept || accept(p)) && existsSync(p))
  if (!found) throw Error('Local executable not found. Install the official CLI and refresh.')
  return found
}
// Never forward host API keys, Electron switches, provider overrides or debug ports.
export function cleanEnv() {
  const env: Record<string, string> = {}
  const allow =
    'APPDATA LOCALAPPDATA PROGRAMDATA USERPROFILE HOME PATH PATHEXT SYSTEMROOT WINDIR HOMEDRIVE HOMEPATH USERNAME SYSTEMDRIVE TEMP TMP COMSPEC PROGRAMFILES PROGRAMFILES(X86) PROGRAMW6432 COMPUTERNAME USERDOMAIN NUMBER_OF_PROCESSORS PROCESSOR_ARCHITECTURE OS LANG'.split(
      ' ',
    )
  for (const k of allow) if (process.env[k]) env[k] = process.env[k]!
  return {
    ...env,
    NO_COLOR: '1',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  }
}
// Recognizable provider secrets and credential-bearing URLs are never accepted as content.
const credentials =
  /\b(?:sk-[a-zA-Z0-9_-]{16,}|github_pat_[\w-]{25,}|gh[pousr]_[\w-]{24,}|AIza[\w-]{25,}|ya29\.[\w.-]{16,}|xox[baprs]-[\w-]{12,}|AKIA[A-Z0-9]{16})/
const privateMaterial =
  /-----BEGIN [\w ]*PRIVATE KEY-----|\bbearer\s+[a-z0-9._~+\/-]{8,}|eyJ[\w-]{6,}\.[\w-]{4,}\.[\w-]{8,}|[?&](?:access_token|refresh_token|client_secret|x-amz-signature|x-goog-signature|sig)=[^&#\s"']{8,}/i
export function rejectCredential(text: string) {
  if (credentials.test(text) || privateMaterial.test(text))
    throw Error('Possible API credential. Remove it and use Connections for supported keys.')
}
// An approval is transient. Show the actual destination and full inputs,
// including the end of long requests. Only diagnostics need truncation and
// account masking. Neither the approval text nor tool inputs go into grants.
export function forReview(value: unknown) {
  return String(value instanceof Error ? value.message : value)
    .replace(/-----BEGIN [\w ]*PRIVATE KEY-----[\s\S]*$/i, '[private key withheld]')
    .replace(
      /([?&](?:access_token|refresh_token|client_secret|x-amz-signature|x-goog-signature|sig)=)[^&#\s"']+/gi,
      '$1[redacted]',
    )
    .replace(/\bbearer\s+[a-z0-9._~+\/=-]+/gi, 'Bearer [redacted]')
    .replace(/eyJ[\w-]{6,}\.[\w-]{4,}\.[\w-]{8,}/g, '[redacted]')
    .replace(
      /\b(?:ya29\.[\w.-]{12,}|xox[baprs]-[\w-]{10,}|AKIA[A-Z0-9]{16}|github_pat_[\w-]{15,}|sk-[\w-]{8,}|AIza[\w-]{20,}|gh[pousr]_[\w-]{12,}|eyJ[\w.-]{25,})/gi,
      '[redacted]',
    )
    .replace(
      /((?:bearer|authorization|(?:access|refresh)[_-]?token|password|api[_-]?key|client[_-]?secret)["'\s:=]+)[^\s,;"']+/gi,
      '$1[redacted]',
    )
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
}
export function serviceData(value: unknown) {
  const text = JSON.stringify(value ?? null)
  rejectCredential(text)
  if (
    /"(?:(?:api[-_]?key|password|authorization|access[-_]?token|refresh[-_]?token|client[-_]?secret|private[-_]?key))"\s*:|\bbearer\s+[a-z0-9._-]{8,}|(?<![a-z0-9+/_-])eyJ[\w.-]{25,}|eyJ[\w-]{6,}\.[\w-]{4,}\.[\w-]{8,}|-----BEGIN [\w ]*PRIVATE KEY-----/i.test(
      text,
    )
  )
    throw Error(
      'This service returned or requested a credential. Use a connection that keeps sign-in private.',
    )
  return text
}
export function redact(value: unknown) {
  return forReview(String(value instanceof Error ? value.message : value).slice(0, 8192))
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[account]')
    .replaceAll(homedir(), '%USERPROFILE%')
    .slice(0, 3200)
}
export function brief(
  id: Provider,
  args: string[],
  cwd: string,
  timeout = 20000,
  env: Record<string, string> = cleanEnv(),
  approvedPath?: string,
) {
  return new Promise<string>((resolve, reject) => {
    execFile(
      approvedPath || executable(id),
      args,
      { cwd, env, windowsHide: true, timeout, maxBuffer: 2e6, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) reject(Error(redact(stderr || stdout || error)))
        else resolve(stdout.trim())
      },
    )
  })
}
export class Pipe {
  child: ChildProcessWithoutNullStreams
  ended = false
  err = ''
  seq = 0
  seqMap = new Map<number, { resolve: (v: any) => void; reject: (reason: Error) => void }>()
  onEvent: (m: any) => void = () => {}
  onFail: (err: Error) => void = () => {}
  stopRequest: () => void = () => {}
  abortTimer?: NodeJS.Timeout
  timeout: NodeJS.Timeout
  onAbort = () => {
    if (this.ended) return
    try {
      this.stopRequest()
    } catch {}
    this.abortTimer = setTimeout(() => this.close(Error('Cancelled')), 1100)
  }
  constructor(
    id: Provider,
    args: string[],
    cwd: string,
    private signal: AbortSignal,
    private rpc = false,
    ms = 600000,
    approved?: { path: string; env: Record<string, string> },
  ) {
    signal.throwIfAborted()
    this.child = spawn(approved?.path || executable(id), args, {
      cwd,
      windowsHide: true,
      env: approved?.env || cleanEnv(),
      stdio: 'pipe',
    })
    this.timeout = setTimeout(
      () => this.close(Error('Provider timeout. No further work was submitted.')),
      ms,
    )
    const { child } = this
    let buf = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (s: string) => {
      if (this.ended) return
      buf += s
      if (buf.length > 10e6) {
        this.close(Error('Provider output too large'))
        return
      }
      const lines = buf.split('\n')
      buf = lines.pop() || ''
      for (const line of lines) {
        if (this.ended) return
        if (!line.startsWith('{')) continue
        try {
          const obj = JSON.parse(line)
          const pair = !obj.method && this.seqMap.get(obj.id)
          if (pair) {
            this.seqMap.delete(obj.id)
            if (obj.error) pair.reject(Error(redact(obj.error.message)))
            else pair.resolve(obj.result)
          } else this.onEvent(obj)
        } catch (error) {
          this.close(Error(redact(error)))
        }
      }
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (s: string) => {
      this.err = (this.err + s).slice(-1800)
    })
    child.stdin.on('error', () => {})
    child.on('error', (e) => this.close(e))
    child.on('close', (code) =>
      this.close(Error(redact(this.err.trim() || 'Provider exited (' + code + ')'))),
    )
    signal.addEventListener('abort', this.onAbort, { once: true })
  }
  send(obj: object) {
    if (!this.ended)
      this.child.stdin.write(JSON.stringify(this.rpc ? { jsonrpc: '2.0', ...obj } : obj) + '\n')
  }
  request(method: string, params: unknown): Promise<any> {
    if (this.ended) return Promise.reject(Error('Provider closed'))
    return new Promise((resolve, reject) => {
      const id = ++this.seq
      this.seqMap.set(id, { resolve, reject })
      this.send({ id, method, params })
    })
  }
  close(error?: Error) {
    if (this.ended) return
    this.ended = true
    clearTimeout(this.timeout)
    clearTimeout(this.abortTimer)
    this.signal.removeEventListener('abort', this.onAbort)
    const reason = this.signal.aborted ? Error('Cancelled') : error || Error('Session ended')
    for (const p of this.seqMap.values()) p.reject(reason)
    this.seqMap.clear()
    this.child.stdin.end()
    if (this.child.exitCode === null) {
      const c = this.child
      setTimeout(() => {
        if (c.exitCode === null) c.kill()
      }, 750).unref()
    }
    if (error) this.onFail(reason)
  }
}
export function validateResult(text: string, signal: AbortSignal) {
  if (signal.aborted) throw Error('Cancelled')
  if (!text.trim()) throw Error('The agent returned no visible response.')
  return text
}
