import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  cpSync,
  existsSync,
  rmSync,
  lstatSync,
  realpathSync,
} from 'node:fs'
import { resolve, join, relative, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { createPackage, getRawHeader } from '@electron/asar'
import { flipFuses, FuseV1Options as F, FuseVersion, getCurrentFuseWire } from '@electron/fuses'
import { NtExecutable, NtExecutableResource, Resource, Data } from 'resedit'
export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
export const { productName } = pkg
// A lower, synthetic desktop version for offline upgrade exercises. This
// separate output cannot satisfy the production packer's version check.
export const version = process.argv.includes('--test-baseline') ? '2.2.999' : pkg.version
export const sha = (data) => createHash('sha256').update(data).digest('hex')
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable version.')
export const release = join(root, 'release', version)
// Keep an in-use development portable intact while a replacement is verified.
export const payload = process.argv.includes('--staged')
  ? join(release, 'Candidate', 'Windows')
  : join(release, 'Windows')
export const temp = join(root, 'out')
export function prepare(dir) {
  const allowed = [payload, join(temp, 'app'), join(temp, 'npm')]
  if (!allowed.includes(dir) || !['Windows', 'app', 'npm'].includes(basename(dir)))
    throw Error('Not a packaging output')
  mkdirSync(dirname(dir), { recursive: true })
  if (realpathSync(dirname(dir)) !== dirname(dir)) throw Error('Unexpected parent on output directory')
  if (existsSync(dir)) {
    if (lstatSync(dir).isSymbolicLink() || realpathSync(dir) !== dir)
      throw Error('Unexpected linked output')
    if (readdirSync(dir).length && !existsSync(join(dir, '.lab-build')))
      throw Error('Output contains unmanaged files.')
    rmSync(dir, { recursive: true, maxRetries: 3 })
  }
  mkdirSync(dir)
  writeFileSync(join(dir, '.lab-build'), productName + '\n')
}
function notices() {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
  const out = [readFileSync(join(root, 'models', 'NOTICE.md'), 'utf8') + '\n']
  for (const [name, info] of Object.entries(lock.packages)) {
    if (
      !name ||
      (info.dev &&
        !['esbuild', 'typescript', '@types/react', 'csstype', '@esbuild/win32-x64'].includes(
          name.replace(/^node_modules\//, ''),
        ))
    )
      continue
    const dir = join(root, name)
    if (!existsSync(dir)) continue
    out.push(
      name.replace(/^node_modules\//, '') +
        ' ' +
        info.version +
        ' · ' +
        (info.license || 'See package') +
        '\n',
    )
    for (const license of readdirSync(dir).filter((x) =>
      /^(licen[cs]e|notice|copyright)([-_.].*)?$/i.test(x),
    )) {
      if (lstatSync(join(dir, license)).isFile())
        out.push(readFileSync(join(dir, license), 'utf8') + '\n')
    }
  }
  return out.join('\n')
}
export async function assemble() {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Build on Windows x64.')
  const staging = join(temp, 'app'),
    dist = join(staging, 'dist'),
    resources = join(payload, 'resources')
  prepare(staging)
  prepare(payload)
  const runtime = join(root, 'node_modules', 'electron', 'dist')
  for (const f of readdirSync(runtime))
    if (!['resources', 'electron.exe'].includes(f))
      cpSync(join(runtime, f), join(payload, f), { recursive: true })
  mkdirSync(resources)
  mkdirSync(dist)
  for (const f of [
    'main.cjs',
    'gateway-reader.cjs',
    'native.json',
    'preload.cjs',
    'guest-preload.cjs',
    'ui',
    'icons',
    'lab.d.ts',
    'examples.json',
    'data.d.ts',
    'sharing.d.ts',
    'ui.d.ts',
    'toolkit.d.ts',
    'semantic.cjs',
    'type-libs.json',
    'potion8.q8',
    'catalog.json',
    'reader',
    'design.css',
    'runtime.js',
    'parts.json',
    ...JSON.parse(readFileSync(join(root, 'dist', 'parts.json'), 'utf8')).filter((f) =>
      /^part-[\w-]+\.js$/.test(f),
    ),
  ])
    cpSync(join(root, 'dist', f), join(dist, f), { recursive: true })
  const { name, description, main } = pkg
  writeFileSync(
    join(staging, 'package.json'),
    JSON.stringify({
      name,
      productName,
      main,
      description,
      version,
      githubRelease: process.argv.includes('--github'),
    }),
  )
  cpSync(join(root, 'LICENSE'), join(payload, 'Artifacts Lab License.txt'))
  writeFileSync(join(payload, 'Third-party notices.txt'), notices())
  cpSync(
    join(root, 'node_modules', '@esbuild', 'win32-x64', 'esbuild.exe'),
    join(resources, 'esbuild.exe'),
  )
  for (const name of ['LabDevices.exe', 'LabPlayer.exe', 'LabAudio.exe', 'LabGateway.exe', 'LabPc.exe'])
    cpSync(join(root, 'dist', name), join(resources, name))
  const asar = join(resources, 'app.asar')
  await createPackage(staging, asar)
  const integrity = sha(getRawHeader(asar).headerString)
  const exe = NtExecutable.from(readFileSync(join(runtime, 'electron.exe')), { ignoreCert: true })
  const res = NtExecutableResource.from(exe)
  const icons = Data.IconFile.from(readFileSync(join(dist, 'icons', 'lab.ico')))
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    1033,
    icons.icons.map((i) => i.data),
  )
  const vi = Resource.VersionInfo.fromEntries(res.entries)[0]
  const [major, minor, patch] = version.split('.').map(Number)
  vi.setFileVersion(major, minor, patch, 0, 1033)
  vi.setProductVersion(major, minor, patch, 0, 1033)
  vi.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      FileDescription: productName,
      CompanyName: productName,
      ProductName: productName,
      LegalCopyright: readFileSync(join(root, 'LICENSE'), 'utf8').split(/\r?\n/)[2],
      InternalName: pkg.name,
      OriginalFilename: productName + '.exe',
    },
  )
  vi.outputToResourceEntries(res.entries)
  const bytes = new TextEncoder().encode(
    JSON.stringify([{ file: 'resources\\app.asar', alg: 'sha256', value: integrity }]),
  )
  res.entries.push({
    type: 'INTEGRITY',
    id: 'ELECTRONASAR',
    lang: 1033,
    codepage: 1200,
    bin: bytes.buffer,
  })
  res.outputResource(exe)
  const application = join(payload, productName + '.exe')
  writeFileSync(application, Buffer.from(exe.generate()))
  await flipFuses(application, {
    version: FuseVersion.V1,
    [F.RunAsNode]: false,
    [F.EnableCookieEncryption]: true,
    [F.EnableNodeOptionsEnvironmentVariable]: false,
    [F.EnableNodeCliInspectArguments]: false,
    [F.EnableEmbeddedAsarIntegrityValidation]: true,
    [F.OnlyLoadAppFromAsar]: true,
    [F.GrantFileProtocolExtraPrivileges]: false,
  })
  const fuses = await getCurrentFuseWire(application)
  const files = {}
  function collect(path) {
    for (const f of readdirSync(path, { withFileTypes: true })) {
      const entry = join(path, f.name)
      if (f.isDirectory()) collect(entry)
      else files[relative(payload, entry).replaceAll('\\', '/')] = sha(readFileSync(entry))
    }
  }
  collect(payload)
  const build = version + '-' + sha(JSON.stringify(files)).slice(0, 12)
  const data = { build, version, files, githubRelease: process.argv.includes('--github') }
  writeFileSync(join(temp, 'build.json'), JSON.stringify(data, null, 2))
  mkdirSync(join(root, 'evidence'), { recursive: true })
  mkdirSync(join(root, '.local'), { recursive: true })
  writeFileSync(
    join(root, 'evidence', 'windows-build.json'),
    JSON.stringify({ build, version, files: Object.keys(files).length, integrity, fuses }, null, 2),
  )
  console.log('Windows build', build, '·', Object.keys(files).length, 'files')
  return data
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await assemble()
