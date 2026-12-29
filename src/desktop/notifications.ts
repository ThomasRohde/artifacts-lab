import { app, Notification, type Tray } from 'electron'
import type { Profile } from '../shared/profile'
import type { Withdraw } from '../core/notices'
import { ownsToastRegistration } from './registration'

export type Notify = (
  title: string,
  body: string,
  click?: () => void,
  attention?: boolean,
) => void | Withdraw

export function notifier(tray: Tray, profile: Profile, testing: boolean, npm = false): Notify {
  // Even isSupported() and the constructor can register the executable in Start.
  // Intercept before either call. The event stays in the test main process.
  if (testing)
    return (title, body, click, attention) => {
      if (attention) {
        const notice = { title, body, click }
        app.emit('lab:test-attention', notice)
        return () => {
          app.emit('lab:test-withdraw', notice)
        }
      }
      app.emit('lab:test-notification', { title, body })
    }

  // A tray balloon has no click identifier. Don't replace its callback with
  // another request while Windows can still report clicks for this one.
  let balloon: { click?: () => void } | undefined
  tray.on('balloon-click', () => {
    const current = balloon
    balloon = undefined
    current?.click?.()
  })
  tray.on('balloon-closed', () => {
    balloon = undefined
  })
  return (title, body, click, attention) => {
    if (!npm && profile === 'Personal' && ownsToastRegistration() && Notification.isSupported()) {
      const notice = new Notification({ title, body })
      if (click) notice.on('click', click)
      notice.show()
      return () => {
        notice.close()
      }
    }
    if (balloon) {
      if (!attention) throw Error('A Windows notification is already visible. Try again shortly.')
      return
    }
    const current = (balloon = { click })
    tray.displayBalloon({ title, content: body, respectQuietTime: true })
    return () => {
      if (balloon === current) {
        current.click = undefined
        tray.removeBalloon()
      }
    }
  }
}
