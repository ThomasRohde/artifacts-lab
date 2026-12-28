// Optional, for reproducing the checked-in offline English embedding model.
// Obtain the two exact data files listed in models/NOTICE.md. This script never runs upstream code.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const dir = process.argv[2]
if (!dir) throw Error('Provide the folder with the pinned tokenizer and weights.')
const sha = (b) => createHash('sha256').update(b).digest('hex')
function asset(name, hash) {
  const b = readFileSync(join(dir, name))
  assert.equal(sha(b), hash, 'Unexpected ' + name)
  return b
}
const source = asset(
  'model.safetensors',
  'f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2',
)
const tokenizer = JSON.parse(
  asset('tokenizer.json', 'e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50'),
)
const offset = Number(source.readBigUInt64LE(0)) + 8
const rows = 29528,
  width = 256
assert.deepEqual(JSON.parse(source.subarray(8, offset)).embeddings, {
  dtype: 'F32',
  shape: [rows, width],
  data_offsets: [0, rows * width * 4],
})
assert.equal(tokenizer.model.type, 'WordPiece')
const labels = Object.entries(tokenizer.model.vocab)
  .sort((a, b) => a[1] - b[1])
  .map(([token, i], index) => {
    assert.equal(i, index)
    return token
  })
assert.equal(labels.length, rows)
const weights = Buffer.alloc(rows * (width + 4))
for (let row = 0; row < rows; row++) {
  const start = offset + row * width * 4
  const vector = Array.from({ length: width }, (_, i) => source.readFloatLE(start + i * 4))
  const scale = Math.max(...vector.map((v) => Math.abs(v))) / 127
  assert.ok(Number.isFinite(scale))
  weights.writeFloatLE(scale, row * 4)
  for (let i = 0; i < width; i++)
    weights.writeInt8(scale ? Math.round(vector[i] / scale) : 0, rows * 4 + row * width + i)
}
const result = Buffer.concat([weights, Buffer.from(JSON.stringify(labels), 'utf8')])
console.log('Lab int8 weights and vocabulary', result.length, sha(result))
writeFileSync('models/potion8.q8', result)
