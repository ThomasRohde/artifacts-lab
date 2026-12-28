import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { cleanEnv } from '../agents/process'
import { stop } from '../contracts/errors'
import { opaque } from './meter'
const run = promisify(execFile)
const github = () =>
  [process.env['ProgramFiles'], process.env['ProgramFiles(x86)']]
    .filter(Boolean)
    .map((base) => join(base!, 'GitHub CLI', 'gh.exe'))
    .find((path) => existsSync(path))
export const githubInstalled = () => !!github()
async function api(endpoint: string, query: string | undefined, signal: AbortSignal) {
  const exe = github()
  if (!exe) stop('UNAVAILABLE')
  const options = {
    env: { ...cleanEnv(), GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' },
    windowsHide: true,
    timeout: 14000,
    maxBuffer: 3300000,
    signal,
    encoding: 'utf8' as const,
  }
  try {
    const { stdout } = await run(
      exe,
      [
        'api',
        '--hostname',
        'github.com',
        '--method',
        'GET',
        endpoint,
        ...(query ? ['--jq', query] : []),
      ],
      options,
    )
    signal.throwIfAborted()
    return stdout.trim()
  } catch {
    signal.throwIfAborted()
    stop('SIGN_IN', 'Could not confirm access. Check GitHub sign-in and repository permissions.')
  }
}
export async function inspectGithub(signal: AbortSignal) {
  // Read account identity only. Never request auth token output from the CLI.
  const id = await api('user', '.id', signal)
  if (!/^\d+$/.test(id)) stop('SIGN_IN')
  return opaque('GitHub CLI', id)
}
export async function githubIssues(
  owner: string,
  repo: string,
  state: string,
  limit: number,
  signal: AbortSignal,
) {
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repo) ||
    repo.includes('..') ||
    !['open', 'closed', 'all'].includes(state) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  )
    stop('INVALID')
  if ((await inspectGithub(signal)) !== owner) stop('CHANGED')
  const data = await api(
    'repos/' + repo + '/issues?per_page=' + limit + '&state=' + state,
    undefined,
    signal,
  )
  if ((await inspectGithub(signal)) !== owner) stop('CHANGED')
  return JSON.parse(data)
}
