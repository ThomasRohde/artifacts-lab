# Devices, recordings and player position

In a Personal app, start with the action the user wants. Let the host handle the device transport, file picks and permissions. Declare only the operations the app uses. See the [complete SDK](reference.md) for types, limits and recovery.

## Connect a headset

Pair in Windows, disconnect USB and power on. The first built-in driver is for OpenSwim Pro by Shokz. It uses the paired Classic Bluetooth service. Device discovery lists operations, even when the headset is offline.

```ts
const controls = (await lab.devices.list()).filter(d => d.feature === 'audio.openSwimPro')
const reader = controls.find(d => d.access === 'read')
if (!reader) throw Error('Check your Personal device settings and Lab version.')
const state = await lab.devices.read({ device: reader.id, input: { refresh: true } })
```

From a **Connect** button, request the initial read. For refreshes, use an empty input and `{ifGranted:true}` as the second argument. Wait until each request completes, pause while hidden, and stop on denial or disconnection. The host can reuse a short-lived session within the same app window. Use an explicit refresh after adding music. A saved read is scoped to the paired endpoint.

Check the operation’s output schema before using its result. The driver reports `source`, `firmware`, `controls`, `battery` (Windows percentage or null), raw device codes, `total`, `ordered`, `songs`, `trackId`, `active`, `recent` events and timestamps. Each song has an ID, name and folder. A missing catalogue can mean indexing, busy hardware or unsupported firmware. Show the warning. Test coverage for the library and controls is limited to firmware `SEALU_R_26_20260330`. Close competing controllers and reconnect if necessary.

A file ID can persist in Bluetooth mode after playback stops. Treat it as a last observation. There is no confirmed elapsed position within the track. Verify the complete folder and names after reindexing. A file index does not prove playback order. No code writes an order table or hidden system folder.

```ts
const control = controls.find(d => d.access === 'command')
if (control) {
  await lab.devices.command({ device: control.id, input: { action: 'pause' } })
}
```

Only send controls from an explicit user action. The supported choices are `pause` in MP3 mode, `bluetooth` and `mp3`. Switching to MP3 mode can start playback immediately. Show this before the button. Approving a read does not approve any command.

Under **Connections**, a trusted no-argument local reader may also be mapped as a device sensor. The owner must explicitly designate a local read-only tool. Changes to the tool or connector invalidate the mapping. Only enable trusted software. The read-only declaration comes from the connector. Ordinary custom actions still require individual review.

## Prepare a recording

Use a normal, unprotected MP3, M4B, M4A, AAC, FLAC or WAV file that you are entitled to copy and that Windows can decode. Windows editions without the media components may lack codecs. The file picker returns metadata and revocable handles. Keep handles inside the app and release unused ones. Files must remain available on this PC.

```ts
const [book] = await lab.audio.pick()
if (!book?.usable) return
const part = { handle: book.id, startMs: 0, endMs: Math.min(60000, book.durationMs) }
const mp3 = await lab.audio.preview(part)
const player = new Audio('data:audio/mpeg;base64,' + mp3)
await player.play()
```

A preview reads up to two minutes. Remembered access is scoped to the recording. Use `ifGranted` for subsequent excerpts. Start playback only after a click. Do not send recordings to a remote service.

```ts
const volumes = await lab.files.removable()
// Show names, capacity, free space and writability. Obtain a selection in the UI.
// Omit drive to ask the user to select a local folder through Windows.
const result = await lab.audio.export({
  folder: 'Morning swim',
  parts: [part],
  segmentSeconds: 30,
  preferPauses: true
}, {
  timeoutMs: 300000,
  onDelta: text => {
    const { completed, total } = JSON.parse(text)
    // Show completed / total.
  }
})
```

A drive ID applies to the app and the current mounted volume. A drive label cannot establish device ownership. Ask the user to confirm the destination. The host reviews the selection, opens only a new folder, verifies each completed write and reports the first unfinished part on interruption. Recheck the new folder if a device disconnects. Do not disconnect storage while writing. Eject safely before indexing.

Each ordered input range uses milliseconds from the start of its recording. The app can export up to two hours across 120 input ranges, 240 tracks and 30 to 1,800 seconds per planned track. A part ends at a recording boundary. Tiny tails can join the preceding track. For speech, `preferPauses` looks for quieter breaks within three seconds of a cut using a short local PCM sample. If the codec cannot supply the sample, it keeps the planned cut. Use the actual returned `part`, `name`, `startMs` and `endMs` to build a local resume map. Offer the start of the last matching file and let the listener check the passage. Never infer that a copy has been played.

## Review a position change

Pause the same edition in a Windows player that reports a timeline through [Windows media controls](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssession). Some players expose a chapter, a track or no timeline at all. Read from a user action and display the source, item, artist, time and length. Ask the listener to align the same passage before reusing a position.

```ts
const current = await lab.media.current()
if (current?.paused && current.canSeek && current.durationMs > 30000) {
  // After the user reviews the direction and time in your UI.
  const result = await lab.media.seek({
    session: current.id,
    fromMs: current.positionMs,
    toMs: 30000
  })
  // accepted means Windows accepted the request. verified means a local readback matched.
}
```

A seek requires one-time host approval. The check is tied to the app window, paused player metadata, duration and prior position. It never presses Play. The player itself may sync the new time to an account. Check the phone independently. Offer a manual time if the player is unavailable or the chapter has changed.

Live personal media and device access is unavailable in Work, Studio simulation and background tasks. The signed release pins the three Windows helper hashes inside the app archive. Guest apps have no raw Bluetooth socket, path, shell or account credentials.
