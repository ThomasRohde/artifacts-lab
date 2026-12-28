import { execFile } from 'node:child_process'
import { join, dirname } from 'node:path'
import { readFileSync, lstatSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { cleanEnv } from '../agents/process'
import { playerState } from '../contracts/listening'
import { validate } from '../contracts/schema'
import { CapabilityError, stop } from '../contracts/errors'
import { WindowsDevices, type Volume } from './windows'

export type MediaSession = {
  id: string
  title: string
  artist: string
  source: string
  positionMs: number
  durationMs: number
  paused: boolean
  canSeek: boolean
}
export type AudioInfo = {
  title: string
  author: string
  album: string
  number: number
  durationMs: number
}
export interface MediaHost {
  volumes(signal: AbortSignal): Promise<Volume[]>
  current(signal: AbortSignal): Promise<MediaSession | null>
  seek(
    item: MediaSession,
    target: number,
    signal: AbortSignal,
  ): Promise<{ accepted: boolean; verified: boolean }>
  info(path: string, signal: AbortSignal): Promise<AudioInfo>
  encode(
    source: string,
    path: string,
    start: number,
    end: number,
    signal: AbortSignal,
    radius?: number,
  ): Promise<number | void>
}
export function audioFile(path: string) {
  return /\.(mp3|wav|m4a|m4b|flac|aac)$/i.test(path)
}
export function nativeBinary(dir: string, resources: string, name: string) {
  const filename = join(resources, name)
  const expected = JSON.parse(readFileSync(join(dir, 'native.json'), 'utf8'))[name]
  if (
    lstatSync(filename).isSymbolicLink() ||
    !expected ||
    createHash('sha256').update(readFileSync(filename)).digest('hex') !== expected
  )
    stop('CHANGED', 'Repair the Windows installation to use native media.')
  return filename
}
const clean = (value: unknown) =>
  String(value || '')
    .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .slice(0, 250)
    .trim()
export class WindowsMedia implements MediaHost {
  constructor(private binary: (name: string) => string) {}
  volumes(signal: AbortSignal) {
    return new WindowsDevices(this.binary('LabDevices.exe')).volumes(signal)
  }
  private call(
    player: boolean,
    command: string,
    input: (string | number)[],
    signal: AbortSignal,
    timeout = 14000,
  ) {
    signal.throwIfAborted()
    const exe = this.binary(player ? 'LabPlayer.exe' : 'LabAudio.exe')
    if (input.some((s) => /[\r\n\u0000]/.test(String(s)))) stop('INVALID')
    return new Promise<any>((resolve, reject) => {
      const child = execFile(
        exe,
        [command],
        {
          cwd: dirname(exe),
          windowsHide: true,
          env: cleanEnv(),
          encoding: 'utf8',
          timeout,
          signal,
          maxBuffer: 64000,
        },
        (err, output) => {
          if (!err) {
            try {
              return resolve(JSON.parse(output))
            } catch {
              return reject(new CapabilityError('BAD_RESPONSE'))
            }
          }
          if (signal.aborted) return reject(signal.reason)
          if (player)
            return reject(
              command === 'seek' && err.code === 3
                ? new CapabilityError(
                    'CHANGED',
                    'The player or its position changed. Pause it and read the player again.',
                  )
                : new CapabilityError(
                    'UNAVAILABLE',
                    'The Windows player did not respond. Check its position before trying again.',
                  ),
            )
          reject(
            new CapabilityError(
              'UNSUPPORTED',
              'Windows could not read this recording. Choose a playable, unprotected audio file.',
            ),
          )
        },
      )
      child.stdin?.on('error', () => {})
      child.stdin?.end(input.join('\n') + '\n', 'utf8')
    })
  }
  async current(signal: AbortSignal) {
    const value = await this.call(true, 'current', [], signal)
    if (value === null) return null
    validate(playerState, value, 'Windows media')
    return value as MediaSession
  }
  async seek(item: MediaSession, target: number, signal: AbortSignal) {
    const r = await this.call(true, 'seek', [item.id, item.positionMs, target], signal)
    if (typeof r?.accepted !== 'boolean' || typeof r?.verified !== 'boolean') stop('BAD_RESPONSE')
    return { accepted: r.accepted as boolean, verified: r.verified as boolean }
  }
  async info(path: string, signal: AbortSignal): Promise<AudioInfo> {
    if (!audioFile(path)) stop('INVALID')
    const r = await this.call(false, 'info', [path], signal)
    return {
      title: clean(r.title),
      author: clean(r.author),
      album: clean(r.album),
      number: Number.isSafeInteger(r.number) && r.number > 0 ? r.number : 0,
      durationMs: Number.isSafeInteger(r.durationMs) && r.durationMs > 0 ? r.durationMs : 0,
    }
  }
  async encode(
    source: string,
    path: string,
    start: number,
    end: number,
    signal: AbortSignal,
    radius = 0,
  ) {
    if (!audioFile(source) || !path.endsWith('.mp3')) stop('INVALID')
    const cut = await this.call(false, 'encode', [source, path, start, end, radius], signal, 90000)
    if (!Number.isSafeInteger(cut) || cut <= start || Math.abs(cut - end) > radius) stop('FAILED')
    return cut as number
  }
}
