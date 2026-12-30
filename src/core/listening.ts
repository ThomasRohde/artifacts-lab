import { basename } from 'node:path'
import { listeningContracts } from '../contracts/listening'
import { stop } from '../contracts/errors'
import { audioFile } from '../shared/audio-file'
import type { MediaSession } from '../devices/media'
import {
  audioSegments,
  audioSource,
  driveId,
  driveName,
  exportAudio,
  renderAudio,
  resolveVolume,
} from './audio-transfer'
import type { Adapter, Environment, Request } from './adapter'
import type { FileHandles } from './handles'
import { opaque } from './meter'

const clock = (ms: number) =>
  [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')

export function listeningAdapter(env: Environment, files: FileHandles): Adapter {
  const player = new WeakMap<AbortSignal, { item: MediaSession; app: string; token: string }>()
  const exports = new Set<string>()
  const locks = new Set<string>()
  const previewing = new Set<string>()
  const picking = new Set<string>()
  const host = () =>
    env.hooks.media || stop('UNAVAILABLE', 'Open this app on Windows with media support installed.')
  function prior(r: Request) {
    const { caller: c, input: i } = r
    const saved = player.get(c.session || c.signal)
    if (
      !saved ||
      saved.app !== c.appId ||
      saved.token !== i.session ||
      saved.item.positionMs !== i.fromMs
    )
      stop('CHANGED', 'Read the current player again before moving it.')
    if (!saved.item.paused || !saved.item.canSeek || i.toMs >= saved.item.durationMs)
      stop('INVALID', 'Pause the matching item and check its playback range.')
    return saved.item
  }
  const sources = (r: Request) =>
    r.input.parts.map((x: Parameters<typeof audioSource>[2]) =>
      audioSource(files, r.caller.appId, x),
    ) as ReturnType<typeof audioSource>[]
  return {
    ids: listeningContracts.map((x) => x.id),
    name: 'Windows media',
    prepare: async (r) => {
      if (r.caller.target !== 'installed') stop('DENIED', 'Use the installed app for personal media.')
      if (r.contract.id === 'audio.export' && r.input.drive)
        r.volume = await resolveVolume(host(), r.caller.appId, r.input.drive, r.caller.signal)
    },
    plan: (r) => {
      const { contract: d, caller: c, input: i } = r
      switch (d.id) {
        case 'media.current':
          return { label: 'Windows player', detail: d.description, confirm: true }
        case 'media.seek': {
          const item = prior(r)
          return {
            label: 'Paused Windows player',
            detail: [
              item.title,
              item.artist,
              item.source,
              'Move from ' +
                clock(i.fromMs) +
                ' to ' +
                clock(i.toMs) +
                '. The player may save this position to your account.',
            ]
              .filter(Boolean)
              .join('\n'),
            resource: i.session,
            binding: opaque(i),
            write: true,
            confirm: true,
            once: true,
            noYolo: true,
          }
        }
        case 'files.removable':
          return { label: 'Removable drives', detail: d.description }
        case 'audio.pick':
          return { trustedPicker: true, once: true, noYolo: true, detail: d.description }
        case 'audio.preview': {
          const item = audioSource(files, c.appId, i as Parameters<typeof audioSource>[2])
          if (i.endMs - i.startMs > 120000) stop('LIMIT')
          return {
            label: basename(item.path),
            resource: item.handle,
            binding: item.stamp,
            detail:
              'Let this app listen to the selected recording in short sections. Always allow applies to this file only.\n' +
              item.path,
          }
        }
        case 'audio.export': {
          const segments = audioSegments(i.folder, i.parts, i.segmentSeconds)
          const items = sources(r)
          const destination = r.volume ? driveName(r.volume) : 'A folder you choose in Windows'
          return {
            label: 'Create ' + segments.length + ' MP3 ' + (segments.length === 1 ? 'track' : 'tracks'),
            resource: i.drive || 'picker',
            binding: opaque(
              i,
              items.map((x) => x.stamp),
            ),
            detail: [
              destination + '  /  ' + i.folder,
              'Create a new folder. No files will be overwritten.',
              ...(i.preferPauses ? ['Fit track breaks to nearby quiet moments.'] : []),
              ...items.map(
                (x) => basename(x.path) + '  ·  ' + clock(x.startMs) + ' to ' + clock(x.endMs),
              ),
            ].join('\n'),
            confirm: true,
            write: true,
            once: true,
            noYolo: true,
          }
        }
        default:
          return stop('UNSUPPORTED')
      }
    },
    execute: async (r) => {
      const { caller: c, input: i, contract: d } = r,
        { appId: app, signal } = c
      const media = host(),
        lifetime = c.session || signal
      switch (d.id) {
        case 'media.current': {
          player.delete(lifetime)
          const item = await media.current(signal)
          if (!item) return null
          signal.throwIfAborted()
          const token = opaque('player', app, c.windowId, item.id, item.positionMs)
          player.set(lifetime, { item, app, token })
          return { ...item, id: token }
        }
        case 'media.seek': {
          const item = prior(r)
          player.delete(lifetime)
          return media.seek(item, i.toMs, signal)
        }
        case 'files.removable':
          return (await media.volumes(signal)).map((d) => ({
            name: driveName(d),
            id: driveId(app, d),
            total: d.total,
            available: d.available,
            format: d.format,
            writable: d.writable,
          }))
        case 'audio.pick': {
          if (picking.has(app)) stop('LIMIT', 'Complete the open file selection first.')
          picking.add(app)
          try {
            const picked = await env.hooks.native(c, 'pickAudio', [])
            if (
              !Array.isArray(picked) ||
              picked.some((x) => typeof x !== 'string' || !audioFile(x)) ||
              picked.length > 100
            )
              stop('INVALID', 'Select up to 100 unprotected audio files.')
            const entries = []
            for (const path of new Set<string>(picked)) {
              signal.throwIfAborted()
              const selected = files.remember(app, path)
              const info = await media
                .info(path, signal)
                .catch(() => ({ title: '', author: '', album: '', number: 0, durationMs: 0 }))
              files.get(app, selected.id, false)
              const { id, name, bytes, modified } = selected
              entries.push({ id, name, bytes, modified, ...info, usable: info.durationMs > 0 })
            }
            return entries
          } finally {
            picking.delete(app)
          }
        }
        case 'audio.preview': {
          const item = audioSource(files, app, i as Parameters<typeof audioSource>[2])
          if (previewing.has(app)) stop('LIMIT', 'One audio excerpt at a time.')
          previewing.add(app)
          try {
            const { bytes } = await renderAudio(r, files, media, item, i.startMs, i.endMs)
            if (bytes.length > 2900000) stop('LIMIT', 'Preview a shorter section.')
            return bytes.toString('base64')
          } finally {
            previewing.delete(app)
          }
        }
        case 'audio.export': {
          const key = r.volume?.root || 'selection'
          if (exports.has(app) || locks.has(key))
            stop('LIMIT', 'Wait for the current transfer to finish.')
          exports.add(app)
          locks.add(key)
          try {
            return await exportAudio(r, files, media, sources(r))
          } finally {
            exports.delete(app)
            locks.delete(key)
          }
        }
        default:
          return stop('UNSUPPORTED')
      }
    },
  }
}
