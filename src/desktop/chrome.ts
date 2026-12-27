import type { WebContents } from 'electron'
import type { WindowStyle } from '../shared/frame'
export function chrome(theme: string, installed = false, rgb?: unknown): WindowStyle {
  const fallback = theme === 'dark' ? '#1b1c20' : '#faf9f6'
  const color = typeof rgb === 'string' && /^#[\da-f]{6}$/i.test(rgb) ? rgb : fallback
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18
  return { color, symbolColor: dark ? '#ffffff' : '#14161b', height: installed ? 40 : 64 }
}

// Read only a colour from a separate isolated world. Titles, menus and prompts
// always come from the trusted frame, never from a guest DOM fragment.
export async function surface(wc: WebContents) {
  if (wc.isDestroyed()) return
  return await wc
    .executeJavaScriptInIsolatedWorld(1020, [
      {
        code: `(()=>{
    const root=document.querySelector('#root > *')
    if(!root)return
    const hint=getComputedStyle(root).getPropertyValue('--lab-titlebar').trim()
    if(/^#[a-fA-F0-9]{6}$/.test(hint))return hint
    const top=root.querySelector('header,[role=banner]')
    const list=[...(top&&top.getBoundingClientRect().top<40?[top]:[]),...document.elementsFromPoint(10,4),root,document.body,document.documentElement]
    for(const node of list){
      const style=getComputedStyle(node)
      const m=style.backgroundColor.match(/^rgb\\((\\d+), (\\d+), (\\d+)\\)$/)
      if(m)return '#'+m.slice(1).map(v=>(+v).toString(16).padStart(2,'0')).join('')
    }
  })()`,
      },
    ])
    .catch(() => undefined)
}
export async function captureVisible(wc: WebContents, visible: () => boolean) {
  for (const ms of [0, 110, 220, 350]) {
    if (ms) await new Promise((r) => setTimeout(r, ms))
    if (wc.isDestroyed() || !visible()) return
    const image = await wc.capturePage().catch(() => undefined)
    if (image && !image.isEmpty() && !wc.isDestroyed() && visible()) return image
  }
  if (visible()) throw Error('The preview is still painting. Try the camera again.')
}
