import { DOMParser } from '@xmldom/xmldom'
import { Unzip, UnzipInflate, zipSync, strToU8, strFromU8 } from 'fflate'
import Papa from 'papaparse'
type Sheet = string[][]
export type DocumentInput = {
  name?: string
  format: string
  base64?: string
  text?: string
  table?: Sheet
  value?: unknown
  page?: number
  generate?: boolean
}
export function binary64(bytes: Uint8Array) {
  let encoded = ''
  for (let i = 0; i < bytes.length; i += 16000)
    encoded += String.fromCharCode(...bytes.subarray(i, i + 16000))
  return btoa(encoded)
}
export function decodeBytes(input: DocumentInput) {
  return input.base64
    ? Uint8Array.from(atob(input.base64), (c) => c.charCodeAt(0))
    : strToU8(input.text || '')
}
const xml = (text: string) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + text
const escape = (s: string) =>
  String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
function col(index: number): string {
  return (index >= 26 ? col(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))
}
function archive(input: DocumentInput) {
  const word = input.format === 'docx'
  const ns = 'http://schemas.openxmlformats.org/',
    rel = ns + 'officeDocument/2006/relationships',
    sheet = ns + 'spreadsheetml/2006/main'
  const target = word ? 'word/document.xml' : 'xl/workbook.xml',
    content = 'application/vnd.openxmlformats-officedocument.'
  const entries: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/${target}" ContentType="${content}${word ? 'wordprocessingml.document' : 'spreadsheetml.sheet'}.main+xml"/>${word ? '' : '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + content + 'spreadsheetml.worksheet+xml"/>'}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="${target}"/></Relationships>`,
  }
  if (word) {
    const body = (input.text || input.table?.map((r) => r.join('   ')).join('\n') || '')
      .split(/\r?\n/)
      .map((line) => '<w:p><w:r><w:t xml:space="preserve">' + escape(line) + '</w:t></w:r></w:p>')
      .join('')
    entries[target] =
      `<w:document xmlns:w="${ns}wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`
  } else {
    const data = input.table || (input.text || '').split(/\r?\n/).map((r) => [r])
    entries[target] =
      `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`
    entries['xl/_rels/workbook.xml.rels'] =
      `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
    // Inline strings cannot execute formulas from untrusted cells.
    const cells = data
      .map(
        (r, y) =>
          '<row r="' +
          (y + 1) +
          '">' +
          r
            .map(
              (v, x) =>
                '<c r="' +
                col(x) +
                (y + 1) +
                '" t="inlineStr"><is><t xml:space="preserve">' +
                escape(v) +
                '</t></is></c>',
            )
            .join('') +
          '</row>',
      )
      .join('')
    entries['xl/worksheets/sheet1.xml'] =
      `<worksheet xmlns="${sheet}"><sheetData>${cells}</sheetData></worksheet>`
  }
  return zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, strToU8(xml(v))])), {
    level: 6,
  })
}
function officeParts(bytes: Uint8Array) {
  const parts = new Map<string, string>()
  let size = 0,
    count = 0
  const unzip = new Unzip((file) => {
    if (++count > 2000) throw Error('Too many document parts.')
    if (
      !/^(?:word\/document|xl\/(?:workbook|sharedStrings|worksheets\/sheet\d{1,3}))\.xml$/.test(
        file.name,
      )
    )
      return
    const chunks: Uint8Array[] = []
    if ((file.originalSize ?? 0) > 14000000 || parts.has(file.name))
      throw Error('Invalid or large Office document.')
    file.ondata = (err, bytes, last) => {
      if (err) throw Error('This Office document is incomplete.')
      size += bytes.length
      if (size > 18000000) throw Error('Expanded document exceeds 18 MB.')
      chunks.push(bytes)
      if (last) {
        const value = new Uint8Array(chunks.reduce((s, v) => s + v.length, 0))
        let i = 0
        for (const c of chunks) {
          value.set(c, i)
          i += c.length
        }
        parts.set(file.name, strFromU8(value))
      }
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  for (let i = 0; i < bytes.length; i += 4096)
    unzip.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length)
  return parts
}
function parse(part?: string) {
  if (!part || /<!DOCTYPE|<!ENTITY/i.test(part)) throw Error('This XML document is missing or unsafe.')
  return new DOMParser({
    onError: (level) => {
      if (level !== 'warning') throw Error('Invalid Office XML.')
    },
  }).parseFromString(part, 'application/xml')
}
function officeText(bytes: Uint8Array, format: string) {
  const parts = officeParts(bytes)
  if (format === 'docx') {
    const document = parse(parts.get('word/document.xml'))
    const paragraphs = Array.from(document.getElementsByTagNameNS('*', 'p'))
    const text = paragraphs
      .map((p) =>
        Array.from(p.getElementsByTagNameNS('*', 't'))
          .map((e) => e.textContent)
          .join(''),
      )
      .join('\n')
    return { text }
  }
  const book = parse(parts.get('xl/workbook.xml'))
  const sheets = Array.from(book.getElementsByTagNameNS('*', 'sheet')).map(
    (s) => s.getAttribute('name') || 'Sheet',
  )
  const strings = parts.has('xl/sharedStrings.xml')
    ? Array.from(parse(parts.get('xl/sharedStrings.xml')).getElementsByTagNameNS('*', 'si')).map(
        (s) => s.textContent || '',
      )
    : []
  const entries = [...parts.keys()]
    .filter((k) => k.startsWith('xl/worksheets/'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  if (!entries.length || entries.length > 32) throw Error('Choose a workbook with 1 to 32 sheets.')
  let table: Sheet = [],
    formulas = false
  const text = entries
    .map((name, i) => {
      const rows = Array.from(parse(parts.get(name)).getElementsByTagNameNS('*', 'row'))
      if (rows.length > 5000) throw Error('Limit each sheet to 5,000 rows.')
      const grid = rows.map((r) => {
        const values: string[] = []
        for (const c of Array.from(r.getElementsByTagNameNS('*', 'c'))) {
          const ref = c.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
          const x = ref ? [...ref].reduce((n, k) => 26 * n + k.charCodeAt(0) - 64, 0) - 1 : values.length
          if (x >= 128) throw Error('Use up to 128 columns.')
          while (values.length < x) values.push('')
          const type = c.getAttribute('t'),
            raw = c.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? ''
          if (c.getElementsByTagNameNS('*', 'f').length) formulas = true
          values[x] =
            type === 's'
              ? (strings[+raw] ?? '')
              : type === 'inlineStr'
                ? c.getElementsByTagNameNS('*', 'is')[0]?.textContent || ''
                : raw
        }
        return values
      })
      if (!i) table = grid
      return (sheets[i] || 'Sheet ' + (i + 1)) + '\n' + grid.map((r) => r.join('\t')).join('\n')
    })
    .join('\n\n')
  return {
    text,
    sheets,
    table,
    warnings: formulas ? ['Only cached values are shown. Formulas were not run.'] : [],
  }
}
export function convert(input: DocumentInput) {
  const { format } = input,
    name = input.name || 'Document.' + format
  if (!['txt', 'md', 'csv', 'json', 'docx', 'xlsx'].includes(format))
    throw Error('Choose a supported document type.')
  const office = ['docx', 'xlsx'].includes(format)
  if (input.generate) {
    const value =
      format === 'csv'
        ? Papa.unparse(input.table || [[input.text || '']], { escapeFormulae: true })
        : format === 'json'
          ? JSON.stringify(
              input.value === undefined ? JSON.parse(input.text || 'null') : input.value,
              null,
              2,
            )
          : (input.text ?? '')
    const bytes = office ? archive(input) : strToU8(value)
    if (bytes.length > 780000) throw Error('Keep generated documents under 780 KB.')
    return {
      name: name.toLowerCase().endsWith('.' + format) ? name : name + '.' + format,
      base64: binary64(bytes),
      bytes: bytes.length,
    }
  }
  const bytes = decodeBytes(input)
  if (office) return { name, format, ...officeText(bytes, format) }
  if (bytes.length > 1000000) throw Error('Limit plain text to 1 MB.')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (format === 'csv') {
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: true, preview: 5001 })
    if (parsed.data.length > 5000 || parsed.data.some((row) => row.length > 128))
      throw Error('Limit tables to 5,000 rows and 128 columns.')
    return {
      name,
      format,
      text,
      table: parsed.data,
      warnings: parsed.errors.slice(0, 5).map((e) => e.message),
    }
  }
  return { name, format, text: format === 'json' ? JSON.stringify(JSON.parse(text), null, 2) : text }
}
