'use strict'
// Only the public npm package needs a download. The private development
// archive embeds setup.exe. Neither transport has an install hook.
const { verify } = require('node:crypto')
const { mkdtemp, open, rmdir, unlink } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

function signedAsset({ version, sha256, download }) {
  const { size, signature, publicKey } = download
  if (
    !/^\d+\.\d+\.\d+$/.test(version) ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > 350 * 1024 * 1024
  )
    throw Error('Invalid Windows release information.')
  const name = 'Artifacts-Lab-' + version + '-Setup-x64.exe'
  const sums = Buffer.from(sha256 + '  ' + name + '\n')
  if (!verify('sha256', sums, publicKey, Buffer.from(signature, 'base64')))
    throw Error('The Windows release signature is invalid. No installer was run.')
  return 'https://github.com/ThomasRohde/artifacts-lab/releases/download/v' + version + '/' + name
}

async function request(url, signal) {
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetch(url, {
      signal,
      redirect: 'manual',
      credentials: 'omit',
      headers: { 'User-Agent': 'Artifacts-Lab-Launcher', 'Accept-Encoding': 'identity' },
    })
    if (response.status === 200 && response.body) return response.body
    await response.body?.cancel()
    if (![301, 302, 303, 307, 308].includes(response.status))
      throw Error('GitHub returned HTTP ' + response.status + '. Check the connection and try again.')
    const next = new URL(response.headers.get('location') || '')
    if (next.origin !== 'https://release-assets.githubusercontent.com' || next.username || next.password)
      throw Error('Unexpected GitHub release redirect.')
    url = next.href
  }
  throw Error('Too many GitHub release redirects.')
}

async function downloadSetup(release, provision) {
  const url = signedAsset(release)
  const folder = await mkdtemp(join(tmpdir(), 'ArtifactsLab-download-'))
  const file = join(folder, 'setup.exe')
  let created = false
  try {
    const output = await open(file, 'wx')
    created = true
    try {
      const expected = release.download.size
      console.log(
        'Downloading Artifacts Lab ' +
          release.version +
          ' from GitHub (' +
          Math.ceil(expected / 1e6) +
          ' MB)…',
      )
      let bytes = 0,
        progress = 0
      for await (const chunk of await request(url, AbortSignal.timeout(600000))) {
        bytes += chunk.length
        if (bytes > expected) throw Error('Unexpected download size. No installer was run.')
        await output.writeFile(chunk)
        const pct = Math.floor((4 * bytes) / expected) * 25
        if (pct > progress && pct < 100) {
          progress = pct
          console.log('Downloaded ' + pct + '%')
        }
      }
      if (bytes !== expected) throw Error('Incomplete download. Try again when online.')
    } finally {
      await output.close()
    }
    // The shared provisioner checks the bytes on disk against the signed digest.
    await provision(file)
  } finally {
    if (created) await unlink(file)
    await rmdir(folder)
  }
}

module.exports = { signedAsset, downloadSetup }
