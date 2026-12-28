import { app, shell } from 'electron'
import { spawn } from 'node:child_process'
import { join, dirname } from 'node:path'
import { readFileSync } from 'node:fs'
import {
  checkLatest,
  cleanUpdates,
  downloadUpdate,
  releases,
  verifyInstaller,
  type Candidate,
} from '../core/updates'
import type { UpdateState } from '../shared/types'
import type { Lab } from './lab'

const day = 86400000
function registered(testRoot?: string) {
  try {
    const versions = join(testRoot || process.env.LOCALAPPDATA!, 'Programs', 'Artifacts Lab', 'Versions')
    if (dirname(dirname(process.execPath)).toLowerCase() !== versions.toLowerCase()) return false
    const programs = testRoot
      ? join(testRoot, 'Start Menu')
      : join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    const link = shell.readShortcutLink(join(programs, 'Artifacts Lab', 'Artifacts Lab.lnk'))
    return (
      link.target.toLowerCase() === process.execPath.toLowerCase() &&
      link.args === '--lab-profile=Personal'
    )
  } catch {
    return false
  }
}
export class LabUpdates {
  state: UpdateState = { status: 'idle' }
  private release?: Candidate
  private file?: string
  private folder: string
  static forInstallation(lab: Lab, testRoot?: string) {
    if (!app.isPackaged || lab.policy.profile !== 'Personal' || !registered(testRoot)) return
    const data = JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8'))
    if (data.githubRelease !== true) return
    return new LabUpdates(lab, testRoot)
  }
  private constructor(
    private lab: Lab,
    private testRoot?: string,
  ) {
    this.folder = join(lab.policy.storage, 'Updates')
    try {
      cleanUpdates(this.folder)
    } catch {
      /* Retry cleanup before the next download. */
    }
    if (!testRoot) {
      setTimeout(() => this.scheduled(), 12000).unref()
      setInterval(() => this.scheduled(), 3600000).unref()
    }
  }
  private scheduled() {
    if (this.lab.closing || !registered() || !['idle', 'current', 'error'].includes(this.state.status))
      return
    const s = this.lab.db.settings()
    const due =
      !s.updateCheckedAt || Date.now() - s.updateCheckedAt >= day || s.updateCheckedAt > Date.now()
    if (
      s.autoUpdates !== false &&
      (due || (this.state.status === 'idle' && s.updatePending && s.updatePending !== app.getVersion()))
    )
      void this.run('check').catch(() => {})
  }
  private show(state: UpdateState) {
    this.state = state
    this.lab.changed()
  }
  private busy() {
    return (
      this.lab.closing ||
      this.lab.studio.busy ||
      this.lab.broker.busy ||
      this.lab.broker.flows.inProgress ||
      this.lab.windows.openIds.length > 0
    )
  }
  async run(action: 'check' | 'download' | 'install' | 'update' | 'notes'): Promise<void> {
    if (!registered(this.testRoot)) throw Error('Open the current Artifacts Lab from Start.')
    if (action === 'notes')
      return shell.openExternal(releases + '/tag/v' + (this.release?.version || app.getVersion()))
    if (['checking', 'downloading', 'starting'].includes(this.state.status)) return
    const release = this.release
    if (action === 'update' && release) {
      // Only a user click starts an install. If work starts during download,
      // keep the verified file ready and wait for another explicit click.
      if (this.state.status === 'available') await this.run('download')
      if (!this.lab.closing && this.release === release && this.state.status === 'ready')
        await this.run('install')
      return
    }
    if (action === 'check') {
      if (this.state.status === 'ready') return
      this.show({ status: 'checking' })
      try {
        this.release = await checkLatest(app.getVersion())
        if (this.lab.closing) return
        this.lab.db.saveSettings({
          ...this.lab.db.settings(),
          updateCheckedAt: Date.now(),
          updatePending: this.release?.version,
        })
        this.show(
          this.release ? { status: 'available', version: this.release.version } : { status: 'current' },
        )
      } catch (e) {
        this.show({
          status: 'error',
          error:
            e instanceof Error &&
            (e.name === 'ZodError' ||
              /release asset|verification files|release tag|release metadata/.test(e.message))
              ? 'The release files could not be verified. Open Release notes for details. Nothing was installed.'
              : 'Could not reach GitHub. Check your connection or open Release notes.',
        })
      }
      return
    }
    if (!release) return
    const version = release.version
    if (action === 'download' && this.state.status === 'available') {
      const progress = (percent: number) => this.show({ status: 'downloading', version, percent })
      progress(0)
      try {
        cleanUpdates(this.folder)
        this.file = await downloadUpdate(release, this.folder, progress)
        this.show({ status: 'ready', version })
      } catch {
        this.show({
          status: 'error',
          error: 'The download or signature check failed. Nothing was installed. Check again to retry.',
        })
      }
      return
    }
    if (action !== 'install' || this.state.status !== 'ready' || !this.file) return
    const wait = () =>
      this.show({
        status: 'ready',
        version,
        error: 'Close your apps and finish active requests or approvals first.',
      })
    if (this.busy()) return wait()
    this.show({ status: 'starting', version })
    try {
      await verifyInstaller(this.file, release)
      if (this.busy()) return wait()
      if (!registered(this.testRoot)) throw Error('Installation changed')
      if (this.lab.closing) return
      const exe = this.file
      await new Promise<void>((ok, fail) => {
        const child = spawn(exe, ['/LabUpdateFrom=' + app.getVersion()], {
          cwd: this.folder,
          detached: true,
          stdio: 'ignore',
        })
        child.once('error', fail)
        child.once('spawn', () => {
          child.unref()
          ok()
        })
      })
      app.quit()
    } catch {
      this.show({
        status: 'error',
        error: 'Could not verify or open setup. Check again for a fresh download.',
      })
    }
  }
}
