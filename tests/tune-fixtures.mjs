// No external paths or user input. The test only returns its own new files.
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  lstatSync,
  linkSync,
  symlinkSync,
  truncateSync,
  existsSync,
} from 'node:fs'
import { join, relative, isAbsolute } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export const contents = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
export function testTree(root) {
  const dir = join(root, 'Development Ø 🌿')
  mkdirSync(dir)
  function file(where, size, b = 22) {
    assert.ok(!isAbsolute(where) && !where.split(/[\\/]/).includes('..'))
    const path = join(dir, where)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, typeof size === 'number' ? Buffer.alloc(size, b) : size, { flag: 'wx' })
    return path
  }
  function generated(project, count, mb) {
    file(project + '/package.json', '{"private":true}')
    file(project + '/package-lock.json', '{"lockfileVersion":3}')
    file(project + '/src/main.ts', 'export const version=7\\n')
    file(project + '/dist/index.html', '<h1>Compiled</h1>')
    for (let i = 0; i < count; i++)
      file(project + '/dist/assets/' + i + '-index.js', Math.floor((mb * 1048576) / count), i + 10)
    return join(dir, project, 'dist')
  }
  const selected = generated('Transit tools', 14, 14)
  const permanent = generated('Temporary outputs', 4, 8)
  const changed = generated('Build in progress', 4, 4)
  const locked = generated('In use', 2, 2)
  const tracked = generated('Published docs', 3, 3)
  const personal = generated('Hand edited', 3, 3)
  file('Hand edited/dist/unique.docx', 32768)
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'core.hooksPath=NUL',
        '-c',
        'core.fsmonitor=false',
        '-C',
        join(dir, 'Published docs'),
        ...args,
      ],
      { windowsHide: true, stdio: 'ignore' },
    )
  git('init', '--quiet')
  git('add', '--', 'dist/index.html')
  file('Transit tools/.gitignore', 'dist/\n')
  execFileSync(
    'git',
    ['-c', 'core.hooksPath=NUL', '-C', join(dir, 'Transit tools'), 'init', '--quiet'],
    { windowsHide: true, stdio: 'ignore' },
  )
  file('Footage/Export.frames/f000000.png', 524288)
  file('Footage/Export.frames/f000001.png', 524288)
  file('Footage/Export.mp4', 1048576)
  file('Rust tools/Cargo.toml', '[workspace]')
  file('Rust tools/Cargo.lock', 'version = 4')
  file('Rust tools/src/main.rs', 'fn main() {}')
  file('Rust tools/target/debug/.cargo-lock', 0)
  file('Rust tools/target/debug/incremental/component/s1/query-cache.bin', 3145728)
  const metadata = file('Rust tools/target/debug/incremental/component/s1/metadata.rmeta', 1048576, 9)
  const otherLink = join(root, 'external.rmeta')
  linkSync(metadata, otherLink)
  file('AppData/Local/Existing tool/package.json', '{}')
  file('AppData/Local/Existing tool/package-lock.json', '{}')
  file('AppData/Local/Existing tool/src/index.ts', 'console.log(1)')
  file('AppData/Local/Existing tool/node_modules/.package-lock.json', '{}')
  file('AppData/Local/Existing tool/node_modules/mod/lib.js', 98304)
  file('Analysis/pyproject.toml', '[tool.pytest.ini_options]')
  file('Analysis/.pytest_cache/CACHEDIR.TAG', 'Cache marker')
  file('Analysis/.pytest_cache/.gitignore', '*')
  file('Analysis/.pytest_cache/v/cache/nodeids', 81920)
  file('Personal/pyproject.toml', '[project]')
  file('Personal/.pytest_cache/CACHEDIR.TAG', 'Cache marker')
  file('Personal/.pytest_cache/.gitignore', '*')
  file('Personal/.pytest_cache/v/cache/private.notes', 81920)
  const original = file('Downloads/Installer.zip', 5 * 1048576, 9)
  const duplicate = file('Downloads/Installer (1).zip', 5 * 1048576, 9)
  const unique = file('Downloads/Installer (2).zip', 5 * 1048576, 10)
  const long = file('Delivery/' + 'Мedia Ø 1234567890/'.repeat(17) + 'rå data.img', 1 * 1048576)
  const other = file('Model training/artifacts/session/weights.opaque', 19 * 1048576, 75)
  const hard = file('Reusable objects/sample.slab', 3 * 1048576)
  linkSync(hard, join(dir, 'Reusable objects', 'more.slab'))
  const sparse = file('Presentation/empty-layer.buffer', 4096)
  let sparseOk = false
  try {
    execFileSync('fsutil.exe', ['sparse', 'setflag', sparse], { windowsHide: true, stdio: 'ignore' })
    truncateSync(sparse, 48 * 1048576)
    sparseOk = true
  } catch {}
  const outside = join(root, 'Keep'),
    outsideFile = join(outside, 'original.bin')
  mkdirSync(outside)
  writeFileSync(outsideFile, Buffer.alloc(50000), { flag: 'wx' })
  symlinkSync(outside, join(dir, 'Junction to keep'), 'junction')
  symlinkSync(dir, join(dir, 'Cycle'), 'junction')
  function known() {
    const summary = { files: 0, dirs: 0, logical: 0 },
      unique = new Set()
    const visit = (p) => {
      for (const name of readdirSync(p)) {
        const path = join(p, name),
          s = lstatSync(path, { bigint: true })
        if (s.isSymbolicLink()) continue
        if (s.isDirectory()) visit(path)
        else {
          summary.files++
          summary.logical += Number(s.size)
          unique.add(s.ino)
        }
      }
      summary.dirs++
    }
    visit(dir)
    return { ...summary, hard: summary.files - unique.size }
  }
  const valid = (path) => {
    const rel = relative(dir, path)
    assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel) && existsSync(path))
    return path
  }
  return {
    dir,
    selected,
    otherLink,
    metadata,
    permanent,
    changed,
    tracked,
    locked,
    personal,
    original,
    duplicate,
    unique,
    outsideFile,
    other,
    sparse,
    sparseOk,
    long,
    known,
    valid,
  }
}
