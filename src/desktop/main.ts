import { app, protocol, session, Menu, Tray, powerMonitor, dialog } from 'electron'
import { join, resolve, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, readFileSync } from 'node:fs'
import { checkProfilePaths, entryPoint, launchReceipt } from '../core/launch'
import { hostAppId } from '../core/launch-links'
import { notifier } from './notifications'
import { protectProfile } from '../core/profile-upgrade'
import { Lab } from './lab'
import { policyFor } from '../core/policy'
import { redact } from '../agents/process'
app.enableSandbox()
app.setName('Artifacts Lab')
function bootstrap() {
  try {
    const { profile, npm } = entryPoint(process.argv.slice(1))
    if (profile === 'Work')
      throw Error(
        'Work now opens in your browser. Run npx artifacts-lab@4 and use Settings to review the old Work library. To open it in the previous edition, use npx artifacts-lab@3 --profile work.',
      )
    const receipt = npm ? process.env.ARTIFACTS_LAB_RECEIPT : undefined
    delete process.env.ARTIFACTS_LAB_RECEIPT
    const testRoot = process.env.ARTIFACTS_LAB_TEST_ROOT
    if (testRoot && !/^ArtifactsLab-test-[\w-]+$/i.test(relative(tmpdir(), resolve(testRoot))))
      throw Error('Invalid isolated test directory')
    const installedRoot = join(process.env.LOCALAPPDATA!, 'Artifacts Lab')
    const isolatedRoot = testRoot || (!app.isPackaged ? join(installedRoot, 'Development') : undefined)
    const base = isolatedRoot || installedRoot
    checkProfilePaths(base, profile)
    const policy = policyFor(profile, base)
    const root = join(policy.storage, 'Shell')
    mkdirSync(root, { recursive: true })
    app.setPath('userData', root)
    app.setPath('sessionData', root)
    app.setPath('crashDumps', join(root, 'CrashDumps'))
    app.setAppLogsPath(join(root, 'Logs'))
    app.setAppUserModelId(hostAppId(profile, isolatedRoot))

    return { profile, npm, receipt, testRoot, isolatedRoot, policy }
  } catch (error) {
    dialog.showErrorBox(
      'Artifacts Lab could not open this profile',
      redact(error) +
        '\nCheck the profile name, local folder access and organization policy. No other profile was opened.',
    )
    process.exit(1)
  }
}
const { profile, npm, receipt, testRoot, isolatedRoot, policy } = bootstrap()
const route = (argv: string[]) => argv.find((s) => /^--lab-app=[a-f0-9-]{36}$/.test(s))?.slice(10)
let queued = route(process.argv)
// Windows can keep a newly revealed app marked as covered and suppress its
// frames. Library and tray processes also own installed app windows, even
// when no app was requested on their initial command line.
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp')
app.commandLine.appendSwitch(
  'disable-features',
  (process.platform === 'win32' ? 'CalculateNativeWinOcclusion,' : '') +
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
const request = { profile, npm, receipt, id: queued || '', version: app.getVersion() }
const pending = new Set([receipt])
let conflict = false
if (!app.requestSingleInstanceLock(request)) app.quit()
else {
  app.on('second-instance', (_e, argv, _cwd, data) => {
    const d = data as typeof request
    if (d?.profile !== profile) return
    if (argv.includes('--lab-gateway-wake')) return
    if (d.version !== request.version || Boolean(d.npm) !== npm) {
      launchReceipt(d.receipt, 'conflict')
      conflict = true
      if (lab) showConflict()
      return
    }
    const id = route(argv) || d.id
    if (!lab) {
      queued = id
      if (d.receipt) pending.add(d.receipt)
      return
    }
    launch(id)
    launchReceipt(d.receipt, 'ready')
  })
  function showConflict() {
    lab.open()
    lab.send({
      kind: 'toast',
      text:
        'Quit ' +
        profile +
        ' from the tray before starting a different version or switching between npm and Windows Setup.',
    })
    conflict = false
  }
  app.on('window-all-closed', () => {})
  app.on('activate', () => lab?.open())
  app.on('before-quit', () => {
    if (lab) {
      lab.closing = true
      lab.external.close()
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
        for (const id of pending) launchReceipt(id, 'cancelled')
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
      if (
        !queued &&
        (process.argv.includes('--lab-login') || process.argv.includes('--lab-gateway-wake')) &&
        !policy.background
      ) {
        app.quit()
        return
      }
      tray = new Tray(join(__dirname, 'icons', 'lab.ico'))
      lab = new Lab(policy, notifier(tray, profile, !!testRoot, npm), isolatedRoot, npm)
      if (
        process.argv.includes('--lab-gateway-wake') &&
        (!lab.broker.gateway.router.settings.wake || !lab.broker.gateway.router.settings.enabled || npm)
      ) {
        app.quit()
        return
      }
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
      if (conflict) showConflict()
      for (const id of pending) launchReceipt(id, 'ready')
      pending.clear()
      powerMonitor.on('resume', () => lab.broker.tick('resume'))
      powerMonitor.on('unlock-screen', () => lab.broker.tick('unlock'))
      setInterval(() => lab.broker.tick(), 10000).unref()
    })
    .catch((e) => {
      for (const id of pending) launchReceipt(id, 'failed')
      dialog.showErrorBox('Artifacts Lab could not start', redact(e))
      app.exit(1)
    })
}
