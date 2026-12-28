import { define as cap, type Options } from './definition'
import { obj, empty, id, int, count, s, bool, many, maybe } from './schema'

export const playerState = obj({
  id,
  source: s(220),
  title: s(220),
  artist: s(220),
  paused: bool,
  canSeek: bool,
  positionMs: count,
  durationMs: count,
})
const part = obj({ handle: id, startMs: count, endMs: count })
const clip = { handle: 'sample-recording', startMs: 0, endMs: 30000 }
const audio: Options = {
  personal: true,
  policy: 'nativeFiles',
  access: 'review',
  implementations: ['Windows audio'],
  scope: 'Selected recordings',
}
const player: Options = {
  personal: true,
  policy: 'device',
  access: 'review',
  implementations: ['Windows media session'],
  scope: 'Current Windows player',
}
const sample = {
  id: 'sample-session',
  source: 'Music',
  title: 'At the lake',
  artist: 'North',
  positionMs: 20000,
  durationMs: 600000,
  paused: true,
  canSeek: true,
}

export const listeningContracts = [
  cap(
    'media.current',
    'Read the current player',
    'Read the title, artist, playback position and duration reported by the current Windows media player. Pause the item first for an accurate position.',
    empty,
    maybe(playerState),
    {},
    { ...player, fixture: sample },
  ),
  cap(
    'media.seek',
    'Move a paused player',
    'Seek the same paused Windows item. The player may sync changes to its own account. Verification refers only to the local player.',
    obj({ session: id, fromMs: count, toMs: count }),
    obj({ accepted: bool, verified: bool }),
    { session: sample.id, fromMs: 20000, toMs: 30000 },
    {
      ...player,
      effect: 'external',
      offline: true,
      limits: 'Confirm the exact player, item and position. Never retries or starts playback.',
      fixture: { accepted: true, verified: true },
    },
  ),
  cap(
    'audio.pick',
    'Choose audio files',
    'Select up to 100 local audio files. Read metadata and duration using Windows. Encrypted or unsupported formats cannot be prepared.',
    empty,
    many(
      obj({
        id,
        name: s(255),
        title: s(250),
        author: s(250),
        album: s(250),
        durationMs: count,
        number: count,
        bytes: count,
        modified: count,
        usable: bool,
      }),
      100,
    ),
    {},
    {
      ...audio,
      access: 'choose',
      fixture: [
        {
          id: clip.handle,
          name: 'Lake.mp3',
          title: sample.title,
          author: 'North',
          album: 'Places',
          durationMs: 600000,
          number: 1,
          bytes: 9631000,
          modified: 0,
          usable: true,
        },
      ],
    },
  ),
  cap(
    'audio.preview',
    'Listen to a recording',
    'Read up to two minutes as base64 MP3 from one selected recording. Times are milliseconds in the original file. Choose Always allow for continuous listening.',
    part,
    s(4000000),
    clip,
    { ...audio, limits: 'One approved recording. Up to 120 seconds per request.', fixture: '' },
  ),
  cap(
    'files.removable',
    'Check removable storage',
    'Find mounted removable drives, available space and format. No files are listed.',
    empty,
    many(obj({ id, name: s(160), format: s(32), writable: bool, available: count, total: count }), 26),
    {},
    {
      ...audio,
      scope: 'Removable drives',
      access: 'everyday',
      implementations: ['Windows'],
      fixture: [
        {
          id: 'sample-drive',
          name: 'Player (D:)',
          format: 'FAT32',
          writable: true,
          available: 12000000000,
          total: 32000000000,
        },
      ],
    },
  ),
  cap(
    'audio.export',
    'Prepare audio for a player',
    'Export numbered MP3 tracks to a new folder. Choose a removable drive by its current identifier or omit it to pick a local folder. Existing files are never replaced. Set preferPauses for speech to move cuts up to three seconds toward nearby silence. Use the returned time ranges for resume.',
    obj({
      'drive?': id,
      folder: s(64, 1),
      parts: many(part, 120, 1),
      'segmentSeconds?': int(30, 1800),
      'preferPauses?': bool,
    }),
    obj({
      folder: s(64),
      destination: s(160),
      verified: bool,
      files: many(
        obj({ name: s(128), part: int(0, 119), startMs: count, endMs: count, bytes: count }),
        240,
      ),
    }),
    { folder: 'Lake', parts: [clip], segmentSeconds: 60 },
    {
      ...audio,
      access: 'review',
      effect: 'external',
      offline: true,
      stream: true,
      limits:
        'Up to two hours, 120 input ranges, 240 files. Rechecks destination and source identity, flushes and verifies each file.',
      fixture: {
        folder: 'Lake',
        destination: 'Player (D:)',
        verified: true,
        files: [{ name: '001 Lake.mp3', part: 0, startMs: 0, endMs: 30000, bytes: 480000 }],
      },
    },
  ),
]
