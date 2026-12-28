import { app, Notification, type Tray } from 'electron'
import type { Profile } from '../shared/profile'
import { ownsToastRegistration } from './registration'

export type Notify = (title: string, body: string, click?: () => void) => void

export function notifier(tray: Tray, profile: Profile, testing: boolean): Notify {
  // Even isSupported() and the constructor can register the executable in Start.
  // Intercept before either call. The event stays in the test main process.
  if (testing)
    return (title, body) => {
      app.emit('lab:test-notification', { title, body })
    }

  // Only the installed Personal host owns the product-name toast shortcut.
  // Other hosts can notify through their existing, profile-specific tray icon.
  let onBalloonClick: (() => void) | undefined
  tray.on('balloon-click', () => {
    const click = onBalloonClick
    onBalloonClick = undefined
    click?.()
  })
  tray.on('balloon-closed', () => {
    onBalloonClick = undefined
  })
  return (title, body, click) => {
    if (profile === 'Personal' && ownsToastRegistration() && Notification.isSupported()) {
      const notice = new Notification({ title, body })
      if (click) notice.on('click', click)
      notice.show()
      return
    }
    onBalloonClick = click
    tray.displayBalloon({ title, content: body, respectQuietTime: true })
  }
}
