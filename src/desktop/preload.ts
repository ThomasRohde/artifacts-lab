import { contextBridge, ipcRenderer } from 'electron'
import type { Shell } from '../shared/types'
const api: Shell = {
  call: async (key, value) => {
    const r = await ipcRenderer.invoke('lab:shell', key, value)
    if (r.error) throw Error(r.error)
    return r.value
  },
  on: (fn) => {
    const listener = (_: unknown, event: Parameters<typeof fn>[0]) => fn(event)
    ipcRenderer.on('lab:event', listener)
    return () => ipcRenderer.removeListener('lab:event', listener)
  },
}
import { frameUrl, type FrameApi, type FrameState } from '../shared/frame'
if (location.href === frameUrl) {
  const frame: FrameApi = {
    send: (command) => ipcRenderer.send('lab:frame-action', command),
    listen: (fn) => {
      const listener = (_: unknown, s: FrameState) => fn(s)
      ipcRenderer.on('lab:frame', listener)
      return () => ipcRenderer.off('lab:frame', listener)
    },
  }
  contextBridge.exposeInMainWorld('frame', frame)
} else contextBridge.exposeInMainWorld('desktop', api)
