import { useState } from 'react'
import { FolderOpen, LockKeyhole, ShieldCheck } from 'lucide-react'
import type { Switch } from '../shared/profile'
import { defaults, type Project, type Retention } from '../shared/types'
import { everyday } from '../shared/capabilities'
import { call, useLab } from './common'

const groups: [string, [Switch, string, string][]][] = [
  [
    'Windows & connections',
    [
      [
        'codexUsage',
        'Codex usage',
        'Read limits and reset times. Token history asks separately. No messages or keys.',
      ],
      [
        'publicData',
        'Public websites',
        'Approve public text and data per site. Apps never receive browser cookies.',
      ],
      [
        'externalAI',
        'Runtime AI',
        'Let approved apps send requests to the selected model. Separate from Studio.',
      ],
      [
        'serviceAccess',
        'Service accounts',
        'Allow reviewed access to connected calendars, mail, tasks and repositories.',
      ],
      ['device', 'Devices', 'Read PC vitals and review access to paired devices and media players.'],
      [
        'nativeFiles',
        'Files and media',
        'Choose documents or audio, preview files and review exports to removable drives.',
      ],
      ['clipboard', 'Clipboard', 'Copy text. Reading the clipboard requires approval.'],
      [
        'background',
        'Background refresh',
        'Let approved jobs run in the tray. Turning this off pauses them.',
      ],
      ['sharing', 'Sharing between apps', 'Allow only the data and access you choose.'],
    ],
  ],
  [
    'Studio & integrations',
    [
      ['handover', 'Agent handovers', 'Let you switch after reviewing the context.'],
      [
        'attachments',
        'Attachments & screenshots',
        'Attach files and capture previews. Disabling hides saved images.',
      ],
      ['localPackages', 'Local packages', 'Import and export app source files.'],
      [
        'codexTools',
        'Connections from Codex',
        'Discover supported read-only tools. Each app asks before first use.',
      ],
      [
        'customMcp',
        'Custom MCP servers',
        'Allow trusted local programs to connect. Turning this off stops them.',
      ],
      [
        'yolo',
        'Offer YOLO mode',
        'Make it available in individual windows. This switch never activates it.',
      ],
    ],
  ],
]
function Rule({ item: [key, title, hint] }: { item: [Switch, string, string] }) {
  const { s, refresh } = useLab(),
    [waiting, busy] = useState(false)
  const enabled = s.policy[key]
  const locked = s.policy.profile === 'Work'
  const change = async () => {
    busy(true)
    try {
      await call('policy', { key, enabled: !enabled })
      await refresh()
    } finally {
      busy(false)
    }
  }
  return (
    <div className="accessRule">
      <div>
        <b>{title}</b>
        <small id={'hint-' + key}>
          {locked && key === 'background'
            ? 'Jobs can continue while the local server is running.'
            : hint}
        </small>
      </div>
      {locked ? (
        <span className="managedValue">
          <LockKeyhole size={13} />
          {enabled ? 'Allowed' : 'Off'}
        </span>
      ) : (
        <button
          className="accessSwitch"
          disabled={waiting}
          role="switch"
          aria-label={title}
          aria-checked={enabled}
          aria-describedby={'hint-' + key}
          onClick={change}
        >
          <span />
        </button>
      )}
    </div>
  )
}
export function LocalSettings() {
  const { s, refresh, go } = useLab()
  const policy = s.policy,
    locked = policy.profile === 'Work'
  const values = locked ? (policy.retention ?? defaults) : s.settings.retention || defaults
  function retention(key: keyof Retention, title: string, options: number[]) {
    return (
      <label className="row">
        <b>{title}</b>
        {locked ? (
          <span className="managedValue">
            <LockKeyhole size={13} />
            {values[key]} days
          </span>
        ) : (
          <select
            aria-label={title}
            value={values[key]}
            onChange={async (e) => {
              await call('retention', { ...values, [key]: Number(e.target.value) })
              await refresh()
            }}
          >
            {options.map((n) => (
              <option value={n} key={n}>
                {n} days
              </option>
            ))}
          </select>
        )}
      </label>
    )
  }
  return (
    <>
      <section className="group appAccess">
        <div className="spread">
          <h2>App access</h2>
          <button className="link" onClick={() => go('Connections', undefined, 'permissionsList')}>
            Review app permissions
          </button>
        </div>
        {locked ? (
          <p>Review what each app can access. New apps ask before using sensitive features.</p>
        ) : (
          <div className="accessDefault">
            <ShieldCheck size={23} />
            <Rule
              item={[
                'everyday',
                'Everyday access',
                'Apps you build and install can use file pickers, copy text, show notifications and refresh built-in readings you connect. Imported apps ask first.',
              ]}
            />
          </div>
        )}
        {!locked && (
          <p>
            Sensitive actions ask first. You can allow an action once or remember it for one app.
            Previews never inherit these permissions.
          </p>
        )}
        {groups.map(([name, items]) => (
          <div key={name}>
            <h3>{locked && name === 'Windows & connections' ? 'Connections' : name}</h3>
            <div className="rules">
              {items
                .filter(
                  ([key]) =>
                    !locked ||
                    policy[key] ||
                    (policy.managed &&
                      ['background', 'attachments', 'sharing', 'localPackages'].includes(key)),
                )
                .map((row) => (
                  <Rule key={row[0]} item={row} />
                ))}
            </div>
          </div>
        ))}
      </section>
      <section className="group localPolicy">
        <h2>{locked ? 'Local data' : 'Local data & policy'}</h2>
        <div className="row">
          <div className="grow">
            <b>{locked ? 'Library' : policy.profile} folder</b>
            <small>{policy.storage}</small>
          </div>
          {!locked && (
            <button className="secondary" onClick={() => call('dataFolder', null)}>
              <FolderOpen />
              Open folder
            </button>
          )}
        </div>
        {retention('historyDays', 'Automatic checkpoints and backups', [30, 60, 90, 365])}
        {retention('previewDays', 'Unused preview data', [7, 14, 30, 90])}
        <p>
          Cleanup runs on launch. Your current data, manual saves and previous installed version are
          kept.
        </p>
        <div className="row">
          <div>
            <b>Lab telemetry</b>
            <small>The Lab sends no usage analytics. External services have their own policies.</small>
          </div>
          <span className="managedValue">
            <LockKeyhole size={13} />
            Off
          </span>
        </div>
      </section>
    </>
  )
}
export function AppAccess({ p }: { p: Project }) {
  const { s, refresh } = useLab()
  if (s.policy.profile === 'Work' || !p.installed) return null
  const mode = p.access || 'default'
  return (
    <div className="well">
      <label>
        App access
        <select
          aria-label="App access"
          value={mode}
          disabled={!s.policy.everyday}
          onChange={async (e) => {
            await call('access', { id: p.id, mode: e.target.value as 'default' | 'everyday' | 'ask' })
            await refresh()
          }}
        >
          <option value="default">
            Use default · {p.origin === 'studio' ? 'Built here' : 'Imported'}
          </option>
          <option value="everyday">Everyday access</option>
          <option value="ask">Ask first</option>
        </select>
      </label>
      <p>
        {!s.policy.everyday
          ? 'Everyday access is off in Personal settings.'
          : everyday(p, s.policy)
            ? 'Everyday actions run directly. Sensitive actions ask first.'
            : 'Ask before new actions. Saved permissions stay in effect until revoked.'}
      </p>
    </div>
  )
}
