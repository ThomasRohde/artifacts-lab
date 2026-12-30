import '../src/documents/reader'
import { binary64, decodeBytes, type DocumentInput } from '../src/documents/format'
// Handles exist only inside this trusted tab. A new view always gets an empty map.
export class Documents {
  private files = new Map<string, File>()
  private dispose?: () => void
  close() {
    this.dispose?.()
    this.files.clear()
  }
  async run(action: string, input: any) {
    if (action === 'files.pick' || action === 'files.save') {
      if (this.dispose) throw Error('Finish choosing a document first.')
      const save = action === 'files.save'
      return new Promise((ok, fail) => {
        const d = document.createElement('dialog'),
          title = document.createElement('h2'),
          detail = document.createElement('p'),
          cancel = document.createElement('button')
        d.className = 'workPair workReview'
        title.textContent = save ? 'Download a copy' : 'Choose a local document'
        detail.textContent = save
          ? 'Save ' + input.name + ' through your browser.'
          : 'The app in this tab can read the selected file and save its contents in this library. It can’t read the rest of the folder.'
        const done = (value: unknown) => {
          clearTimeout(timer)
          this.dispose = undefined
          d.remove()
          ok(value)
        }
        const timer = setTimeout(() => done(save ? false : null), 45000)
        this.dispose = () => done(save ? false : null)
        cancel.textContent = 'Cancel'
        cancel.onclick = d.oncancel = this.dispose
        d.append(title, detail)
        if (save) {
          const button = document.createElement('button')
          button.textContent = 'Download'
          button.onclick = () => {
            const a = document.createElement('a')
            const url = URL.createObjectURL(new Blob([Uint8Array.from(decodeBytes(input))]))
            a.href = url
            a.download = input.name
              .replace(/[^\p{L}\p{N}._ -]/gu, '_')
              .replace(/\.(?!txt$|md$|csv$|json$|docx$|xlsx$|pdf$|png$|jpg$)/gi, '_')
            a.click()
            setTimeout(() => URL.revokeObjectURL(url), 20000)
            done(true)
          }
          d.append(button)
        } else {
          const field = document.createElement('input')
          field.type = 'file'
          field.accept = '.txt,.md,.csv,.json,.docx,.xlsx,.pdf'
          field.onchange = () => {
            if (!d.isConnected) return
            const f = field.files?.[0]
            if (!f) return done(null)
            if (
              !/\.(txt|md|csv|json|docx|xlsx|pdf)$/i.test(f.name) ||
              f.size > 12000000 ||
              this.files.size >= 100
            ) {
              fail(
                Error(
                  'Choose a supported file under 12 MB, or reopen this app to release previous files.',
                ),
              )
              return done(null)
            }
            const id = crypto.randomUUID()
            this.files.set(id, f)
            done({ id, kind: 'file', name: f.name, modified: f.lastModified, bytes: f.size })
          }
          d.append(field)
        }
        d.append(cancel)
        document.body.append(d)
        d.showModal()
      })
    }
    if (action === 'files.release') {
      this.files.delete(input.handle)
      return null
    }
    const file = this.files.get(input.handle)
    if (input.folder || (input.handle && !file)) throw Error('Choose the document again in this tab.')
    if (action === 'files.read' && file) {
      if (file.size > (input.encoding === 'base64' ? 2900000 : 1000000))
        throw Error('Use document extraction for larger files.')
      return input.encoding === 'base64'
        ? binary64(new Uint8Array(await file.arrayBuffer()))
        : file.text()
    }
    if (!['documents.extract', 'documents.generate'].includes(action))
      throw Error('Unsupported file request.')
    const data: DocumentInput = file
      ? {
          format: file.name.split('.').pop()!.toLowerCase(),
          name: file.name,
          base64: binary64(new Uint8Array(await file.arrayBuffer())),
          page: input.page,
        }
      : { ...input, generate: action === 'documents.generate' }
    const result = await (window as any).processLocalDocument(data)
    if (result.error) throw Error(result.error)
    return result
  }
}
