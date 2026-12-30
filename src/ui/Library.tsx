import { useState, useRef, type KeyboardEvent } from 'react'
import {
  ArrowUp,
  TriangleAlert,
  CircleAlert,
  ShieldCheck,
  Search,
  Sparkles,
  Ellipsis,
  Paperclip,
  Settings2,
  X,
  Import,
  Blocks,
  Pin,
  ArrowUpRight,
  PanelTop,
  FileImage,
  Crosshair,
  FileText,
} from 'lucide-react'
import { ExampleStart } from './Gateway'
import { issueLabel } from '../shared/activity'
import { emptyDraft, type Media, type Project, type RequestDraft } from '../shared/types'
import type { AgentSettings } from '../shared/agent'
import {
  useLab,
  Art,
  AgentPicker,
  Glyph,
  Route,
  changed,
  display,
  available,
  call,
  AgentOptions,
  Spin,
} from './common'
export async function upload(files: FileList) {
  const refs: Media[] = []
  if (files.length > 8) throw Error('Attach up to eight files.')
  for (const file of files) {
    const image = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    if (!image && !/\.(txt|md|csv|json|tsx?|jsx?|css|html|xml|yaml|yml|log)$/i.test(file.name))
      throw Error('Use PNG, JPEG, WebP or text files.')
    if (file.size > (image ? 8e6 : 45000))
      throw Error(image ? 'Image exceeds 8 MB.' : 'Use text files up to 45 KB.')
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = () => reject(Error('Could not read the file.'))
      reader.readAsDataURL(file)
    })
    refs.push(await call('attach', { name: file.name, mime: image ? file.type : 'text/plain', data }))
  }
  return refs
}
export function FileButton({ add }: { add: (files: FileList) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        type="file"
        ref={ref}
        hidden
        multiple
        accept=".txt,.md,.csv,.log,.json,.tsx,.ts,.jsx,.js,.css,.html,.xml,.yml,.yaml,image/png,image/jpeg,image/webp"
        onChange={(e) => {
          if (e.target.files?.length) add(e.target.files)
          e.target.value = ''
        }}
      />
      <Glyph icon={Paperclip} label="Attach files" onClick={() => ref.current?.click()} />
    </>
  )
}
export function Attachments({
  input,
  write,
}: {
  input: RequestDraft
  write: (v: RequestDraft) => void
}) {
  const { pop, s } = useLab()
  return input.media.length || input.selection ? (
    <div className="attachments">
      {input.selection && (
        <span className="chip">
          <Crosshair size={14} />
          <span title={input.selection.path}>
            {input.selection.tag} · {input.selection.text || input.selection.path}
          </span>
          <Glyph
            label="Remove selection"
            size={13}
            icon={X}
            onClick={() => write({ ...input, selection: undefined })}
          />
        </span>
      )}
      {input.media.map((m, i) => (
        <span className="chip" key={m.hash + i}>
          {!s.policy.attachments ? (
            <span>Attachment paused</span>
          ) : m.mime.startsWith('image') ? (
            <button
              className="inline"
              title={m.name}
              onClick={() => pop('image', undefined, { media: m })}
            >
              <FileImage size={14} />
              <span>{m.name}</span>
            </button>
          ) : (
            <>
              <FileText size={14} />
              <span>{m.name}</span>
            </>
          )}
          <Glyph
            icon={X}
            size={13}
            label={'Remove ' + m.name}
            onClick={() => write({ ...input, media: input.media.filter((_, j) => i !== j) })}
          />
        </span>
      ))}
    </div>
  ) : null
}
export function Tile({ p, draft = false }: { p: Project; draft?: boolean }) {
  const { go, s, pop } = useLab()
  const m = draft ? p.manifest : display(p)
  const issues = s.issues.filter((x) => x.appId === p.id)
  const alert = issues[0]
  const Icon =
    alert?.severity === 'approval'
      ? ShieldCheck
      : alert?.severity === 'error'
        ? CircleAlert
        : TriangleAlert
  const label =
    p.upgrade && !p.upgrade.accepted
      ? p.manifest.sdkVersion === 2
        ? 'Preview ready'
        : 'Update needed'
      : p.active
        ? 'Working'
        : changed(p)
          ? 'Update ready'
          : draft
            ? p.draftHash
              ? 'In Studio'
              : 'Brief'
            : s.openIds.includes(p.id)
              ? 'Open'
              : ''
  const menu = () => pop('menu', p.id)
  return (
    <div
      className={alert ? 'tile affected' : 'tile'}
      onContextMenu={(e) => {
        e.preventDefault()
        menu()
      }}
    >
      <button
        className="tileBody"
        onClick={() => (draft ? go('Studio', p.id) : call('launch', p.id))}
        title={
          m.name +
          ' · ' +
          m.description +
          ' · ' +
          (draft ? 'Edit draft' : 'Open v' + p.installed?.version)
        }
      >
        <div className="tileImage">
          <Art m={m} size={64} />
          {!alert && changed(p) && <i className="dot blue" />}
        </div>
        <span>{m.name}</span>
        {!alert && label && (
          <small>
            {p.active && <Spin />}
            {label}
          </small>
        )}
      </button>
      {alert && (
        <>
          <button
            className={'tileIssue ' + alert.severity}
            aria-label={'Review ' + m.name + ' · ' + issueLabel(issues)}
            aria-describedby={'why-' + p.id}
            onClick={() => go('Activity', p.id, 'issue:' + alert.id)}
          >
            <span className="tileMarker">
              <Icon size={14} strokeWidth={2.5} />
            </span>
            <span className="tileReason">{alert.title}</span>
            {issues.length > 1 && <b>+{issues.length - 1}</b>}
          </button>
          <span className="whyIssue" role="tooltip" id={'why-' + p.id}>
            <b>{issueLabel(issues)}</b>
            {alert.impact} {alert.next}
          </span>
        </>
      )}
      <Glyph icon={Ellipsis} label={'Manage ' + m.name} className="more" onClick={menu} />
    </div>
  )
}
function Blank() {
  const { s, go } = useLab()
  if (s.build === 'Work' && s.policy.localPackages) return <ExampleStart />
  return (
    <div className="blank">
      <svg
        viewBox="0 0 310 158"
        width="290"
        aria-hidden="true"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <pattern id="grid" width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="7" cy="7" r="1.15" fill="currentColor" opacity=".19" />
          </pattern>
        </defs>
        <rect x="4" y="12" width="303" height="140" rx="60" fill="url(#grid)" />
        <path d="M47 103l105-54 110 54-109 52z" fill="var(--soft)" stroke="var(--line)" />
        <path d="M69 91l80-42 91 42-87 42z" fill="var(--panel)" stroke="#97b1fa" strokeWidth="1.6" />
        <path d="m105 79 48 24 48-24v13l-48 24-48-24z" fill="#3267ed" />
        <path d="m153 103 48-24v13l-48 24z" fill="#88aaff" />
        <path d="M105 66l48-25 48 25-48 25z" fill="#2456de" />
        <path
          d="M192 17q2 15 15 16-14 3-15 17-3-15-16-17 13-1 16-16Z"
          fill="#ffbf52"
          stroke="#dc912e"
          strokeWidth="1.4"
        />
        <path d="M84 43h14m-7-7v14m147 3h10m-5-5v10" stroke="#4774ec" strokeWidth="2.4" />
        <circle cx="58" cy="68" r="4" stroke="#4aa5a0" strokeWidth="2.5" />
        <circle cx="232" cy="112" r="3" fill="#e49a39" />
      </svg>
      <h2>Build your first app</h2>
      <p>
        Describe a task you’d like to make easier.
        <br />
        Explore the result in Studio before you install it.
      </p>
      {s.policy.localPackages && (
        <button
          className="link"
          onClick={async () => {
            const id = await call('importApp', null)
            if (id) go('Studio', id)
          }}
        >
          <Import size={16} /> Import an app
        </button>
      )}
    </div>
  )
}
export function Library({
  input,
  write,
  route,
  routeTo,
}: {
  input: RequestDraft
  write: (v: RequestDraft) => void
  route: AgentSettings
  routeTo: (v: AgentSettings | undefined) => void
}) {
  const { s, go, refresh, toast } = useLab()
  const [q, search] = useState(''),
    [editing, edit] = useState(false),
    [advanced, options] = useState(false),
    [working, setWorking] = useState(false)
  const apps = available(s),
    expanded = editing || input.text || input.media.length || advanced || route.keyId
  const hits = apps
    .filter((x) =>
      [display(x).name, x.manifest.name, display(x).description]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
    )
    .sort((a, b) => display(a).name.localeCompare(display(b).name))
  const installed = hits.filter((x) => x.installed),
    pinned = installed.filter((x) => x.pinned),
    drafts = hits.filter((x) => !x.installed)
  const selected = s.agents.find((a) => a.id === route.provider)
  async function create() {
    if (working) return
    if (!s.policy.attachments && input.media.length)
      return toast('Remove paused attachments or enable them in Settings first.')
    if (s.discovering && (!selected || s.localCopilot)) {
      toast('Checking your selected connection. Your prompt is still here.')
      return
    }
    if (!input.text.trim() && !input.media.length) {
      document.getElementById('idea')?.focus()
      return
    }
    setWorking(true)
    try {
      const id = await call('create', { input, settings: route })
      write(emptyDraft())
      routeTo(undefined)
      await refresh()
      go('Studio', id)
      if (s.localCopilot && !selected?.available)
        toast('Saved as a draft. Connect Copilot when you’re ready to send.')
    } finally {
      setWorking(false)
    }
  }
  async function add(files: FileList) {
    if (!s.policy.attachments) {
      toast('Attachments are disabled by this profile.')
      return
    }
    if (input.media.length + files.length > 8) {
      toast('Attach up to eight files.')
      return
    }
    write({ ...input, media: [...input.media, ...(await upload(files))] })
  }
  function find(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') search('')
    if (e.key === 'Enter' && hits.length) {
      const p = hits[0]
      if (p.installed) void call('launch', p.id)
      else go('Studio', p.id)
    }
  }
  return (
    <main className="scroll">
      <div className="page library">
        <HeadingRow q={q} search={search} find={find} any={!!apps.length} />
        <div
          className={'idea ' + (expanded ? 'writing' : '')}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) edit(false)
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void add(e.dataTransfer.files)
          }}
        >
          <Sparkles className="spark" size={21} />
          <textarea
            rows={1}
            id="idea"
            onFocus={() => edit(true)}
            aria-label="Describe an app"
            placeholder="What would you like to build?"
            value={input.text}
            maxLength={50000}
            onChange={(e) => write({ ...input, text: e.target.value })}
            onPaste={(e) => {
              if (e.clipboardData.files.length) {
                e.preventDefault()
                void add(e.clipboardData.files)
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void create()
              }
            }}
          />
          {expanded ? <Attachments input={input} write={write} /> : null}
          <div className="ideaTools">
            {expanded ? (
              <>
                {s.policy.attachments && <FileButton add={add} />}
                <Glyph label="Choose model and mode" icon={Settings2} onClick={() => options(true)} />
                <Route compact r={route} change={() => options(true)} />
                <div className="grow" />
              </>
            ) : null}
            <AgentPicker r={route} onPick={routeTo} />
            <Glyph
              label="Create app"
              disabled={working || (s.discovering && !selected)}
              size={20}
              icon={ArrowUp}
              className="primary create"
              onClick={create}
            />
          </div>
        </div>
        {!route.keyId &&
          selected &&
          !selected.available &&
          !s.discovering &&
          (s.localCopilot
            ? selected.issue
            : s.build !== 'Work' || s.policy.providers.includes(route.provider)) && (
            <button className="inline warn" onClick={() => go('Connections')}>
              {s.build === 'Work'
                ? (selected.status || selected.issue || 'Connect your agent') + ' · Review connection'
                : (selected.status || 'Agent unavailable') +
                  ' · Your brief will be kept as a draft. Review Connections'}{' '}
              <ArrowUpRight size={14} />
            </button>
          )}
        {!apps.length ? (
          <Blank />
        ) : !hits.length ? (
          <div className="blank">
            <Search />
            <h2>No apps found</h2>
            <button className="link" onClick={() => search('')}>
              Clear search
            </button>
          </div>
        ) : (
          <>
            {!!pinned.length && !q && (
              <section>
                <h2>
                  Favourites
                  <Pin size={15} />
                </h2>
                <div className="gridApps">
                  {pinned.map((p) => (
                    <Tile key={p.id} p={p} />
                  ))}
                </div>
              </section>
            )}
            {!!installed.length && (
              <section>
                <h2>{q ? 'Results' : 'All apps'}</h2>
                <div className="gridApps">
                  {installed.map((p) => (
                    <Tile key={p.id} p={p} />
                  ))}
                </div>
              </section>
            )}
            {!!drafts.length && (
              <section>
                <h2>
                  Drafts
                  <PanelTop size={16} />
                </h2>
                <div className="gridApps">
                  {drafts.map((p) => (
                    <Tile key={p.id} p={p} draft />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        {advanced && <AgentOptions r={route} save={routeTo} close={() => options(false)} />}
      </div>
    </main>
  )
}
function HeadingRow({
  q,
  search,
  find,
  any,
}: {
  q: string
  search: (s: string) => void
  find: (e: KeyboardEvent<HTMLInputElement>) => void
  any: boolean
}) {
  const { s, go, pop } = useLab()
  return (
    <div className="heading">
      <h1>Library</h1>
      <div className="grow" />
      {s.policy.localPackages && (
        <button className="secondary gw-examples" onClick={() => pop('examples')}>
          <Blocks size={15} /> Examples
        </button>
      )}
      {any && s.policy.localPackages && (
        <Glyph
          icon={Import}
          label="Import an app"
          onClick={async () => {
            const id = await call('importApp', null)
            if (id) go('Studio', id)
          }}
        />
      )}
      <label className="search">
        <Search size={16} />
        <input
          autoComplete="off"
          id="search"
          aria-label="Search apps"
          placeholder="Search apps"
          onKeyDown={find}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {q ? (
          <Glyph icon={X} label="Clear search" onClick={() => search('')} size={14} />
        ) : (
          <kbd>Ctrl K</kbd>
        )}
      </label>
    </div>
  )
}
