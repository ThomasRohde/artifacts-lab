import { session, BrowserWindow } from 'electron'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { stop } from '../contracts/errors'
// The parsers have neither a preload nor access to the shell session. Dispose the
// renderer and its partition after each operation, including cancellation.
let active = 0
export async function processDocument(input: Record<string, any>, signal: AbortSignal) {
  if (active >= 3) stop('LIMIT', 'Three documents are already being processed.')
  const ses = session.fromPartition('reader-' + randomUUID(), { cache: false })
  const origin = 'lab-shell://reader/',
    files = new Set(['index.html', 'reader.js', 'pdf.mjs', 'pdf.worker.mjs'])
  ses.setPermissionRequestHandler((_, __, cb) => cb(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (e) => e.preventDefault())
  ses.webRequest.onBeforeRequest((d, cb) =>
    cb({ cancel: !d.url.startsWith(origin) && !d.url.startsWith('blob:lab-shell://reader/') }),
  )
  ses.protocol.handle('lab-shell', (req) => {
    const name = req.url.slice(origin.length)
    if (!files.has(name) || !req.url.startsWith(origin)) return new Response(null, { status: 404 })
    return new Response(
      name === 'index.html'
        ? '<meta charset="utf-8"><style>body{white-space:pre-wrap;overflow-wrap:anywhere;font:11pt/1.5 Segoe UI}</style><main></main><script src="/reader.js"></script>'
        : readFileSync(join(__dirname, 'reader', name)),
      {
        headers: {
          'Content-Type': name === 'index.html' ? 'text/html;charset=utf-8' : 'text/javascript',
          'Content-Security-Policy':
            "default-src 'none'; script-src 'self'; worker-src 'self' blob:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        },
      },
    )
  })
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      session: ses,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: false,
      devTools: false,
    },
  })
  active++
  const abort = () => {
    if (!win.isDestroyed()) win.destroy()
  }
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(25000)])
  timeout.addEventListener('abort', abort, { once: true })
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    await win.loadURL(origin + 'index.html')
    timeout.throwIfAborted()
    if (input.generate && input.format === 'pdf') {
      const content = String(
        input.text || input.table?.map((row: string[]) => row.join('    ')).join('\n') || '',
      )
      if (!content || content.length > 120000)
        stop('INVALID', 'Choose between 1 and 120,000 characters for this PDF.')
      await win.webContents.executeJavaScript(
        'document.querySelector("main").textContent=' + JSON.stringify(content) + ';void 0',
      )
      const bytes = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
      return {
        name: input.name.replace(/\.pdf$/i, '') + '.pdf',
        bytes: bytes.length,
        base64: bytes.toString('base64'),
      }
    }
    const output = await win.webContents.executeJavaScript(
      'window.processLocalDocument(' + JSON.stringify(input) + ')',
    )
    if (output.error) stop('INVALID', String(output.error).slice(0, 240))
    return output
  } catch (e) {
    timeout.throwIfAborted()
    throw e
  } finally {
    timeout.removeEventListener('abort', abort)
    active--
    abort()
    ses.protocol.unhandle('lab-shell')
  }
}
