import { useEffect, useState } from 'react'
import {
  ArchiveRestore,
  FileCheck2,
  ShieldCheck,
  Download,
  FileCode2,
  MessageSquare,
  Monitor,
  TriangleAlert,
} from 'lucide-react'
import { automaticPreview, privateUpdate, type MigrationPlan } from '../shared/migration'
import type { Project } from '../shared/types'
import { call, useLab, Spin, Art, date, Modal } from './common'
import './migration.css'

export function OpenUpgrade({ p }: { p: Project }) {
  const { s, pop, go } = useLab()
  const u = p.upgrade!
  const installed = p.installed!
  const [plan, setPlan] = useState<MigrationPlan>()
  const [issue, fail] = useState('')
  const [busy, working] = useState(false)
  const converted = p.manifest.sdkVersion === 2
  useEffect(() => {
    if (converted) return
    let live = true
    void call('migration', p.id)
      .then((result) => {
        if (live) setPlan(result)
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
    return () => {
      live = false
    }
  }, [p.id, u.source, converted])
  const ready = !issue && !!plan && privateUpdate(p, plan, s.policy.profile)
  const checking = !converted && !issue && !plan
  function status(): [string, string] {
    if (busy) return ['Testing the update…', 'Lab will open your app when the checks pass.']
    if (checking) return ['Checking the app…', 'Lab is checking what changed on this PC.']
    if (issue) return ['Update interrupted', 'Lab couldn’t finish the update. Check the app in Studio.']
    if (ready)
      return [
        'Ready to update',
        'Keep your data and settings. This update runs on your PC and needs no new permissions.',
      ]
    if (converted)
      return ['Review the preview', 'There’s an updated draft in Studio. Try it before you install it.']
    if (u.restored) return ['Earlier version restored', 'Review it in Studio when you’re ready.']
    if (s.policy.profile === 'Work')
      return ['Work review needed', 'Review the draft and its access under your Work policy.']
    if (plan?.review.some((line) => /\blab\.(usage|connections|mcp)\b/.test(line)))
      return [
        'Connection update needed',
        'This app uses an older connection. Open Studio to review the change or ask your agent for help.',
      ]
    if (plan?.review.length || plan?.checks.length)
      return [
        'Update needed',
        'Lab can’t safely make every change on its own. In Studio, you can review the changes or ask your agent for help.',
      ]
    return ['Review the update', 'Open Studio to check the draft and its access before installing.']
  }
  const [title, description] = status()
  function review() {
    go('Studio', p.id)
  }
  async function apply() {
    if (!ready || busy) return
    working(true)
    try {
      await call('updateAndOpen', { id: p.id, original: u.source, version: installed.version })
      pop()
    } catch (e) {
      fail((e as Error).message)
      working(false)
    }
  }
  return (
    <Modal
      title={'Open ' + installed.manifest.name}
      close={() => {
        if (!busy) pop()
      }}
    >
      <section className="form openUpgrade">
        <div className="updateIntro">
          <Art m={installed.manifest} size={56} />
          <div role="status">
            <b>{title}</b>
            <p>{description}</p>
          </div>
        </div>
        {issue && (
          <details>
            <summary>Technical details</summary>
            <pre className="log">{issue}</pre>
          </details>
        )}
        <div className="updateBackup">
          <ShieldCheck size={16} />
          Your original app and saved data are backed up.
        </div>
        <div className="actions">
          {ready && (
            <button className="link" disabled={busy} onClick={review}>
              Preview first
            </button>
          )}
          <button disabled={busy} onClick={() => pop()}>
            Later
          </button>
          {ready || busy ? (
            <button className="primary" disabled={busy} onClick={apply}>
              {busy ? (
                <>
                  <Spin />
                  Updating…
                </>
              ) : (
                'Update & open'
              )}
            </button>
          ) : (
            !checking && (
              <button className="primary" onClick={review}>
                Review in Studio
              </button>
            )
          )}
        </div>
      </section>
    </Modal>
  )
}

function protection(p: Project) {
  const u = p.upgrade!
  const details = [
    u.installed ? 'installed source' : 'source',
    u.draft && u.installed && u.draft !== u.installed.hash ? 'separate draft' : '',
    u.keys + ' saved ' + (u.keys === 1 ? 'value' : 'values'),
    u.previewKeys ? u.previewKeys + ' preview values' : '',
  ].filter(Boolean)
  return (
    <div className="preserved">
      <ShieldCheck size={18} />
      <div>
        <b>Original backed up</b>
        <span>
          {date(u.at)} · {details.join(' · ')}
        </span>
      </div>
    </div>
  )
}
export function Migration({ p, assist }: { p: Project; assist: (s: string) => void }) {
  const { pop, toast, s } = useLab(),
    u = p.upgrade!
  const [proposal, set] = useState<MigrationPlan>(),
    [issue, fail] = useState(''),
    [busy, working] = useState(false)
  useEffect(() => {
    let live = true
    void call('migration', p.id)
      .then(async (plan) => {
        if (!live) return
        set(plan)
        if (automaticPreview(p, plan, s.policy.profile)) {
          working(true)
          try {
            await call('prepareMigration', { id: p.id, original: u.source, automatic: true })
          } finally {
            if (live) working(false)
          }
        }
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
    return () => {
      live = false
    }
  }, [p.id, u.source])
  const blocked = !!(proposal?.checks.length || proposal?.review.length)
  const plan = proposal
  const pending = !!p.active || busy
  async function apply() {
    working(true)
    fail('')
    try {
      await call('prepareMigration', { id: p.id, original: u.source })
      toast('Review the converted app in preview. Your original is backed up.')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      working(false)
    }
  }
  function request() {
    const calls = new Set(
      (plan?.review || []).flatMap((line) => line.match(/\blab(?:\.[a-zA-Z0-9_]+)+/g) || []),
    )
    assist(
      [
        'Upgrade this app to Artifacts Lab SDK v2. Keep the existing features, saved data, storage keys, settings and data version.',
        calls.size ? 'Review ' + [...calls].slice(0, 8).join(', ') + '.' : '',
        'Ask before live reads or sensitive actions. Keep old schedules paused. Validate the update.',
      ]
        .filter(Boolean)
        .join(' '),
    )
  }
  return (
    <div className="migration" tabIndex={0} role="region" aria-label="Upgrade report">
      <div className="reportBody">
        <div className="mig-top">
          <Art m={p.manifest} size={48} />
          <div>
            <h2>Update {p.manifest.name}</h2>
            <p>Your original app and data are backed up. Try the update here before installing it.</p>
          </div>
        </div>
        {u.draft && u.installed && u.draft !== u.installed.hash && (
          <p>The conversion uses your latest draft. The installed source has also been kept.</p>
        )}
        <div className="mig-list">
          {!plan && !issue && (
            <span role="status">
              <Spin /> Checking the source on this PC…
            </span>
          )}
          {plan && (
            <>
              <h3>
                {blocked ? <TriangleAlert size={18} /> : <FileCheck2 size={18} />}
                {blocked ? 'Needs your review' : 'Ready to convert'}
              </h3>
              <p>
                {blocked
                  ? 'Some parts of this app need changes. Draft a request for your agent or edit the code yourself.'
                  : 'Start a separate preview with empty test data. Your saved data stays with the installed app.'}
              </p>
              <details className="reportDetails">
                <summary>Technical details</summary>
                {plan.review.length > 0 && (
                  <>
                    <h4>Calls to review</h4>
                    <ul>
                      {plan.review.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </>
                )}
                {plan.checks.length > 0 && (
                  <>
                    <h4>TypeScript checks</h4>
                    <pre>{plan.checks.join('\n\n')}</pre>
                  </>
                )}
                {plan.changes.length > 0 && (
                  <>
                    <h4>Automatic changes</h4>
                    <ul>
                      {plan.changes.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </>
                )}
                {(plan.counts.changes > plan.changes.length ||
                  plan.counts.review > plan.review.length) && (
                  <small>Showing the first changes. Review the full source before installing.</small>
                )}
                {!plan.changes.length && !blocked && (
                  <p>Update the manifest and check the existing source.</p>
                )}
              </details>
            </>
          )}
          {!!(u.grants || u.jobs || u.shares) && (
            <p>
              {u.grants ? 'Old permissions have been removed. ' : ''}
              {u.jobs ? 'Previous schedules remain paused. ' : ''}
              {u.shares ? 'Previous data shares are disconnected.' : ''}
            </p>
          )}
        </div>
        {issue && (
          <p className="errorText" role="alert">
            {issue}
          </p>
        )}
        <div className="mig-actions">
          {plan && !blocked && (
            <button className="primary" disabled={pending} onClick={apply}>
              {busy ? (
                <>
                  <Spin />
                  Preparing preview…
                </>
              ) : (
                <>
                  <Monitor />
                  Create 2.0 preview
                </>
              )}
            </button>
          )}
          {plan && (
            <button className="secondary" disabled={pending} onClick={() => pop('convert', p.id)}>
              <FileCode2 />
              Edit conversion
            </button>
          )}
          <button className={blocked ? 'primary' : 'secondary'} disabled={pending} onClick={request}>
            <MessageSquare />
            Draft a request
          </button>
        </div>
        <small>
          Drafting is local. Sending shares the source and recent project context with your selected
          agent. Check the account and billing first.
        </small>
        <button className="link" onClick={() => pop('original', p.id)}>
          View original and recovery options
        </button>
      </div>
    </div>
  )
}
export function Original({ p }: { p: Project }) {
  const { pop, go, toast, s } = useLab()
  const u = p.upgrade!
  const [error, warn] = useState(''),
    [busy, lock] = useState(false)
  const view = (hash: string) => pop('source', p.id, { version: hash })
  const changed = p.manifest.sdkVersion === 2
  return (
    <Modal title="Original and recovery">
      <section className="form">
        {protection(p)}
        <p>
          The original stays in this profile until you permanently delete the app. You can inspect its
          source without running it. Source exports exclude data, permissions and conversations.
        </p>
        <div className="mig-actions">
          <button className="secondary" onClick={() => view(u.source)}>
            <FileCode2 />
            Original source
          </button>
          {u.installed && u.installed.hash !== u.source && (
            <button className="secondary" onClick={() => view(u.installed!.hash)}>
              Installed v{u.installed.version}
            </button>
          )}
          {s.policy.localPackages && (
            <button
              className="secondary"
              onClick={async () => {
                if (await call('exportApp', { id: p.id, installed: false, original: true }))
                  toast('Original package exported.')
              }}
            >
              <Download />
              Export original
            </button>
          )}
        </div>
        {changed && (
          <div className="well">
            <b>Roll back this conversion</b>
            <p>
              Lab will save the current draft and installed data, restore the original source and values
              and return to upgrade review. The old app cannot run in 2.0. Permissions, shared views and
              schedules must be set up again.
            </p>
          </div>
        )}
        {error && (
          <p className="errorText" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button onClick={() => pop()}>Close</button>
          {changed && (
            <button
              className="secondary"
              disabled={busy || !!p.active}
              onClick={async () => {
                warn('')
                lock(true)
                try {
                  if (await call('recoverOriginal', p.id)) {
                    go('Studio', p.id)
                    toast('Original work restored. Review the conversion when ready.')
                  }
                } catch (e) {
                  warn((e as Error).message)
                } finally {
                  lock(false)
                }
              }}
            >
              <ArchiveRestore />
              Restore original…
            </button>
          )}
        </div>
      </section>
    </Modal>
  )
}
