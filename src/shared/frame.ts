import type { Manifest } from './project'
import type { Profile } from './profile'
import type { Approval, Choice } from './types'
export type WindowStyle = { color: string; symbolColor: string; height: number }
export type FrameState = {
  manifest: Manifest
  profile: Profile
  theme: string
  style: WindowStyle
  pick: boolean
  grants: number
  yolo: boolean
  approval?: Approval
  backdrop?: string
}
export type FrameCommand =
  | { kind: 'ready' | 'menu' | 'permissions' | 'stopYolo' | 'stopPick' }
  | { kind: 'answer'; id: string; choice: Choice }
export type FrameApi = {
  send: (command: FrameCommand) => void
  listen: (f: (s: FrameState) => void) => () => void
}
export const frameUrl = 'lab-shell://ui/frame.html'
