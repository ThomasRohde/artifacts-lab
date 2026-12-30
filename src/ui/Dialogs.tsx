import { PcInstall, hasPc } from './PcAccess'
import { nativeName } from '../contracts/pc'
import { ExampleShelf, Trial, ServiceReview } from './Gateway'
import { Original, OpenUpgrade } from './Migration'
import { scenarios } from '../contracts/basics'
import { InstallDisclosure } from './Published'
import { useEffect, useState } from 'react'
import { Permission } from './Permission'
import { everyday } from '../shared/capabilities'
import type { Choice } from '../shared/types'
import {
  Check,
  Trash2,
  Play,
  Settings2,
  History as Clock,
  ShieldCheck,
  Pin,
  PinOff,
  Folder,
  FileCode2,
  Download,
  PencilLine,
  Archive,
  SquareArrowOutUpRight,
  Plus,
  UserRound,
  BriefcaseBusiness,
  ArrowRightLeft,
  ZoomIn,
  ZoomOut,
  Camera,
  RotateCcw,
} from 'lucide-react'
import type { Project, StudioData, Version, Approval, Media } from '../shared/types'
import { names } from '../shared/agent'
import {
  Art,
  call,
  date,
  display,
  Glyph,
  Modal,
  Route,
  RuntimePicker,
  Spin,
  useLab,
  useMedia,
} from './common'
import { Permissions } from './Manage'
function useData(id: string) {
  const { s } = useLab(),
    [d, set] = useState<StudioData>()
  useEffect(() => {
    let mounted = true
    void call('studio', { id, limit: 20 }).then((d) => {
      if (mounted) set(d)
    })
    return () => {
      mounted = false
    }
  }, [id, s])
  return d
}
export function Handover({ p }: { p: Project }) {
  const { s } = useLab(),
    next = p.handover!,
    data = useData(p.id)
  const [summary, edit] = useState<string>()
  const turns =
    data?.messages.filter((m) => m.stage === 'complete' || m.stage === 'handover').slice(-3) || []
  const last = data?.messages.at(-1)
  const value =
    summary ??
    [
      'Goal\n' +
        ((!p.sessionId || p.sessionId === p.id ? p.goal : '') || p.manifest.description).slice(0, 2000),
      'Decisions\n' +
        (turns.map((m) => m.response.slice(0, 800)).join('\n') || 'No completed turns yet.'),
      'Current state\n' +
        p.manifest.name +
        ' · ' +
        (p.draftHash ? 'Current draft ' + p.draftHash.slice(0, 10) : 'No build yet') +
        ' · ' +
        (p.installed ? 'Installed v' + p.installed.version : 'Not installed'),
      'Unfinished work\n' +
        (p.failed ||
          (['failure', 'stopped'].includes(last?.stage || '')
            ? last?.request.text.slice(0, 1500)
            : '') ||
          'Continue from the next request.'),
    ].join('\n\n')
  const files = p.queue.flatMap((i) => i.media.map((m) => m.name))
  const close = () => void call('handover', { id: p.id, session: p.sessionId, cancel: true })
  return (
    <Modal title="Review handover" close={close}>
      <section className="form">
        <div className="line">
          <b>{names[p.settings.provider]}</b>
          <ArrowRightLeft size={16} />
          <b>{names[next.provider]}</b>
        </div>
        <Route r={next} />
        <p>
          The new session receives this summary and your current draft on its first request. Earlier
          messages and images stay in {s.policy.profile}.
        </p>
        <textarea
          aria-label="Handover summary"
          rows={10}
          value={value}
          onChange={(e) => edit(e.target.value)}
        />
        <div className="well">
          <b>
            {p.queue.length} queued · {files.length} attachments
          </b>
          <p>
            {p.queue.length
              ? 'These prompts and any selections transfer to the route above. ' +
                (p.paused ? 'The queue stays paused.' : 'Sending starts after confirmation.')
              : 'Unsent text and attachments remain in your composer.'}
          </p>
          {!!files.length && <p>{files.join(', ')}</p>}
          {p.queue.map((q, i) => (
            <small key={q.id}>
              {i + 1}. {q.text}
            </small>
          ))}
        </div>
        <div className="actions">
          <button onClick={close}>Stay here</button>
          <button
            className="primary"
            disabled={!data || !value.trim()}
            onClick={() => call('handover', { id: p.id, session: p.sessionId, summary: value })}
          >
            Confirm handover
          </button>
        </div>
      </section>
    </Modal>
  )
}
export function Approve({ a }: { a: Approval }) {
  const { s, pop, panel } = useLab(),
    app = s.projects.find((p) => p.id === a.appId)
  async function answer(choice: Choice) {
    await call('respond', { id: a.id, choice })
    if (panel?.name === 'approval') pop()
  }
  return (
    <Permission
      key={a.id}
      a={a}
      manifest={app?.installed?.manifest || app?.manifest}
      profile={s.policy.profile}
      answer={answer}
    />
  )
}
function AppMenu({ p }: { p: Project }) {
  const { go, s, pop, toast } = useLab(),
    id = p.id
  const exp = async (installed: boolean) => {
    if (await call('exportApp', { id, installed })) {
      pop()
      toast('App source exported. No conversations, keys or private data included.')
    }
  }
  return (
    <Modal title={display(p).name}>
      <section>
        <div className="menuIntro">
          <Art m={display(p)} size={58} />
          <div>
            <p>{display(p).description}</p>
            <small>
              {p.installed ? 'Installed v' + p.installed.version : 'Studio draft'} · {s.policy.profile}
            </small>
          </div>
        </div>
        <div className="menuList">
          {p.upgrade && (
            <button onClick={() => pop('original', id)}>
              <Archive />
              Original and recovery
            </button>
          )}
          {p.installed && (
            <button
              onClick={() => {
                pop()
                void call('launch', id)
              }}
            >
              <Play />
              Open app
            </button>
          )}
          <button aria-label="Edit in Studio" onClick={() => go('Studio', id)}>
            <PencilLine />
            Edit in Studio<kbd>Ctrl E</kbd>
          </button>
          {p.installed?.manifest.gateway && (
            <button onClick={() => go('Connections', id, 'gateway')}>
              <ArrowRightLeft />
              Gateway access
            </button>
          )}
          {p.manifest.gateway && (
            <button onClick={() => pop('trial', id)}>
              <Play />
              Test service
            </button>
          )}
          {p.installed && (
            <button
              onClick={() => {
                pop()
                void call('pin', id)
              }}
            >
              {p.pinned ? <PinOff /> : <Pin />}
              {p.pinned ? 'Unpin from favourites' : 'Pin to favourites'}
            </button>
          )}
          <button onClick={() => pop('permissions', id)}>
            <ShieldCheck />
            Permissions
          </button>
          <button onClick={() => pop('appSettings', id)}>
            <Settings2 />
            App settings
          </button>
          <button onClick={() => pop('history', id)}>
            <Clock />
            Version history
          </button>
          <button onClick={() => go('Studio', id, 'source')}>
            <FileCode2 />
            Source files
          </button>
          {s.policy.localPackages && p.draftHash && (
            <button onClick={() => exp(false)}>
              <Download />
              Export draft
            </button>
          )}
          {s.policy.localPackages && p.installed && p.draftHash !== p.installed.hash && (
            <button onClick={() => exp(true)}>
              <Download />
              Export installed version
            </button>
          )}
          <button className="errorText" onClick={() => pop('remove', id)}>
            <Trash2 />
            Remove…
          </button>
        </div>
      </section>
    </Modal>
  )
}
import { compatibility } from '../shared/compatibility'
function Install({ p }: { p: Project }) {
  const { s, pop, toast } = useLab()
  const review = compatibility(p.manifest, s.capabilities)
  const upgrade = !!p.upgrade && !p.upgrade.accepted
  const [reviewed, accept] = useState('')
  const [desktop, toggle] = useState(p.desktop ?? s.settings.desktop),
    [saving, busy] = useState(false)
  return (
    <Modal title={upgrade ? 'Review the SDK v2 upgrade' : p.installed ? 'Update app' : 'Install app'}>
      <section className="form">
        <div className="menuIntro">
          <Art m={p.manifest} size={62} />
          <div>
            <h3>{p.manifest.name}</h3>
            <p>{p.manifest.description}</p>
          </div>
        </div>
        <p>
          {s.build === 'Work'
            ? 'Launch in a new tab from the Work Library.'
            : 'Launch independently from Windows Start or the Library.'}{' '}
          {p.installed
            ? 'Your previous version will be backed up.'
            : 'The installed app starts with private storage. Preview data stays in Studio.'}
        </p>
        <div className="well">
          <b>{everyday(p, s.policy) ? 'Everyday actions' : 'Ask first'}</b>
          <p>
            {everyday(p, s.policy)
              ? 'This app can open file pickers, copy text, show notifications and refresh built-in readings you connect. Sensitive actions ask first.'
              : 'Sensitive actions and new connections need permission. Choose how this app works in Permissions.'}
          </p>
        </div>
        {upgrade && (
          <div className="well">
            <b>Preserve the original and start with fresh permissions</b>
            <p>
              {p.installed
                ? 'The converted app will have access to its ' +
                  p.upgrade!.keys +
                  ' original saved values. Review its source and permissions first.'
                : 'The original package stays available in Version history.'}{' '}
              Old permissions and background jobs stay off. You can roll back to upgrade review.
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={!!reviewed && reviewed === p.draftHash}
                onChange={(e) => accept(e.target.checked ? p.draftHash || '' : '')}
              />
              I tried this preview and want to install this version.
            </label>
          </div>
        )}
        {!!review.rows.length && (
          <details className="well" open={!review.installable}>
            <summary>
              {review.installable
                ? 'Compatibility and connections'
                : 'Required capabilities unavailable'}{' '}
              · {review.rows.length}
            </summary>
            {review.rows.map((row) => (
              <div key={row.ids.join('/')}>
                <b>{row.ids.join(' or ')}</b> · {row.required ? 'Required' : 'Optional'} ·{' '}
                {row.ready
                  ? 'Available, permissions still apply'
                  : row.status === 'connection'
                    ? 'Connect a provider'
                    : 'Unavailable in this edition or blocked by policy'}
              </div>
            ))}
          </details>
        )}
        <PcInstall app={p} />
        <InstallDisclosure p={p} />
        <ServiceReview p={p} />
        {s.build !== 'Work' && (
          <label className="check">
            <input type="checkbox" checked={desktop} onChange={(e) => toggle(e.target.checked)} />
            Add a desktop shortcut
          </label>
        )}
        <div className="actions">
          <button onClick={() => pop()}>Cancel</button>
          <button
            disabled={
              !review.installable || saving || (upgrade && (!reviewed || reviewed !== p.draftHash))
            }
            className="primary"
            onClick={async () => {
              busy(true)
              try {
                await call('install', { id: p.id, desktop, ...(upgrade ? { reviewed } : {}) })
                pop()
                toast(p.manifest.name + ' is ready to open.')
              } finally {
                busy(false)
              }
            }}
          >
            {saving ? <Spin /> : <Check />}
            {p.installed ? 'Update' : s.build === 'Work' ? 'Install in Work' : 'Install on Windows'}
          </button>
        </div>
      </section>
    </Modal>
  )
}
function History({ p }: { p: Project }) {
  const { s, pop, toast } = useLab(),
    id = p.id,
    d = useData(id)
  const [label, edit] = useState(''),
    [working, busy] = useState(false)
  async function restore(v: Version) {
    busy(true)
    try {
      await call('restore', { id, version: v.id })
      pop()
      toast(
        v.kind === 'release'
          ? 'Installed version restored. Your draft is unchanged.'
          : 'Restored as your draft. Installed files are unchanged.',
      )
    } finally {
      busy(false)
    }
  }
  return (
    <Modal title="Version history">
      <section className="form">
        <div className="line">
          <input
            className="grow"
            placeholder="Checkpoint name"
            value={label}
            maxLength={100}
            onChange={(e) => edit(e.target.value)}
          />
          <button
            className="primary"
            disabled={!p.draftHash || !!p.active}
            onClick={async () => {
              await call('saveCheckpoint', { id, label })
              edit('')
            }}
          >
            <Plus />
            Save
          </button>
        </div>
        <small>
          Manual checkpoints stay until deleted. Automatic versions last{' '}
          {s.settings.retention?.historyDays ?? 30} days. The previous installation and matching data
          backup are always kept.
        </small>
        {p.installed && (
          <div className="well">
            <b>Installed v{p.installed.version}</b>
            <p>
              {date(p.installed.at)} · Format {p.installed.manifest.dataVersion}
            </p>
          </div>
        )}
        {p.upgrade && (
          <button className="secondary" onClick={() => pop('original', id)}>
            <Archive />
            Original and recovery
          </button>
        )}
        {!d ? (
          <Spin />
        ) : !d.versions.length ? (
          <p>No checkpoints yet.</p>
        ) : (
          <div>
            {d.versions.map((v) => (
              <div key={v.id} className="row">
                <div className="grow">
                  <small>
                    {v.kind === 'release'
                      ? 'Installed v' + v.version
                      : v.kind === 'auto'
                        ? 'Automatic'
                        : 'Manual'}{' '}
                    · {date(v.at)}
                  </small>
                  <b className="clamp">{v.label}</b>
                  {v.kind === 'release' && (
                    <small>
                      {p.installed?.manifest.dataVersion === v.schema
                        ? 'Preserves current data'
                        : 'Requires backup restore'}
                    </small>
                  )}
                </div>
                <Glyph
                  label="View saved source"
                  icon={FileCode2}
                  onClick={() => pop('source', id, { version: v.hash })}
                />
                {v.kind === 'manual' && (
                  <Glyph
                    label="Delete checkpoint"
                    icon={Trash2}
                    onClick={() => call('deleteCheckpoint', { id, version: v.id })}
                  />
                )}
                <button
                  className="secondary"
                  disabled={!!p.active || working}
                  onClick={() =>
                    p.upgrade && (v.hash === p.upgrade.source || v.hash === p.upgrade.installed?.hash)
                      ? pop('original', id)
                      : restore(v)
                  }
                >
                  {p.upgrade && (v.hash === p.upgrade.source || v.hash === p.upgrade.installed?.hash)
                    ? 'Original'
                    : v.kind === 'release'
                      ? 'Roll back'
                      : 'Restore'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </Modal>
  )
}
function SourceEditor({ p, hash, proposal = false }: { p: Project; hash?: string; proposal?: boolean }) {
  const { pop, toast } = useLab()
  const [files, edit] = useState<string[]>(),
    [native, rename] = useState<string[]>([]),
    [creating, add] = useState(false),
    [entry, label] = useState(''),
    [i, choose] = useState(0),
    [saving, busy] = useState(false),
    [error, fail] = useState('')
  useEffect(() => {
    void (
      proposal ? call('migration', p.id).then((plan) => plan.source) : call('source', { id: p.id, hash })
    )
      .then((v) => {
        const names = Object.keys(v.native || {})
        rename(names)
        edit([v.tsx, v.css, JSON.stringify(v.manifest, null, 2), ...Object.values(v.native || {})])
      })
      .catch((e) => fail(e.message))
  }, [p.id, hash, proposal])
  async function apply() {
    if (!files) return
    busy(true)
    try {
      await call('saveSource', {
        id: p.id,
        source: {
          tsx: files[0],
          css: files[1],
          manifest: JSON.parse(files[2]),
          ...(native.length
            ? { native: Object.fromEntries(native.map((name, n) => [name, files[n + 3]])) }
            : {}),
        },
      })
      pop()
      toast('Build and preview checks passed.')
    } catch (e) {
      fail(String(e))
    } finally {
      busy(false)
    }
  }
  return (
    <Modal
      title={
        proposal
          ? 'Edit SDK v2 conversion'
          : hash
            ? 'Saved source · ' + hash.slice(0, 9)
            : 'Source editor'
      }
      wide
    >
      <section className="form">
        <div className="line sourceTabs">
          {['app.tsx', 'styles.css', 'manifest.json'].map((name, n) => (
            <button key={name} onClick={() => choose(n)} className={n === i ? 'selected' : ''}>
              {name}
            </button>
          ))}
          {!!native.length && (
            <select
              aria-label="Native files"
              value={i < 3 ? '' : native[i - 3]}
              onChange={(e) => choose(native.indexOf(e.target.value) + 3)}
            >
              <option value="" disabled>
                PC files ({native.length})
              </option>
              {native.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          )}
          {files && !hash && (
            <button onClick={() => add(!creating)}>
              <Plus /> PC file
            </button>
          )}
          {i >= 3 && files && !hash && (
            <button
              title="Remove from draft"
              onClick={() => {
                rename(native.filter((_, k) => k !== i - 3))
                edit(files.filter((_, k) => k !== i))
                choose(0)
              }}
            >
              <Trash2 />
            </button>
          )}
          <div className="grow" />
          <button className="secondary" disabled={!p.draftHash} onClick={() => call('openFolder', p.id)}>
            <Folder />
            Draft folder
          </button>
        </div>
        {files && creating && (
          <div className="line">
            <input
              aria-label="PC file name"
              placeholder="scan.ps1"
              value={entry}
              onChange={(e) => label(e.target.value)}
            />
            <button
              disabled={
                !nativeName.test(entry) || native.some((k) => k.toLowerCase() === entry.toLowerCase())
              }
              onClick={() => {
                choose(files.length)
                edit([...files, ''])
                rename([...native, entry])
                add(false)
                label('')
              }}
            >
              Add file
            </button>
          </div>
        )}
        {files && (
          <textarea
            key={i}
            spellCheck={false}
            aria-label="Source code"
            className="source"
            wrap="off"
            readOnly={!!hash}
            value={files[i]}
            onChange={(e) => edit(files.map((v, j) => (i === j ? e.target.value : v)))}
          />
        )}
        {error && <pre className="errorText log">{error}</pre>}
        <div className="actions">
          <small className="grow">Snapshot folders are for reference. Build changes here.</small>
          {!hash && (
            <button className="primary" disabled={!!p.active || !files || saving} onClick={apply}>
              {saving ? <Spin /> : <Play />}Build draft
            </button>
          )}
        </div>
      </section>
    </Modal>
  )
}
function Photo({ m, before }: { m: Media; before?: Media }) {
  const { panel, pop, toast } = useLab(),
    url = useMedia(m),
    old = useMedia(before),
    [position, move] = useState(50),
    [zoom, toggle] = useState(false)
  return (
    <Modal title={old ? 'Before & after' : m.name} wide>
      <section className="form">
        <div className={'photo ' + (zoom ? 'zoom' : '')}>
          {url && <img src={url} alt={m.name} />}
          {old && (
            <>
              <img
                alt="Before"
                className="before"
                src={old}
                style={{ clipPath: 'inset(0 ' + (100 - position) + '% 0 0)' }}
              />
              <div className="rule" style={{ left: position + '%' }} />
            </>
          )}
        </div>
        {old ? (
          <div className="line">
            Before
            <input
              type="range"
              min="0"
              max="100"
              aria-label="Compare changes"
              value={position}
              onChange={(e) => move(Number(e.target.value))}
            />
            After
          </div>
        ) : (
          <button className="secondary" onClick={() => toggle(!zoom)}>
            {zoom ? <ZoomOut /> : <ZoomIn />}
            {zoom ? 'Fit image' : 'Actual size'}
          </button>
        )}
        {panel?.id && (
          <button
            className="link"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('attach-media', { detail: m }))
              pop()
              toast('Attached to your next prompt')
            }}
          >
            <Camera />
            Attach to follow-up
          </button>
        )}
      </section>
    </Modal>
  )
}
function Diagnostics({ p }: { p: Project }) {
  const { s, pop, go } = useLab()
  const logs = s.activity.filter((a) => a.appId === p.id).slice(0, 5)
  return (
    <Modal title="Diagnostics" wide>
      <section className="form">
        <div className="line">
          <div className="grow">
            <b>{p.manifest.name}</b> · {p.draftHash?.slice(0, 12) || 'No build'}
          </div>
          <button className="secondary" onClick={() => pop('source', p.id)}>
            <FileCode2 />
            Source
          </button>
        </div>
        <div className="line">
          <h3 className="grow">App activity</h3>
          <button className="secondary" onClick={() => go('Activity', p.id, 'history:' + p.id)}>
            All diagnostics
          </button>
        </div>
        {logs.map((x) => (
          <div key={x.id}>
            <small>
              {date(x.at)} · {x.title}
            </small>
            <pre className="log">{x.detail}</pre>
          </div>
        ))}
      </section>
    </Modal>
  )
}
export function Dialogs() {
  const { s, panel, pop, go, toast } = useLab()
  const [erase, del] = useState(false)
  if (!panel) return null
  const { name, id, version, media, before } = panel
  const p = s.projects.find((x) => x.id === id && !x.archived)
  if (name === 'examples') return <ExampleShelf />
  if (name === 'profile')
    return (
      <Modal title="Choose profile">
        <section className="form">
          <p>
            Switching pauses queued work in this profile. Active requests finish here. Running apps and
            jobs stay with their original profile.
          </p>
          {(['Personal', 'Work'] as const).map((x) => (
            <button
              key={x}
              aria-label={'Open ' + x + ' profile'}
              className={'profileChoice ' + (s.policy.profile === x ? 'selected' : 'secondary')}
              onClick={() => {
                pop()
                void call('profile', x)
              }}
            >
              {x === 'Work' ? <BriefcaseBusiness /> : <UserRound />}
              <div className="grow">
                <b>{x}</b>
                <small>
                  {x === 'Work'
                    ? 'Policy-controlled connections and separate data'
                    : 'Your local library, agent accounts and keys'}
                </small>
              </div>
              {x === s.policy.profile ? <Check /> : <SquareArrowOutUpRight />}
            </button>
          ))}
          <button className="link" onClick={() => go('Settings')}>
            Profile settings
          </button>
        </section>
      </Modal>
    )
  if (name === 'approval') {
    const a = s.approvals.find((x) => x.preview) || s.approvals.find((x) => !x.job) || s.approvals[0]
    return (
      <Modal
        title="Review request"
        close={() => {
          if (a && !a.job) void call('respond', { id: a.id, choice: 'deny' })
          pop()
        }}
      >
        <section>{a ? <Approve a={a} /> : <p>The request is no longer active.</p>}</section>
      </Modal>
    )
  }
  if (media) return <Photo m={media} before={before} />
  if (!p || !id) return null
  if (name === 'trial') return <Trial p={p} />
  if (name === 'menu') return <AppMenu p={p} />
  if (name === 'openUpgrade' && p.upgrade && p.installed) return <OpenUpgrade p={p} />
  if (name === 'install') return <Install p={p} />
  if (name === 'convert' && p.upgrade) return <SourceEditor p={p} proposal />
  if (name === 'original' && p.upgrade) return <Original p={p} />
  if (name === 'source') return <SourceEditor p={p} hash={version} />
  if (name === 'diagnostics') return <Diagnostics p={p} />
  if (name === 'history') return <History p={p} />
  if (name === 'permissions')
    return (
      <Modal title="Permissions">
        <section>
          <Permissions p={p} />
        </section>
      </Modal>
    )
  if (name === 'appSettings')
    return (
      <Modal title="App settings">
        <section className="form">
          <div className="menuIntro">
            <Art m={p.manifest} />
            <b>{p.manifest.name}</b>
          </div>
          <RuntimePicker p={p} />
          {p.installed && (
            <label className="check">
              <input
                type="checkbox"
                checked={!!p.desktop}
                onChange={(e) => call('shortcut', { id, desktop: e.target.checked })}
              />
              Desktop shortcut
            </label>
          )}
          {p.installed && (
            <label className="check">
              <input
                type="checkbox"
                checked={p.rememberWindow !== false}
                onChange={(e) => call('rememberWindow', { id, enabled: e.target.checked })}
              />
              Remember window size and position
            </label>
          )}
          <div className="menuList">
            <button onClick={() => pop('permissions', id)}>
              <ShieldCheck />
              Permissions & sharing
            </button>
            <button onClick={() => pop('history', id)}>
              <Clock />
              Version history
            </button>
            <button className="errorText" onClick={() => pop('remove', id)}>
              <Trash2 />
              Remove…
            </button>
          </div>
        </section>
      </Modal>
    )
  if (name === 'preview')
    return (
      <Modal title="Preview data and simulation">
        <section className="form">
          <p>
            Studio keeps separate test data. Reset starts with empty storage. Your draft and installed
            data stay intact.
          </p>
          <label>
            Simulation scenario
            <select
              aria-label="Simulation scenario"
              value={s.scenarios[p.id] || 'Connected'}
              onChange={async (e) => {
                await call('scenario', { id: p.id, name: e.target.value })
                pop()
                requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('scenario-preview')))
              }}
            >
              {scenarios.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <small>
            Changing the scenario restarts the preview. Reset clears only this draft’s test records. Test
            scenarios never change your actual accounts.
          </small>
          <div className="well">
            <b>Try one real operation</b>
            <p>
              By default, the preview uses simulated services. You can review one eligible read,
              clipboard action, notification or AI call. A real request can share data or incur charges.
              Use an installed app for document workflows, sharing and schedules.
              {hasPc(p.manifest) && (
                <b>
                  {' '}
                  PC Access tests run real code with your Windows account. Check the program and target
                  before approving. No approval is saved.
                </b>
              )}
            </p>
            <button
              className="secondary"
              disabled={!p.draftHash}
              onClick={async () => {
                await call('reviewNative', { id: p.id, enabled: s.realPreview !== p.id })
                pop()
              }}
            >
              {s.realPreview === p.id ? 'Keep simulating' : 'Review next eligible action'}
            </button>
          </div>
          <div className="actions">
            <button onClick={() => pop()}>Cancel</button>
            <button
              className="primary"
              disabled={!p.draftHash}
              onClick={() => {
                pop()
                requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('reset-preview')))
              }}
            >
              <RotateCcw />
              Reset preview
            </button>
          </div>
        </section>
      </Modal>
    )
  if (name === 'remove')
    return (
      <Modal title={'Remove ' + p.manifest.name + '?'}>
        <section className="form">
          <p>
            Close this app, remove shortcuts, stop schedules and revoke its permissions and shares. You
            can recover archived apps from Settings.
          </p>
          <label className="check">
            <input type="checkbox" checked={erase} onChange={(e) => del(e.target.checked)} />
            Also erase private data, source history and messages
          </label>
          <div className="actions">
            <button onClick={() => pop()}>Cancel</button>
            <button
              disabled={!!p.active}
              className={erase ? 'danger' : 'primary'}
              onClick={async () => {
                await call('remove', { id, erase })
                go('Library')
                toast(erase ? 'App deleted' : 'App archived')
              }}
            >
              {erase ? <Trash2 /> : <Archive />}
              {erase ? 'Delete permanently' : 'Archive app'}
            </button>
          </div>
        </section>
      </Modal>
    )
  return null
}
