import { chromium } from 'playwright'
import { once } from 'node:events'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'

export async function browserWork(root, options = {}) {
  const home = join(root, 'Browser Work')
  mkdirSync(home, { recursive: true })
  const policy = join(home, 'fixture-policy.json')
  writeFileSync(policy, JSON.stringify(options.policy || {}))
  const env = {
    ...process.env,
    LOCALAPPDATA: join(root, 'legacy'),
    ARTIFACTS_LAB_WORK_POLICY: policy,
    ARTIFACTS_LAB_WORK_HOME: home,
  }
  for (const k of Object.keys(env))
    if (/TOKEN|SECRET|API.?KEY|PASSWORD|PRIVATE_KEY|WORK_KEYS?/i.test(k)) delete env[k]
  if (options.local) delete env.ARTIFACTS_LAB_WORK_POLICY
  if (options.copilot)
    Object.assign(env, {
      HOME: root,
      USERPROFILE: root,
      APPDATA: join(root, 'roaming'),
      COPILOT_HOME: join(root, '.copilot'),
      PATH: [
        join(root, 'untrusted', '.bin'),
        join(root, 'other', 'copilot-shim'),
        join(root, 'cli'),
      ].join(';'),
      GH_TOKEN: 'synthetic-ignored',
      OPENAI_API_KEY: 'synthetic-ignored',
    })
  if (options.studioKey) env.ARTIFACTS_LAB_WORK_OPENAI_KEY = options.studioKey
  const child = spawn(
    process.execPath,
    [
      ...(options.syntheticAgent ? ['--require', resolve('tests/registry/agent-fixture.cjs')] : []),
      ...(options.copilot ? ['--require', resolve('tests/registry/copilot-fixture.cjs')] : []),
      resolve('out/work/host.cjs'),
      '--no-open',
    ],
    {
      cwd: home,
      env,
      windowsHide: true,
    },
  )
  const url = new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(Error('No browser address. Build Work first.')), 10000)
    child.stdout.on('data', (data) => {
      const address = String(data).match(/http:\/\/127\.0\.0\.1:\d+/)
      if (address) {
        clearTimeout(timer)
        ok(address[0])
      }
    })
    child.stderr.on('data', (data) => console.error(String(data).slice(0, 200)))
    child.once('exit', () => {
      clearTimeout(timer)
      fail(Error('Work stopped'))
    })
  })
  let browser
  const stop = async () => {
    if (child.exitCode !== null) return
    const exited = once(child, 'exit')
    child.stdin.end('stop\n')
    const timer = setTimeout(() => child.kill(), 5500)
    await exited
    clearTimeout(timer)
  }
  async function close() {
    try {
      await browser?.close()
    } finally {
      await stop()
    }
  }
  try {
    const origin = await url
    browser = await chromium.launch({ channel: options.channel || 'msedge', headless: true })
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
    page.setDefaultTimeout(7500)
    await page.goto(origin)
    await page.waitForFunction(() => document.querySelector('.workPair strong')?.textContent.length > 7)
    child.stdin.write((await page.locator('.workPair strong').textContent()).replaceAll(' ', '') + '\n')
    await page.getByRole('button', { name: 'Settings', exact: true }).first().waitFor()
    const call = (key, value = null) =>
      page.evaluate(async ([key, value]) => await window.desktop.call(key, value), [key, value])
    const hostCall = (key, value = null) =>
      page.evaluate(
        async ([key, value]) => {
          const response = await fetch('/call', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Lab-Work': '4',
              'X-Lab-Tab': crypto.randomUUID(),
              Authorization: 'Bearer ' + sessionStorage.getItem('work-session'),
            },
            body: JSON.stringify({ key, value }),
          })
          const body = await response.json()
          if (!response.ok) throw Error(body.error)
          return body.value
        },
        [key, value],
      )
    return {
      origin,
      page,
      close,
      stop,
      child,
      call,
      hostCall,
      state: () => call('snapshot'),
      click: (name) => page.getByRole('button', { name, exact: true }).first().click(),
      shot: (name) =>
        page.screenshot({ animations: 'disabled', path: join('.local/w4', name + '.png') }),
    }
  } catch (e) {
    await close()
    throw e
  }
}
