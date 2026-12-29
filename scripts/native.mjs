// Use the same Windows .NET Framework toolchain as the installer verifier.
// No additional runtimes or codecs are installed on the user's PC.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

export function buildNative() {
  if (process.platform !== 'win32') return
  const fw = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319')
  const metadata = join(process.env.SystemRoot, 'System32', 'WinMetadata')
  const files = {}
  for (const name of ['Devices', 'Player', 'Audio', 'Gateway', 'Pc']) {
    const exe = 'Lab' + name + '.exe'
    const refs =
      name === 'Gateway' || name === 'Pc'
        ? ['System.Security.dll']
        : name === 'Devices'
          ? []
          : [
              'System.Runtime.dll',
              'System.Runtime.WindowsRuntime.dll',
              join(metadata, 'Windows.Foundation.winmd'),
              join(metadata, 'Windows.Media.winmd'),
              ...(name === 'Audio' ? [join(metadata, 'Windows.Storage.winmd')] : []),
            ]
    execFileSync(
      join(fw, 'csc.exe'),
      [
        '/nologo',
        '/target:exe',
        '/platform:x64',
        '/optimize+',
        '/r:System.Web.Extensions.dll',
        ...refs.map((r) => '/r:' + r),
        '/out:' + join('dist', exe),
        join('packaging', 'Windows' + name + '.cs'),
      ],
      { windowsHide: true, stdio: 'inherit' },
    )
    files[exe] = createHash('sha256')
      .update(readFileSync('dist/' + exe))
      .digest('hex')
  }
  writeFileSync('dist/native.json', JSON.stringify(files))
}
