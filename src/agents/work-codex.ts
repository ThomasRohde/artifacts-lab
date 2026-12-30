import { existsSync, lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Policy } from '../shared/profile'
import { cleanEnv } from './process'

// A separate, explicitly provisioned keyring entry is required. Never search Desktop's home.
export function workCodex(policy: Policy | undefined, cwd: string) {
  if (policy?.profile !== 'Work') return
  const allowed = policy.workCodex
  if (!allowed || !policy.providers.includes('codex'))
    throw Error('Codex is unavailable in this library.')
  const home = join(policy.storage, 'CodexAccount')
  const location = join(home, '.codex')
  const local = join(home, 'Local'),
    roaming = join(home, 'Roaming')
  for (const path of [home, location, local, roaming]) {
    mkdirSync(path, { recursive: true })
    if (
      lstatSync(path).isSymbolicLink() ||
      realpathSync.native(path).toLowerCase() !== resolve(path).toLowerCase()
    )
      throw Error('Use an unlinked, separate Codex home.')
  }
  for (const name of ['config.toml', 'auth.json', 'hooks.json'])
    if (existsSync(join(location, name)))
      throw Error(
        'The dedicated Codex home must use an OS keyring with no local configuration or hooks.',
      )
  const env = {
    ...cleanEnv(),
    CODEX_HOME: location,
    USERPROFILE: home,
    HOME: home,
    HOMEDRIVE: home.slice(0, 2),
    HOMEPATH: home.slice(2),
    LOCALAPPDATA: local,
    APPDATA: roaming,
    TEMP: cwd,
    TMP: cwd,
    PATH: join(process.env.SYSTEMROOT!, 'System32'),
  }
  return {
    path: allowed.path,
    env,
    options: [
      '-c',
      'forced_chatgpt_workspace_id=' + JSON.stringify(allowed.workspace),
      '-c',
      'cli_auth_credentials_store="keyring"',
      '-c',
      'analytics.enabled=false',
      '-c',
      'feedback.enabled=false',
      '-c',
      'check_for_update_on_startup=false',
    ],
    verify(owner: string | undefined) {
      if (!owner || owner !== allowed.binding)
        throw Error('Codex does not match the configured Codex identity. No request was sent.')
    },
  }
}
