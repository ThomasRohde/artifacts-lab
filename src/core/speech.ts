import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { stop } from '../contracts/errors'
// Load the framework assembly directly. PowerShell module discovery can outlast the speech timeout.
// Only plain UTF-8 data is passed on stdin. The command never contains user-controlled text.
const program = `$ErrorActionPreference='Stop'
[void][System.Reflection.Assembly]::Load('System.Speech, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35')
$s=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$buffer=[System.IO.MemoryStream]::new()
try {
 $text=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
 $s.SetOutputToWaveStream($buffer)
 $s.Speak([string]$text)
 $s.SetOutputToNull()
 [Console]::Out.Write([Convert]::ToBase64String($buffer.ToArray()))
} finally {
 $s.Dispose()
 $buffer.Dispose()
}`
export async function speak(text: string, signal: AbortSignal) {
  if (process.platform !== 'win32') stop('UNSUPPORTED')
  const bin = join(process.env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const audio = await new Promise<string>((resolve, reject) => {
    const child = spawn(bin, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', program], {
      windowsHide: true,
      env: { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP },
      signal,
      timeout: 25000,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    let value = ''
    child.stdout.on('data', (chunk) => {
      value += chunk.toString('ascii')
      if (value.length > 4100000) child.kill()
    })
    child.on('error', reject)
    child.stdin.on('error', () => {})
    child.on('close', (code) => resolve(!code && value.startsWith('UklG') ? value : ''))
    child.stdin.end(Buffer.from(text).toString('base64'))
  })
  signal.throwIfAborted()
  if (!audio) stop('UNAVAILABLE', 'Install a Windows voice or use a shorter passage.')
  return { audio: 'data:audio/wav;base64,' + audio, format: 'wav', origin: 'Windows speech' }
}
