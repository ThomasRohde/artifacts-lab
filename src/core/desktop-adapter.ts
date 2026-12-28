import { basename, extname } from 'node:path'
import { arch, release } from 'node:os'
import type { Adapter, Environment, Request } from './adapter'
import { desktopContracts } from '../contracts/desktop'
import { stop } from '../contracts/errors'
import { publicEndpoint } from './public-data'
import { FileHandles } from './handles'
import { serviceData } from '../agents/process'
const sample = 'The design workshop is on Thursday. Bring an annotated document.'
const docExt = /\.(txt|md|json|csv|pdf|docx|xlsx)$/i
export function desktopAdapter({ hooks }: Environment, files: FileHandles): Adapter {
  const clipboard = new WeakMap<AbortSignal, { text?: string; image?: string | null }>()
  function pathFor(r: Request) {
    const c = r.caller
    return files.get(
      c.appId,
      r.input.folder || r.input.handle,
      r.input.folder ? true : r.contract.id === 'shell.item.open' ? undefined : false,
    )
  }
  return {
    name: 'Windows',
    ids: desktopContracts.map((c) => c.id),
    plan: (r) => {
      const { contract: d, input: i, caller: c } = r
      if (d.id === 'shell.url.open') {
        const url = publicEndpoint(i.url)
        return {
          resource: url.href,
          label: url.hostname,
          detail: 'Open this address in your default browser. It may be signed in.\n' + url.href,
        }
      }
      if (d.id === 'shell.app.open') return { resource: i.app, label: i.app }
      if (d.id === 'window.set')
        return {
          resource: Object.keys(i).sort().join(','),
          // Enabling these modes needs a different grant from restoring an ordinary window.
          binding: JSON.stringify([!!i.alwaysOnTop, !!i.fullscreen]),
          confirm: !!(i.alwaysOnTop || i.fullscreen),
          detail: 'Change this app window\n' + JSON.stringify(i, null, 2),
        }
      if (d.id === 'files.save' || d.access === 'choose')
        return { trustedPicker: true, once: true, noYolo: true, detail: d.description }
      if (d.id === 'documents.extract' && i.folder) {
        if (!i.handle) stop('INVALID', 'Select a document in this folder.')
        if (c.target === 'preview') stop('DENIED')
        const item = files.get(c.appId, i.handle, false)
        if (item.parent !== i.folder) stop('DENIED', 'The selected document is outside this folder.')
        const folder = files.get(c.appId, i.folder, true)
        return {
          binding: folder.identity,
          resource: folder.id,
          label: basename(folder.path) + ' · Entire folder',
          noYolo: true,
          detail:
            'Read all supported documents directly in this folder, including new ones. No subfolders. Choose Allow once for ' +
            basename(item.path) +
            ' only.\n' +
            folder.path,
        }
      }
      if (d.id === 'documents.extract' && !i.handle)
        return {
          resource: 'memory',
          trustedPicker: true,
          detail: 'Read data supplied by this app on this PC.',
        }
      if ((i.handle || i.folder) && d.access !== 'private') {
        if (c.target === 'preview')
          stop('DENIED', 'Pickers in preview cannot reuse installed file handles.')
        const row = pathFor(r)
        return {
          binding: row.identity,
          resource: row.id,
          label: basename(row.path),
          detail: d.description + '\n' + row.path,
        }
      }
      return { detail: d.id === 'clipboard.writeText' ? d.description + '\n' + i.text : d.description }
    },
    simulate: (r) => {
      const s = r.caller.session || r.caller.signal
      const state = clipboard.get(s) || {}
      clipboard.set(s, state)
      switch (r.contract.id) {
        case 'clipboard.readText':
          return state.text ?? ''
        case 'clipboard.readImage':
          return state.image ?? null
        case 'clipboard.writeText':
          state.text = r.input.text
          state.image = null
          return null
        case 'clipboard.writeImage':
          state.image = r.input.image
          state.text = ''
          return null
        case 'documents.extract':
          if (!r.input.handle) return hooks.native(r.caller, 'document', [r.input])
          return { name: 'Workshop notes.md', format: 'md', text: sample }
        case 'files.read':
          return r.input.encoding === 'base64' ? Buffer.from(sample).toString('base64') : sample
        default:
          return r.contract.fixture ?? null
      }
    },
    async execute(r) {
      const { contract: d, input: i, caller: c } = r,
        app = c.appId
      switch (d.id) {
        case 'system.info':
          return {
            locale: Intl.DateTimeFormat().resolvedOptions().locale,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            platform: 'Windows',
            release: release(),
            architecture: arch(),
          }
        case 'files.pick':
        case 'files.folder.pick': {
          const folder = d.id === 'files.folder.pick'
          const path = await hooks.native(c, 'pick', [folder])
          c.signal.throwIfAborted()
          if (c.target !== 'installed') stop('DENIED', 'Choose a document in the installed app.')
          if (path == null) return null
          if (typeof path !== 'string') stop('INVALID')
          return files.remember(app, path, folder)
        }
        case 'files.list':
          return files.list(app, i.folder, i.offset, i.limit)
        case 'files.release':
          if (c.target === 'installed') files.release(app, i.handle)
          return null
        case 'files.read': {
          const { name, bytes } = files.read(app, i.handle, i.encoding === 'base64' ? 2900000 : 1000000)
          if (i.encoding !== 'base64' && !/\.(txt|md|csv|json|log|ics|vcf)$/i.test(name))
            stop('INVALID', 'Use document extraction or request base64.')
          return bytes.toString(i.encoding === 'base64' ? 'base64' : 'utf8')
        }
        case 'files.folder.watch':
          files.watch(c, i.folder, () => hooks.event?.(app, 'installed', 'folder:' + i.folder))
          return null
        case 'files.folder.unwatch':
          files.unwatch(c, i.folder)
          return null
        case 'shell.item.open':
          return hooks.native(c, d.id, [pathFor(r).path])
        case 'documents.extract': {
          let request = i
          if (i.handle) {
            const { name, bytes } = files.read(app, i.handle)
            if (!docExt.test(name)) stop('INVALID', 'Choose a supported document format.')
            request = {
              name,
              base64: bytes.toString('base64'),
              format: extname(name).slice(1).toLowerCase(),
              page: i.page,
            }
          }
          const value = await hooks.native(c, 'document', [request])
          serviceData(value)
          return value
        }
        case 'documents.generate':
          return hooks.native(c, 'document', [{ ...i, generate: true }])
        default:
          return hooks.native(c, d.id, [i])
      }
    },
  }
}
