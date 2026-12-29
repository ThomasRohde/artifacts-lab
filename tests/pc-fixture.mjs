import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { platform } from './platform.ts'
import { archive, unpack, hashSource } from '../src/core/build.ts'
import { validateManifest } from '../src/core/manifest.ts'

export function nativeSource(folder) {
  const read = (p) => readFileSync(join(folder, p), 'utf8')
  return {
    manifest: JSON.parse(read('manifest.json')),
    tsx: read('app.tsx'),
    css: read('styles.css'),
    native: Object.fromEntries(readdirSync(join(folder, 'pc')).map((f) => [f, read(join('pc', f))])),
  }
}

export function desktopPc(profile = 'Personal', document) {
  const f = platform(profile, document, { pcHelper: () => resolve('dist', 'LabPc.exe') })
  const { db, broker } = f
  const install = (input, existing) => {
    const source = unpack(archive(input))
    validateManifest(source.manifest)
    const id = existing || db.add('Example', { provider: 'codex' }).id
    const hash = hashSource(source)
    db.publishDraft(id, { hash, source, js: '' }, 'Test fixture')
    db.release(id, hash)
    broker.reconcile(id)
    return id
  }
  async function review(request, choice = 'once') {
    let done = false
    request.then(
      () => {
        done = true
      },
      () => {
        done = true
      },
    )
    for (let i = 0; i < 800 && !broker.approvals().length && !done; i++) await delay(10)
    const a = broker.approvals()[0]
    if (!a) {
      if (done) await request
      throw Error('Missing Windows approval')
    }
    if (choice !== 'hold') broker.respond(a.id, choice)
    return a
  }
  const run = async (view, id, parameters = {}, choice = 'once', timeout = 120000) => {
    const p = view.request('pc.execute', { operation: id, parameters }, timeout)
    if (choice) await review(p, choice)
    const r = await p
    if (r.simulated || r.exitCode !== 0)
      throw Error('Windows ' + id + ' exited ' + r.exitCode + ': ' + r.stderr.slice(0, 1200))
    return r
  }
  return { ...f, install, review, run }
}
