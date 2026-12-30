import { createHash, verify } from 'node:crypto'
import { createReadStream, existsSync, lstatSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { updateKey } from './update-key'

const repo = 'ThomasRohde/artifacts-lab'
export const releases = 'https://github.com/' + repo + '/releases'
// The 1.x clients follow /latest and cannot distinguish an incompatible SDK.
const index = 'https://api.github.com/repos/' + repo + '/releases?per_page=50'
const versionPattern = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/
const maxBytes = 350 * 1024 * 1024
const asset = z.object({
  name: z.string(),
  state: z.literal('uploaded'),
  size: z.number().int().positive().max(maxBytes),
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  browser_download_url: z.string(),
})
type Asset = z.infer<typeof asset>
export type Candidate = { version: string; setup: Asset; sums: Asset; signature: Asset }
// Only bridge builds offer the next Desktop major. The updater runs in installed Personal only.
function sameTrack(current: string, version: string) {
  const next = version.split('.')[0]
  return (
    next === current.split('.')[0] ||
    (current === '2.3.2' && next === '3') ||
    (current === '3.1.2' && next === '4')
  )
}
export function selectRelease(raw: unknown, current: string): Candidate | undefined {
  const r = z
    .object({
      draft: z.literal(false),
      prerelease: z.literal(false),
      tag_name: z.string(),
      assets: z.array(z.unknown()),
    })
    .parse(raw)
  const version = r.tag_name.slice(1)
  if (!r.tag_name.startsWith('v') || !versionPattern.test(version) || !versionPattern.test(current))
    throw Error('Unsupported release tag')
  if (!sameTrack(current, version)) return
  const old = current.split('.').map(Number)
  const delta = version
    .split('.')
    .map((x, i) => Number(x) - old[i])
    .find(Boolean)
  if (!delta || delta < 0) return
  const get = (name: string) => {
    const matches = r.assets.filter((a) => a && typeof a === 'object' && 'name' in a && a.name === name)
    const file = asset.parse(matches[0])
    if (
      matches.length !== 1 ||
      file.browser_download_url !== releases + '/download/v' + version + '/' + name
    )
      throw Error('Unexpected release asset')
    return file
  }
  const setup = get('Artifacts-Lab-' + version + '-Setup-x64.exe')
  const sums = get('SHA256SUMS.txt')
  const signature = get('SHA256SUMS.txt.sig')
  if (sums.size > 1024 || signature.size !== 384) throw Error('Invalid verification files')
  return { version, setup, sums, signature }
}

async function request(url: string, signal: AbortSignal) {
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: { 'User-Agent': 'Artifacts-Lab-Updater' },
    })
    if (res.status === 200 && res.body) return res.body
    await res.body?.cancel()
    if (![301, 302, 303, 307, 308].includes(res.status)) break
    const next = new URL(res.headers.get('location') || '')
    if (next.origin !== 'https://release-assets.githubusercontent.com' || next.username || next.password)
      throw Error('Unexpected redirect')
    url = next.href
  }
  throw Error('Release unavailable')
}
async function small(url: string, limit: number) {
  const parts: Uint8Array[] = []
  let length = 0
  for await (const chunk of await request(url, AbortSignal.timeout(20000))) {
    length += chunk.length
    if (length > limit) throw Error('Response too large')
    parts.push(chunk)
  }
  return Buffer.concat(parts)
}
// Choose a stable version on this track before inspecting assets. Malformed files
// on that release fail closed instead of quietly selecting a different build.
export function selectTrack(raw: unknown, current: string): Candidate | undefined {
  if (!versionPattern.test(current)) throw Error('Unsupported host version')
  const rows = z
    .array(
      z.object({
        draft: z.boolean(),
        prerelease: z.boolean(),
        tag_name: z.string(),
        assets: z.array(z.unknown()),
      }),
    )
    .max(50)
    .parse(raw)
  const matching = rows.filter(
    (r) =>
      !r.draft &&
      !r.prerelease &&
      r.tag_name.startsWith('v') &&
      sameTrack(current, r.tag_name.slice(1)) &&
      versionPattern.test(r.tag_name.slice(1)),
  )
  const rank = (tag: string) =>
    tag
      .slice(1)
      .split('.')
      .reduce((value, s) => value * 100000 + Number(s), 0)
  matching.sort((a, b) => rank(b.tag_name) - rank(a.tag_name))
  if (!matching.length) return
  if (matching[1]?.tag_name === matching[0].tag_name) throw Error('Ambiguous release metadata')
  return selectRelease(matching[0], current)
}
export async function checkLatest(current: string) {
  const data = await small(index, 4 * 1024 * 1024)
  return selectTrack(JSON.parse(data.toString('utf8')), current)
}
function digest(bytes: Uint8Array) {
  return 'sha256:' + createHash('sha256').update(bytes).digest('hex')
}
export function authentic(release: Candidate, sums: Buffer, sig: Buffer, key = updateKey) {
  return (
    sums.length === release.sums.size &&
    sig.length === release.signature.size &&
    digest(sums) === release.sums.digest &&
    digest(sig) === release.signature.digest &&
    sums.equals(Buffer.from(release.setup.digest.slice(7) + '  ' + release.setup.name + '\n')) &&
    verify('sha256', sums, key, sig)
  )
}
export async function verifyInstaller(file: string, release: Candidate) {
  const meta = lstatSync(file)
  if (!meta.isFile() || meta.isSymbolicLink() || meta.nlink !== 1 || meta.size !== release.setup.size)
    throw Error('Wrong installer file')
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  if ('sha256:' + hash.digest('hex') !== release.setup.digest)
    throw Error('Installer verification failed')
}
export function cleanUpdates(folder: string) {
  if (!existsSync(folder) || lstatSync(folder).isSymbolicLink()) return
  for (const name of readdirSync(folder)) {
    if (!/^Artifacts-Lab-\d+\.\d+\.\d+-Setup(?:-x64)?\.exe$/.test(name)) continue
    const path = join(folder, name)
    if (lstatSync(path).isFile()) unlinkSync(path)
  }
}
export async function downloadUpdate(
  release: Candidate,
  folder: string,
  progress: (pct: number) => void,
) {
  const [sums, sig] = await Promise.all(
    [release.sums, release.signature].map((a) => small(a.browser_download_url, a.size)),
  )
  if (!authentic(release, sums, sig)) throw Error('Publisher verification failed')
  mkdirSync(folder, { recursive: true })
  if (lstatSync(folder).isSymbolicLink()) throw Error('Invalid cache')
  const path = join(folder, release.setup.name)
  const output = await open(path, 'wx')
  try {
    try {
      let count = 0,
        last = 0
      const stream = await request(release.setup.browser_download_url, AbortSignal.timeout(600000))
      for await (const chunk of stream) {
        count += chunk.length
        if (count > release.setup.size) throw Error('Oversized installer')
        await output.writeFile(chunk)
        const pct = Math.floor((count * 100) / release.setup.size)
        if (pct !== last) progress((last = pct))
      }
    } finally {
      await output.close()
    }
    await verifyInstaller(path, release)
    return path
  } catch (e) {
    unlinkSync(path)
    throw e
  }
}
