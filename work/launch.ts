import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { cleanEnv } from '../src/agents/process'

// Opening a public localhost address cannot prove which browser the user launched.
// A private, temporary HTML page transfers a single-use proof in a POST body.
// No key in the command line, URL, referrer, terminal or cross-port cookies.
export function browserLaunch() {
  const pending = new Map<string, { expires: number; remove: () => void }>()
  function open(origin: string) {
    if (process.platform !== 'win32' || !process.env.SystemRoot || pending.size >= 4) return false
    const proof = randomBytes(32).toString('base64url')
    const root = tmpdir()
    if (!/^[a-z]:\\/i.test(root)) return false
    const file = join(root, 'artifacts-lab-' + randomBytes(16).toString('hex') + '.html')
    const nonce = randomBytes(16).toString('base64')
    const page = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; script-src 'nonce-${nonce}'; form-action ${origin}/open">
<meta name="referrer" content="no-referrer"><title>Opening Artifacts Lab</title>
<form action="${origin}/open" method="post" autocomplete="off">
<input type="hidden" name="proof" value="${proof}"><button>Open Artifacts Lab</button></form>
<script nonce="${nonce}">document.forms[0].submit()</script></html>`
    try {
      writeFileSync(file, page, { mode: 0o600, flag: 'wx' })
    } catch {
      return false
    }
    const remove = () => {
      pending.delete(proof)
      clearTimeout(timer)
      try {
        unlinkSync(file)
      } catch {
        // Even if Windows is still reading the page, its proof has been revoked.
      }
    }
    const timer = setTimeout(remove, 60000).unref()
    pending.set(proof, { expires: Date.now() + 60000, remove })
    try {
      const child = spawn(join(process.env.SystemRoot, 'explorer.exe'), [file], {
        windowsHide: true,
        stdio: 'ignore',
        env: cleanEnv(),
      })
      child.once('error', () => {
        remove()
        console.error('Open the address above in your browser.')
      })
      child.unref()
      return true
    } catch {
      remove()
      return false
    }
  }
  return {
    open,
    consume(body: string) {
      const proof = /^proof=([\w-]{43})$/.exec(body)?.[1]
      const entry = proof && pending.get(proof)
      if (!entry) return false
      entry.remove()
      return entry.expires > Date.now()
    },
    clear() {
      for (const entry of pending.values()) entry.remove()
    },
  }
}
