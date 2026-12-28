import { organizer } from './organizer'
import { convert, decodeBytes, type DocumentInput } from './format'
async function pdf(input: DocumentInput) {
  const url = '/pdf.mjs'
  const reader = await import(url)
  reader.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs'
  const task = reader.getDocument({
    data: decodeBytes(input),
    isEvalSupported: false,
    useWasm: false,
    disableFontFace: true,
    stopAtErrors: true,
    maxImageSize: 16000000,
  })
  const doc = await task.promise
  if (doc.numPages > 160 || (input.page && input.page > doc.numPages))
    throw Error('Choose a valid page in a document of up to 160 pages.')
  let text = '',
    preview
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const data = await page.getTextContent()
    text += data.items.map((v: any) => (v.str || '') + (v.hasEOL ? '\n' : ' ')).join('') + '\n'
    if (text.length > 800000) throw Error('This document contains too much text.')
    if (input.page === n) {
      const natural = page.getViewport({ scale: 1 }),
        canvas = document.createElement('canvas')
      const viewport = page.getViewport({
        scale: Math.min(1.7, 1150 / Math.max(natural.width, natural.height)),
      })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise
      preview = canvas.toDataURL('image/jpeg', 0.84)
    }
    page.cleanup()
  }
  const pages = doc.numPages
  await task.destroy()
  return {
    name: input.name || 'Document.pdf',
    format: 'pdf',
    pages,
    text: text.trim(),
    preview,
    warnings: text.trim() ? [] : ['No text layer. Scanned pages require image understanding.'],
  }
}
Object.assign(window, {
  async processLocalDocument(input: DocumentInput) {
    try {
      if ('organizer' in input) return organizer(String(input.name), String(input.organizer))
      const result = input.format === 'pdf' ? await pdf(input) : convert(input)
      if ('text' in result && (result.text || '').length > 800000)
        throw Error('Limit text to 800,000 characters.')
      return result
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'This document could not be opened.' }
    }
  },
})
