// Static English text embeddings. No Python, native extensions, network or executable model code.
// The data format and pinned upstream revision are documented in models/NOTICE.md.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { setImmediate as yieldThread } from 'node:timers/promises'
import { stop } from '../contracts/errors'
export const dimension = 256
export const modelDigest = '4dd2b645a0485ad58e654bc365f7a999528374b34d06a17a3fdeed15a0ace52b'
export const modelFile = 'potion8.q8'
export const localModel = 'Potion Base 8M · English'
const vocabSize = 29528
const weightsOffset = vocabSize * 4
const vocabOffset = weightsOffset + vocabSize * dimension
const space = 'potion-8m-q8-en-v1-' + modelDigest.slice(0, 14)
export function verifyModel(buffer: Buffer) {
  if (createHash('sha256').update(buffer).digest('hex') !== modelDigest)
    stop('UNAVAILABLE', 'The offline search model failed verification. Repair this installation.')
}
let cache: { vocab: Map<string, number>; weights: Int8Array; scales: Float32Array } | undefined
function model() {
  if (cache) return cache
  const dist = typeof __dirname === 'string' ? __dirname : resolve('dist')
  let bytes: Buffer
  try {
    bytes = readFileSync(join(dist, modelFile))
  } catch {
    stop('UNAVAILABLE', 'Repair the offline language model in this installation.')
  }
  verifyModel(bytes)
  const labels: string[] = JSON.parse(bytes.subarray(vocabOffset).toString('utf8'))
  const weights = new Int8Array(bytes.buffer, bytes.byteOffset + weightsOffset, vocabSize * dimension)
  const scales = Float32Array.from({ length: vocabSize }, (_, i) => bytes.readFloatLE(i * 4))
  const vocab = new Map(labels.map((label, i) => [label, i]))
  return (cache = { vocab, weights, scales })
}
function wordpieces(word: string, words: Map<string, number>) {
  const full = words.get(word)
  if (full !== undefined) return [full]
  if (word.length > 100) return []
  const ids: number[] = []
  let pos = 0
  while (pos < word.length) {
    const start = pos
    for (let end = word.length; end > start; end--) {
      const entry = words.get((start ? '##' : '') + word.slice(start, end))
      if (entry !== undefined) {
        ids.push(entry)
        pos = end
        break
      }
    }
    if (pos === start) return []
  }
  return ids
}
export async function embedLocal(texts: string[], signal: AbortSignal) {
  signal.throwIfAborted()
  const { vocab, weights, scales } = model()
  const vectors: number[][] = []
  let tokens = 0,
    work = 0
  for (const raw of texts) {
    const vector = new Float64Array(dimension)
    const clean = raw
      .replace(/[\p{C}]/gu, ' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Mn}/gu, '')
    for (const piece of clean.matchAll(/[\p{Script=Han}\p{P}\p{S}]|[^\s\p{Script=Han}\p{P}\p{S}]+/gu)) {
      if ((work += piece[0].length) >= 1024) {
        work = 0
        await yieldThread()
        signal.throwIfAborted()
      }
      const ids = wordpieces(piece[0], vocab)
      for (const id of ids) {
        const base = id * dimension,
          scale = scales[id]
        for (let d = 0; d < dimension; d++) vector[d] += weights[base + d] * scale
        tokens++
      }
    }
    const norm = Math.hypot(...vector)
    if (!norm)
      stop('INVALID', 'Use a passage with recognizable words. The offline model works best in English.')
    vectors.push(Array.from(vector, (x) => x / norm))
  }
  return { model: localModel, space, vectors, tokens }
}
