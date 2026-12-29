import { app, protocol, session, Menu, Tray, powerMonitor, dialog } from 'electron'
import { join, resolve, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, readFileSync } from 'node:fs'
import { hostAppId } from '../core/launch-links'
import { notifier } from './notifications'
import { protectProfile } from '../core/profile-upgrade'
import { Lab } from './lab'
import { machinePolicy, policyFor } from '../core/policy'
import { redact } from '../agents/process'
app.enableSandbox()
app.setName('Artifacts Lab')
const profile = process.argv.includes('--lab-profile=Work') ? 'Work' : 'Personal'
const testRoot = process.env.ARTIFACTS_LAB_TEST_ROOT
if (testRoot && !/^ArtifactsLab-test-[\w-]+$/i.test(relative(tmpdir(), resolve(testRoot))))
  throw Error('Invalid isolated test directory')
const installedRoot = join(process.env.LOCALAPPDATA!, 'Artifacts Lab')
const isolatedRoot = testRoot || (!app.isPackaged ? join(installedRoot, 'Development') : undefined)
const base = isolatedRoot || installedRoot
const policy = policyFor(profile, base, profile === 'Work' ? machinePolicy() : undefined)
const root = join(policy.storage, 'Shell')
mkdirSync(root, { recursive: true })
app.setPath('userData', root)
app.setPath('sessionData', root)
app.setPath('crashDumps', join(root, 'CrashDumps'))
app.setAppUserModelId(hostAppId(profile, isolatedRoot))
const route = (argv: string[]) => argv.find((s) => /^--lab-app=[a-f0-9-]{36}$/.test(s))?.slice(10)
let queued = route(process.argv)
// A hidden shortcut start can leave Chromium treating the revealed app as
// covered, suppressing frames even when both renderers report visible.
// This feature is process-wide. Keep normal Lab and tray launches unchanged.
const directApp = process.platform === 'win32' && queued
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp')
app.commandLine.appendSwitch(
  'disable-features',
  (directApp ? 'CalculateNativeWinOcclusion,' : '') +
    'FileSystemAccessAPI,WebBluetooth,WebUSB,WebSerial,DirectSockets,WebOTP',
)
protocol.registerSchemesAsPrivileged(
  ['lab-shell', 'artifact'].map((scheme) => ({
    scheme,
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  })),
)
let lab: Lab, tray: Tray | undefined
function launch(id?: string) {
  if (!id) {
    lab.open()
    return
  }
  if (!lab.agents.agents.size) void lab.discover()
  void lab.windows.launch(id).catch((e) => {
    const issue = lab.db.log(
      'error',
      'Could not open application',
      redact(e),
      lab.db.get('project', id) ? id : undefined,
    )
    lab.changed()
    lab.openIssue(issue.id)
  })
}
if (!app.requestSingleInstanceLock({ profile, id: queued || '', version: app.getVersion() })) app.quit()
else {
  app.on('second-instance', (_e, argv, _cwd, data) => {
    const d = data as { profile: string; id: string; version: string }
    if (d?.profile !== profile) return
    const id = route(argv) || d.id
    if (!lab) {
      queued = id
      return
    }
    if (d.version !== app.getVersion()) {
      lab.open()
      lab.send({
        kind: 'toast',
        text: 'Quit Artifacts Lab from the tray before starting a different version.',
      })
      return
    }
    launch(id)
  })
  app.on('window-all-closed', () => {})
  app.on('activate', () => lab?.open())
  app.on('before-quit', () => {
    if (lab) {
      lab.closing = true
      lab.notices.close()
      lab.broker.flows.shutdown()
      lab.studio.pauseAll()
      for (const id of lab.studio.active) lab.studio.cancel(id)
      void lab.mcp.close()
    }
    tray?.destroy()
  })
  app.on('will-quit', () => lab?.db.close())
  app
    .whenReady()
    .then(async () => {
      if (
        (app.isPackaged || !testRoot) &&
        !(await protectProfile(policy.storage, app.getVersion(), async () => {
          if (process.argv.includes('--lab-background') && !queued) return false
          const result = await dialog.showMessageBox({
            type: 'question',
            title: 'Upgrade ' + profile + ' to Artifacts Lab 2.0?',
            message: 'Back up and upgrade your ' + profile + ' library?',
            detail:
              'Lab will save a private database copy in this profile’s Recovery folder. Existing apps stay paused until you review a 2.0 preview. Permissions, shared access and schedules must be set up again. After upgrading, older Lab versions cannot open this profile. Choose Later to keep the current library unchanged.',
            buttons: ['Later', 'Back up and upgrade'],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
          })
          return result.response === 1
        }))
      ) {
        app.quit()
        return
      }
      Menu.setApplicationMenu(null)
      session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false))
      session.defaultSession.setPermissionCheckHandler(() => false)
      session.defaultSession.on('will-download', (e) => e.preventDefault())
      session.defaultSession.webRequest.onBeforeRequest((d, cb) =>
        cb({
          cancel:
            !d.url.startsWith('lab-shell://ui/') &&
            !d.url.startsWith('lab-shell://guide/') &&
            !d.url.startsWith('data:') &&
            !d.url.startsWith('blob:lab-shell://ui/'),
        }),
      )
      protocol.handle('lab-shell', (req) => {
        const u = new URL(req.url)
        if (u.host === 'guide') {
          const type = new Map([
            ['/index.html', 'text/html'],
            ['/guide.js', 'text/javascript'],
            ['/guide.css', 'text/css'],
          ]).get(u.pathname)
          if (!type) return new Response(null, { status: 404 })
          return new Response(readFileSync(join(__dirname, 'ui', 'guide', u.pathname.slice(1))), {
            headers: {
              'Content-Type': type + '; charset=utf-8',
              'Content-Security-Policy':
                "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src data:; connect-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
            },
          })
        }
        if (
          u.host !== 'ui' ||
          !/^\/(index\.html|frame\.html|assets\/[\w.-]+\.(js|css|woff2))$/.test(u.pathname)
        )
          return new Response(null, { status: 404 })
        const mime = u.pathname.endsWith('.html')
          ? 'text/html'
          : u.pathname.endsWith('.css')
            ? 'text/css'
            : u.pathname.endsWith('.js')
              ? 'text/javascript'
              : 'font/woff2'
        return new Response(
          readFileSync(
            join(__dirname, 'ui', u.pathname === '/frame.html' ? 'index.html' : u.pathname.slice(1)),
          ),
          {
            headers: {
              'Content-Type': mime,
              'Content-Security-Policy':
                "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data: blob:; media-src data:; font-src 'self'; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'",
            },
          },
        )
      })
      if (!queued && process.argv.includes('--lab-login') && !policy.background) {
        app.quit()
        return
      }
      tray = new Tray(join(__dirname, 'icons', 'lab.ico'))
      lab = new Lab(policy, notifier(tray, profile, !!testRoot), isolatedRoot)
      tray.on('click', () => lab.open())
      let signature = ''
      lab.onIssues = (issues) => {
        const key = JSON.stringify(issues.map((x) => [x.id, x.seen, x.severity, x.title]))
        if (key === signature || !tray) return
        signature = key
        const caption = 'Artifacts Lab · ' + profile,
          count = issues.length
        const status = count ? ' · ' + count + ' to review' : ''
        tray.setToolTip(caption + status + (count ? '\n' + issues[0].title : ''))
        tray.setContextMenu(
          Menu.buildFromTemplate([
            { label: caption, enabled: false },
            { label: 'Show Library', click: () => lab.open({ kind: 'navigate', page: 'Library' }) },
            { label: 'Activity' + status, click: () => lab.openIssue() },
            ...issues.slice(0, 4).map((x) => {
              const name =
                profile === 'Personal' && x.appId
                  ? lab.db.get('project', x.appId)?.installed?.manifest.name
                  : undefined
              return {
                label: [name?.slice(0, 28), x.title].filter(Boolean).join(' · ').replaceAll('&', '&&'),
                click: () => lab.openIssue(x.id),
              }
            }),
            { type: 'separator' },
            { label: 'Lab Guide', click: () => lab.guide() },
            { label: 'Quit ' + profile, click: () => app.quit() },
          ]),
        )
      }
      lab.onIssues(lab.issues())
      await lab.start()
      if (!process.argv.includes('--lab-background') || queued) launch(queued)
      else void lab.discover()
      powerMonitor.on('resume', () => lab.broker.tick('resume'))
      powerMonitor.on('unlock-screen', () => lab.broker.tick('unlock'))
      setInterval(() => lab.broker.tick(), 10000).unref()
    })
    .catch((e) => {
      dialog.showErrorBox('Artifacts Lab could not start', redact(e))
      app.exit(1)
    })
}
