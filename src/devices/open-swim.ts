import type { Caller } from '../core/adapter'
import { stop } from '../contracts/errors'
import { bool, obj, one, int, count, s, many, maybe } from '../contracts/schema'
import type { DeviceDriver, DeviceOperation } from './driver'
import type { Radio, Endpoint } from './windows'
import { SwimProtocol, testedFirmware, type Song } from './open-swim-protocol'

const model = 'OpenSwim Pro by Shokz'
const service = '0000fef0-0000-1000-8000-00805f9b34fb'
type Session = {
  app: string
  window: number
  endpoint: string
  protocol: SwimProtocol
  firmware: string
  expiry?: NodeJS.Timeout
  stop: () => void
  songs?: Song[]
  readAt?: number
  libraryState?: string
}
export class OpenSwim implements DeviceDriver {
  readonly feature = 'audio.openSwimPro'
  readonly revision = '1'
  readonly operations: DeviceOperation[] = [
    {
      access: 'read',
      name: 'OpenSwim Pro · Library and playback',
      description:
        'Read the paired headset’s battery, source, track names, folders and playback changes while the app is open. This leaves your files and playback settings alone.',
      input: obj({ 'refresh?': bool }),
      output: obj({
        at: count,
        battery: maybe(int(0, 100)),
        batteryCode: count,
        volumeStep: count,
        eqCode: count,
        orderMode: count,
        firmware: s(128),
        controls: bool,
        source: one('mp3', 'bluetooth', 'unknown'),
        trackId: maybe(count),
        active: bool,
        recent: many(obj({ id: count, at: count }), 32),
        catalogueAt: maybe(count),
        total: count,
        ordered: bool,
        warning: s(200),
        songs: maybe(many(obj({ id: count, name: s(255), folder: s(1024) }), 8000)),
      }),
    },
    {
      access: 'command',
      name: 'OpenSwim Pro · Playback controls',
      description: 'Control playback on the paired headset.',
      input: obj({ action: one('mp3', 'bluetooth', 'pause') }),
      output: obj({ source: one('mp3', 'bluetooth'), changed: bool }),
      review: (input) =>
        input.action === 'mp3'
          ? 'Switch OpenSwim Pro to MP3 mode. Local audio may start immediately at the current volume.'
          : input.action === 'bluetooth'
            ? 'Stop local playback and switch OpenSwim Pro to Bluetooth.'
            : 'Pause local MP3 playback on OpenSwim Pro.',
    },
  ]
  private current?: Session
  private inUse = false
  private cancelAfter = false
  constructor(private radio: Radio) {}
  private async paired(signal: AbortSignal): Promise<Endpoint> {
    const rows = await this.radio.paired(model, signal)
    if (rows.length !== 1)
      stop(
        rows.length ? 'CONFLICT' : 'OFFLINE',
        rows.length
          ? 'Connect only one OpenSwim Pro at a time.'
          : 'Disconnect the charging cable, turn on OpenSwim Pro and connect it in Windows Bluetooth settings.',
      )
    return rows[0]
  }
  async identify(signal: AbortSignal) {
    return (await this.paired(signal)).id
  }
  stop(app?: string) {
    if (app && this.current?.app !== app) return
    if (this.inUse) this.cancelAfter = true
    else this.current?.stop()
  }
  private async session(id: string, c: Caller) {
    const was = this.current
    if (was && was.app === c.appId && was.window === c.windowId && was.endpoint === id) {
      clearTimeout(was.expiry)
      return was
    }
    was?.stop()
    const link = await this.radio.open(model, id, service, c.signal)
    const p = new SwimProtocol(link)
    const lifetime = c.session || c.signal
    try {
      const fw = await p.firmware()
      c.signal.throwIfAborted()
      const s: Session = {
        app: c.appId,
        window: c.windowId,
        endpoint: id,
        protocol: p,
        firmware: fw,
        stop: () => {
          clearTimeout(s.expiry)
          lifetime.removeEventListener('abort', cancel)
          link.close()
          if (this.current === s) this.current = undefined
        },
      }
      const cancel = () => {
        if (this.current === s) this.stop()
      }
      lifetime.addEventListener('abort', cancel, { once: true })
      this.current = s
      return s
    } catch (e) {
      link.close()
      throw e
    }
  }
  async run(id: string, operation: DeviceOperation, input: Record<string, unknown>, caller: Caller) {
    if (this.inUse) stop('LIMIT', 'Wait for the current headset request to finish.')
    this.inUse = true
    this.cancelAfter = false
    try {
      const endpoint = await this.paired(caller.signal)
      if (endpoint.id !== id) stop('CHANGED', 'A different headset is connected. Connect again.')
      const s = await this.session(id, caller),
        p = s.protocol
      caller.signal.throwIfAborted()
      if (operation.access === 'command') return await p.control(String(input.action), caller.signal)
      const batteryCode = await p.field(3),
        volumeStep = await p.field(7),
        eqCode = await p.field(8),
        orderMode = await p.field(0x1d)
      const info = await p.info()
      const supported = s.firmware === testedFirmware
      const state = JSON.stringify(info)
      let warning = ''
      if (!supported) warning = 'This firmware is unverified. Library transfers and controls are off.'
      else if (info.scanning || info.busy)
        warning = 'The headset is indexing or busy. Refresh when it finishes.'
      else if (!info.present && info.total)
        warning = 'The headset has not finished creating its music index.'
      else if (input.refresh || !s.songs || s.libraryState !== state) {
        s.songs = await p.library(info, caller.signal)
        s.readAt = Date.now()
        s.libraryState = state
      }
      const source = await p.source(),
        position = await p.position()
      caller.signal.throwIfAborted()
      const songs = warning ? null : s.songs
      return {
        at: Date.now(),
        battery: endpoint.battery,
        batteryCode,
        volumeStep,
        eqCode,
        orderMode,
        firmware: s.firmware,
        controls: supported && !info.busy && !info.scanning,
        source,
        trackId: position.id || null,
        active: source === 'mp3' && position.active,
        recent: source === 'mp3' ? position.recent : [],
        catalogueAt: songs ? s.readAt : null,
        songs,
        total: info.total,
        ordered: info.ordered,
        warning,
      }
    } catch (e) {
      this.cancelAfter = true
      throw e
    } finally {
      this.inUse = false
      const s = this.current
      if (s) {
        if (this.cancelAfter || caller.signal.aborted) s.stop()
        else s.expiry = setTimeout(s.stop, 12000)
      }
    }
  }
}
