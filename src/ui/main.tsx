import { BrowserInstall } from './BrowserInstall'
import { Explorer } from './Explorer'
import { Automations } from './Automations'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity as Pulse,
  Workflow,
  Settings2,
  WandSparkles,
  LayoutGrid,
  Compass,
  Link2,
  PanelLeft,
  Moon,
  Sun,
  Ellipsis,
  ChevronDown,
  CircleHelp,
  FlaskConical,
  X,
} from 'lucide-react'
import { type Snapshot, emptyDraft, type ShellEvent } from '../shared/types'
import { developmentRoute, type AgentSettings } from '../shared/agent'
import { Context, Art, Glyph, call, available, changed, Spin, type Page, type Panel } from './common'
import { Library } from './Library'
import { Studio } from './Studio'
import { Connections, Settings } from './Manage'
import { Activity } from './Activity'
import { Frame } from './Frame'
import { Dialogs } from './Dialogs'
import './base.css'
import './studio.css'
const nav = {
  Library: LayoutGrid,
  Explorer: Compass,
  Studio: WandSparkles,
  Connections: Link2,
  Activity: Pulse,
  Automations: Workflow,
  Settings: Settings2,
}
function App() {
  const [s, set] = useState<Snapshot>(),
    [page, setPage] = useState<Page>('Library'),
    [focus, focusOn] = useState<{ target?: string; key: number }>({ key: 0 }),
    [services, showServices] = useState(false),
    [gateway, showGateway] = useState<string>(),
    [permissions, showPermissions] = useState(false),
    [current, pick] = useState(''),
    [panel, setPanel] = useState<Panel>()
  const [expanded, expand] = useState(false),
    [message, notify] = useState(''),
    timer = useRef(0),
    lastProject = useRef(''),
    serial = useRef(0)
  const [input, write] = useState(emptyDraft),
    [route, routeTo] = useState<AgentSettings>()
  const defaultAgent = s?.settings.preferred
  const defaultModel = defaultAgent && s?.settings.developmentModels?.[defaultAgent]
  useEffect(() => {
    // Leave an in-progress brief on its explicitly selected billing route.
    if (!input.text && !input.media.length) routeTo(undefined)
  }, [defaultAgent, defaultModel])
  const toast = useCallback((text: string) => {
    notify(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notify(''), 6000)
  }, [])
  const pop = useCallback(
    (name?: string, id?: string, extra?: Partial<Panel>) =>
      setPanel(name ? { name, id, ...extra } : undefined),
    [],
  )
  const refresh = useCallback(async () => {
    const n = ++serial.current,
      ss = await call('snapshot', null)
    if (n === serial.current) {
      set(ss)
      document.documentElement.dataset.theme = ss.theme
      document.title = ss.build === 'Work' ? 'Artifacts Lab' : 'Artifacts Lab · ' + ss.policy.profile
    }
    return ss
  }, [])
  const go = useCallback(
    (next: Page, id?: string, dialog?: string) => {
      if (next === 'Studio') {
        if (id) lastProject.current = id
        pick(id || lastProject.current)
      }
      if (location.protocol === 'http:') {
        const hash =
          '#' + next + (next === 'Studio' && lastProject.current ? '/' + lastProject.current : '')
        if (location.hash !== hash && !(next === 'Library' && !location.hash))
          history.pushState(null, '', hash)
      }
      setPage(next)
      showPermissions(
        next === 'Connections' && (dialog === 'permissions' || dialog === 'permissionsList'),
      )
      showGateway(next === 'Connections' && dialog === 'gateway' ? id || '*' : undefined)
      showServices(next === 'Connections' && dialog === 'services')
      const link =
        dialog?.startsWith('issue:') || dialog?.startsWith('flow:') || dialog?.startsWith('history:')
      focusOn((x) => ({ target: link ? dialog : undefined, key: x.key + 1 }))
      pop(
        link || dialog === 'gateway' || dialog === 'permissionsList' || dialog === 'services'
          ? undefined
          : dialog,
        id,
      )
    },
    [pop],
  )
  useEffect(() => {
    const error = (ev: PromiseRejectionEvent) => {
      ev.preventDefault()
      toast(ev.reason?.message || 'That action could not be completed.')
    }
    window.addEventListener('unhandledrejection', error)
    const off = window.desktop.on((e: ShellEvent) => {
      if (e.kind === 'change') void refresh()
      if (e.kind === 'toast') toast(e.text)
      if (e.kind === 'navigate')
        void refresh().then(() => {
          if (e.panel === 'approval') pop('approval')
          else go(e.page, e.appId, e.panel)
        })
    })
    void refresh()
    return () => {
      off()
      window.removeEventListener('unhandledrejection', error)
    }
  }, [go, pop, refresh, toast])
  useEffect(() => {
    if (s?.build !== 'Work') return
    const navigate = () => {
      const [key, id] = location.hash.slice(1).split('/')
      if (key === 'Examples' || key === 'New') {
        // Consume one-shot launcher shortcuts so Escape, Back and refresh behave normally.
        history.replaceState(null, '', '/')
        go('Library', undefined, key === 'Examples' && s.policy.localPackages ? 'examples' : undefined)
        if (key === 'New') requestAnimationFrame(() => document.getElementById('idea')?.focus())
      } else if (Object.hasOwn(nav, key)) go(key as Page, id)
      else go('Library')
    }
    navigate()
    window.addEventListener('popstate', navigate)
    return () => window.removeEventListener('popstate', navigate)
  }, [s?.build, go])
  const apps = s ? available(s) : []
  const p =
    page === 'Studio'
      ? apps.find((p) => p.id === current) || apps.sort((a, b) => b.modified - a.modified)[0]
      : undefined
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'F1' && !e.repeat) {
        e.preventDefault()
        void call('guide', null)
        return
      }
      if (panel?.name === 'menu' && panel.id && e.ctrlKey && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        go('Studio', panel.id)
        return
      }
      if (document.querySelector('dialog[open]')) return
      if (e.ctrlKey && !e.altKey && ['k', 'n'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        go('Library')
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLInputElement>(e.key.toLowerCase() === 'k' ? '#search' : '#idea')
            ?.focus(),
        )
      }
      if (e.ctrlKey && e.key === ',') {
        e.preventDefault()
        go('Settings')
      }
      if (e.ctrlKey && e.key === 'Enter' && p?.draftHash && !p.active) {
        e.preventDefault()
        pop(p.upgrade && p.manifest.sdkVersion !== 2 ? 'original' : 'install', p.id)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [go, pop, p, panel])
  if (!s)
    return (
      <div className="startup">
        <Art size={42} />
        <Spin />
      </div>
    )
  const attention = s.issues.length,
    firstIssue = s.issues[0]
  const profile = s.policy.profile
  function navButton(label: Page) {
    const Icon = nav[label]
    return (
      <button
        key={label}
        aria-current={label === page ? 'page' : undefined}
        aria-label={label}
        title={label === 'Activity' && attention ? 'Activity · ' + attention + ' to review' : label}
        aria-description={
          label === 'Activity' && attention ? attention + ' to review, ' + firstIssue.title : undefined
        }
        className={label === page ? 'selected' : ''}
        onClick={() => {
          if (label === 'Studio' && !apps.length) {
            go('Library')
            requestAnimationFrame(() => document.getElementById('idea')?.focus())
          } else go(label)
        }}
      >
        <Icon size={20} />
        {expanded && <span>{label}</span>}
        {label === 'Activity' && attention > 0 && (
          <span aria-hidden="true" className={'attentionCount ' + firstIssue.severity}>
            {attention > 99 ? '99+' : attention}
          </span>
        )}
        {label === 'Studio' && apps.some((x) => x.active) && <i className="dot blue" />}
      </button>
    )
  }
  return (
    <Context.Provider value={{ s, go, panel, pop, toast, refresh }}>
      <div className={'shell ' + (expanded ? 'expanded ' : '') + (profile === 'Work' ? 'work' : '')}>
        <nav>
          <button title="Artifacts Lab home" className="home" onClick={() => go('Library')}>
            <Art size={26} />
            {expanded && <b>Artifacts Lab</b>}
          </button>
          {(['Library', 'Studio', 'Explorer', 'Connections', 'Automations', 'Activity'] as const).map(
            navButton,
          )}
          <div className="grow" />
          <button aria-label="Lab Guide" title="Lab Guide (F1)" onClick={() => call('guide', null)}>
            <CircleHelp size={20} />
            {expanded && <span>Lab Guide</span>}
          </button>
          {navButton('Settings')}
          <button
            aria-label="Toggle navigation"
            title="Toggle navigation"
            onClick={() => expand(!expanded)}
          >
            <PanelLeft size={19} />
            {expanded && 'Collapse'}
          </button>
        </nav>
        <div className="workspace">
          <header>
            {!expanded && (
              <button className="brand" onClick={() => go('Library')}>
                Artifacts Lab
              </button>
            )}
            {p && (
              <>
                <ChevronDown className="crumb" size={14} />
                <button className="appTitle" onClick={() => pop('menu', p.id)}>
                  <Art m={p.manifest} size={22} />
                  <b>{p.manifest.name}</b>
                  <Ellipsis size={15} />
                </button>
                <span className="tag">
                  {p.installed ? 'v' + p.installed.version + (changed(p) ? ' · Draft' : '') : 'Draft'}
                </span>
              </>
            )}
            <div className="grow" />
            {p && p.manifest.sdkVersion === 2 && (
              <button
                className="primary"
                disabled={!p.draftHash || !!p.active || (!!p.installed && !changed(p))}
                onClick={() =>
                  p.installed && (!p.upgrade || p.upgrade.accepted)
                    ? void call('install', { id: p.id, desktop: !!p.desktop }).then(() =>
                        toast('Installed version updated'),
                      )
                    : pop('install', p.id)
                }
              >
                {p.upgrade && !p.upgrade.accepted
                  ? 'Review & install'
                  : p.installed
                    ? changed(p)
                      ? 'Update app'
                      : 'Up to date'
                    : 'Install'}
              </button>
            )}
            {!p && page !== 'Settings' && s.update?.version && (
              <button
                className="secondary"
                title={'Artifacts Lab ' + s.update.version}
                onClick={() => {
                  if (s.update?.error || s.update?.status === 'downloading') go('Settings')
                  else void call('labUpdate', 'update')
                }}
                disabled={s.update.status === 'starting'}
              >
                {s.update.error
                  ? 'Review update'
                  : s.update.status === 'downloading'
                    ? 'Updating · ' + (s.update.percent ?? 0) + '%'
                    : s.update.status === 'starting'
                      ? 'Restarting…'
                      : 'Update & restart'}
              </button>
            )}
            {!p && !s.update?.version && s.discovering && (
              <small className="inline">
                <Spin />
                Checking connections
              </small>
            )}
            {window.desktop.browser && page === 'Library' && <BrowserInstall compact />}
            <Glyph
              icon={s.theme === 'light' ? Moon : Sun}
              label="Toggle appearance"
              onClick={() => call('settings', { theme: s.theme === 'light' ? 'Dark' : 'Light' })}
            />
            {s.build !== 'Work' && (
              <span className="profile" title="Artifacts Lab Desktop">
                <span aria-hidden="true">P</span>Personal
              </span>
            )}
          </header>
          {page === 'Studio' && p ? (
            <Studio key={p.id} p={p} />
          ) : page === 'Explorer' ? (
            <Explorer />
          ) : page === 'Connections' ? (
            <Connections
              key={gateway || (permissions ? 'permissions' : services ? 'services' : 'connections')}
              gateway={gateway}
              permissions={permissions}
              services={services}
            />
          ) : page === 'Automations' ? (
            <Automations key={focus.key} initial={focus.target?.slice(5)} />
          ) : page === 'Activity' ? (
            <Activity key={focus.key} target={focus.target} />
          ) : page === 'Settings' ? (
            <Settings key="settings" />
          ) : (
            <Library
              input={input}
              write={write}
              route={route || developmentRoute(s.settings)}
              routeTo={routeTo}
            />
          )}
        </div>
        {panel && <Dialogs key={panel.name + (panel.id || '')} />}
        {message && (
          <div role="status" className="toast">
            <FlaskConical size={18} />
            <span>{message}</span>
            <Glyph icon={X} label="Dismiss" onClick={() => notify('')} />
          </div>
        )}
      </div>
    </Context.Provider>
  )
}
createRoot(document.getElementById('app')!).render(window.frame ? <Frame /> : <App />)
