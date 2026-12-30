import { useSyncExternalStore, useState } from 'react'
import { Download, ExternalLink } from 'lucide-react'
import { call, useLab } from './common'

export function BrowserInstall({ compact = false }: { compact?: boolean }) {
  const { toast, s } = useLab()
  const [permission, setPermission] = useState(() => window.Notification?.permission)
  const [busy, setBusy] = useState(false)
  const alerts = !!s.settings.browserAlerts && permission === 'granted'
  async function toggleAlerts() {
    setBusy(true)
    try {
      if (!alerts) {
        const response = await Notification.requestPermission()
        setPermission(response)
        if (response !== 'granted') return
      }
      await call('settings', { browserAlerts: !alerts })
    } finally {
      setBusy(false)
    }
  }
  const app = window.desktop.browser!
  const { install, guide, linked } = useSyncExternalStore(app.onChange, app.snapshot)
  const ready = install === 'available' || install === 'prompting'
  const installed = install === 'standalone' || install === 'installed'
  const button = ready && (
    <button
      className="secondary installLab"
      disabled={install === 'prompting'}
      onClick={() =>
        app.install().catch(() => toast('Open your browser menu to install Artifacts Lab.'))
      }
      title="Open Artifacts Lab in its own window from Start"
      aria-label="Install Lab"
    >
      <Download size={15} />
      <span>Install Lab</span>
    </button>
  )
  if (compact) return button
  return (
    <section className="group browserInstall">
      <h2>{installed ? 'Installed browser app' : 'Lab in its own window'}</h2>
      <div className="row">
        <div className="grow">
          <b>{installed ? 'Open Artifacts Lab (Browser) from Start' : 'Add Artifacts Lab to Start'}</b>
          <small>
            Keep the Lab terminal running. After a restart, run <code>npx artifacts-lab</code> to
            reconnect.
          </small>
          {installed && linked && (
            <small>This window can reopen while your browser session is active.</small>
          )}
          {!installed && !ready && (
            <small>
              Look for Install Artifacts Lab (Browser) in the address bar or the Chrome or Edge menu.
              Already installed? Open it from Start.
            </small>
          )}
        </div>
        {button}
      </div>
      {install === 'standalone' && permission && guide === 'ready' && (
        <label className="row">
          <div className="grow">
            <b>Notify me when Lab needs attention</b>
            <small>
              {permission === 'denied'
                ? 'Notifications are blocked in this browser’s site settings.'
                : 'Show a count when this window is in the background. Names and messages stay private.'}
            </small>
          </div>
          <input
            type="checkbox"
            checked={alerts}
            disabled={busy || permission === 'denied'}
            onChange={toggleAlerts}
          />
        </label>
      )}
      <div className="row">
        <div className="grow">
          <b>Offline guide</b>
          <small>
            {guide === 'ready'
              ? 'Narrated lessons are available even when Lab is stopped. Your apps and files stay on this PC.'
              : guide === 'preparing'
                ? 'Preparing lessons for offline use…'
                : 'Offline storage is unavailable in this browser. You can still use the guide while Lab is running.'}
          </small>
        </div>
        <button className="secondary" onClick={() => call('guide', null)}>
          Open guide <ExternalLink size={14} />
        </button>
      </div>
    </section>
  )
}
