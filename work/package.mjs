import { readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const json = (f) => JSON.parse(readFileSync(f, 'utf8'))
const artwork = {
  'public/examples.png': 'd42cdd4cfd13b26d3d289d47f8cd5de06eca03a7c0617fe629ce170c8d398622',
  'public/studio.png': '08b3bf767d45b9f486afa04e3a36b762603537fdae6da051c26bfb37257cd3ab',
  'public/pulse.png': '3edc06799d4658bf3e8b22d329fe88628c631fffcbe694c73893556656f2ae18',
  'public/lab-192.png': 'ac59a2ec8ad01796e1d8bd62dfeca752df85d9eb7a56a100dd60e96f42ba6adb',
  'public/lab-512.png': 'f311c377b840d450c06d76f8c4dd4f21b24104acb7707c3f363291f4b2c3d1ea',
  'public/lab-maskable.png': '7b5cce4c64941a89fb81a4da65588d9cc35753350e1bf3816c39a598e622dd7d',
}
export const allowed = [
  ...Object.keys(artwork),
  'public/manifest.webmanifest',
  'public/lab-worker.js',
  'public/offline.html',
  'public/offline.css',
  'public/offline.js',
  'host.cjs',
  'lab-work-client.cjs',
  'gateway-reader.cjs',
  'semantic.cjs',
  'public/pdf.mjs',
  'public/pdf.worker.mjs',
  'public/design.css',
  'public/shell.js',
  'public/shell.css',
  'public/channel.js',
  'public/guide.js',
  'public/guide.css',
  'public/0.ogg',
  'public/5.ogg',
  'public/9.ogg',
  'public/runtime.js',
  'examples.json',
  'type-libs.json',
  'lab.d.ts',
  'catalog.json',
  'toolkit.d.ts',
  'sharing.d.ts',
  'data.d.ts',
  'ui.d.ts',
  'potion8.q8',
  'LICENSE',
  'MODEL.md',
  'README.md',
  'THIRD-PARTY.txt',
  'package.json',
]
export function packageWork(out, graph, version) {
  const deps = new Set(
    ['pdfjs-dist', 'typescript', '@types/react', 'csstype'].map((x) => 'work/node_modules/' + x),
  )
  for (const input of Object.values(graph).flat()) {
    if (!input.includes('node_modules/')) continue
    const p = input.match(/^(work\/node_modules\/.*?)(?:\/[^/]+)*$/)
    if (!p) throw Error('Unisolated dependency ' + input)
    deps.add(input.match(/^(work\/(?:node_modules\/(?:@[^/]+\/)?[^/]+\/)+)/)[1].slice(0, -1))
  }
  const lock = json('work/package-lock.json').packages
  let licenses = ''
  const components = Array.from(deps)
    .sort()
    .map((dir) => {
      const { name, version, license } = json(dir + '/package.json')
      const record = lock[dir.slice(5)]
      if (
        !record?.integrity ||
        record.version !== version ||
        record.os ||
        record.cpu ||
        record.hasInstallScript ||
        !license
      )
        throw Error('Review ' + dir)
      const files = readdirSync(dir).filter((x) =>
        /^(?:license|licence|copying|thirdpartynotice|notice)(?:s)?(?:\..*)?$/i.test(x),
      )
      // 2.0.16 declares MIT in package.json and README, omitting a standalone file.
      // Copyright from https://github.com/microsoft/copilot-sdk/blob/main/LICENSE
      if (
        name === '@microsoft/copilot-sdk' &&
        version === '2.0.16' &&
        license === 'MIT' &&
        !files.length
      ) {
        licenses +=
          name +
          ' ' +
          version +
          '\n' +
          readFileSync('LICENSE', 'utf8').replace(/^Copyright.*$/m, 'Copyright GitHub, Inc.') +
          '\n'
      } else if (!files.length) throw Error('Missing licence ' + dir)
      licenses +=
        name +
        ' ' +
        version +
        ' · ' +
        license +
        '\n' +
        files.map((f) => readFileSync(join(dir, f), 'utf8')).join('\n') +
        '\n\n'
      return {
        name,
        version,
        license,
        integrity: record.integrity,
        source: 'pkg:npm/' + name.replace('@', '%40') + '@' + version,
      }
    })
  writeFileSync(out + '/THIRD-PARTY.txt', licenses)
  for (const x of ['LICENSE', 'work/README.md']) copyFileSync(x, out + '/' + x.split('/').pop())
  writeFileSync(
    out + '/package.json',
    JSON.stringify(
      {
        name: 'artifacts-lab',
        version,
        description:
          'Build, edit and run local apps in your browser with React, TypeScript and GitHub Copilot.',
        bin: { 'artifacts-lab': 'host.cjs' },
        engines: { node: '>=24' },
        license: 'MIT',
        repository: { type: 'git', url: 'git+https://github.com/ThomasRohde/artifacts-lab.git' },
        files: [...allowed, 'SBOM.json'],
      },
      null,
      2,
    ),
  )
  const files = {}
  for (const path of readdirSync(out, { recursive: true, withFileTypes: true })) {
    if (path.isDirectory() || path.name === 'SBOM.json') continue
    const file = join(path.parentPath, path.name)
      .slice(out.length + 1)
      .replaceAll('\\', '/')
    if (!allowed.includes(file) || !path.isFile()) throw Error('Unexpected browser output ' + file)
    const bytes = readFileSync(join(out, file))
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    if (Object.hasOwn(artwork, file)) {
      if (sha256 !== artwork[file]) throw Error('Review changed Lab artwork ' + file)
    } else if (file.endsWith('.ogg')) {
      if (
        !bytes.equals(readFileSync('guide/' + file.slice(7))) ||
        bytes.subarray(0, 4).toString() !== 'OggS'
      )
        throw Error('Unexpected narration asset')
    } else if (file !== 'potion8.q8' && (bytes.includes(0) || bytes.toString().startsWith('MZ')))
      throw Error('Unexpected binary ' + file)
    files[file] = { bytes: bytes.length, sha256 }
  }
  writeFileSync(
    out + '/SBOM.json',
    JSON.stringify(
      {
        edition: 'Browser',
        version,
        runtime: 'Existing Node.js >=24 and browser',
        components,
        files,
        wasm: [],
        models: ['potion8.q8 · see MODEL.md'],
      },
      null,
      2,
    ),
  )
}
