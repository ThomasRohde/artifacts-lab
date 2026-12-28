import { rejectCredential, serviceData, forReview, redact } from '../src/agents/process'
import test from 'node:test'
import assert from 'node:assert/strict'
import type { WebContents } from 'electron'
import { chrome, captureVisible } from '../src/desktop/chrome'
import { publicEndpoint, readPublic } from '../src/core/public-data'
import {
  activitySnapshot,
  accountBinding,
  usageBinding,
  usageSnapshot,
  codexCatalog,
} from '../src/agents/codex-services'

test('windows keep a legible frame, and transient preview capture errors retry only while visible', async () => {
  assert.equal(chrome('light').height, 40)
  assert.equal(chrome('dark', '#111122').height, 40)
  assert.equal(chrome('light', '#111122').symbolColor, '#ffffff')
  assert.equal(chrome('dark', '#F9FAFB').symbolColor, '#14161b')
  assert.equal(chrome('light', 'url(https://example.org)').color, '#faf9f6')
  let calls = 0
  const result = { isEmpty: () => false }
  const wc = {
    isDestroyed: () => false,
    capturePage: async () => {
      if (++calls === 1) throw Error('UnknownVizError')
      if (calls === 2) return { isEmpty: () => true }
      return result
    },
  } as unknown as WebContents
  assert.equal(await captureVisible(wc, () => true), result)
  assert.equal(await captureVisible(wc, () => false), undefined)
  assert.equal(calls, 3)
})
test('standard usage windows only, sorted by duration, no invented session, expired reading, credentials or plan costs', () => {
  const now = Date.now(),
    reset = Math.floor(now / 1000) + 4000
  const weekly = { usedPercent: 7, windowDurationMins: 10080, resetsAt: reset }
  const short = { usedPercent: 0, windowDurationMins: 300, resetsAt: reset }
  const bucket = {
    limitId: 'codex',
    primary: { ...weekly, extra: 'private' },
    credits: 'private',
    planType: 'plus',
  }
  const response = {
    accountId: 'private',
    rateLimits: { limitId: 'other' },
    rateLimitsByLimitId: { codex: bucket, other: { primary: short } },
  }
  const s = usageSnapshot(response, 'unknown', now)
  assert.deepEqual(s.windows, [weekly])
  assert.equal(s.rateLimits.primary, null)
  assert.deepEqual(s.rateLimits.secondary, weekly)
  assert.ok(!JSON.stringify(s).includes('private'))
  assert.deepEqual(usageSnapshot({ rateLimits: { ...bucket, secondary: short } }, '', now).windows, [
    short,
    weekly,
  ])
  for (const bad of [
    { usedPercent: 110 },
    { windowDurationMins: 0 },
    { resetsAt: 0 },
    { resetsAt: now },
  ]) {
    assert.throws(
      () => usageSnapshot({ rateLimits: { primary: { ...short, ...bad } } }, '', now),
      /no current/,
    )
  }
  assert.throws(
    () => usageSnapshot({ rateLimits: { limitId: 'other', primary: short } }, '', now),
    /standard/,
  )
  assert.notEqual(usageBinding('same', 'a'), usageBinding('same', 'b'))
  assert.notEqual(
    accountBinding({ userId: 'example' }),
    accountBinding({ userId: 'example', account: { workspaceName: 'work' } }),
  )
})
test('discover only uniquely named, usable read-only services with safe public metadata', () => {
  const entry = {
    name: 'count',
    annotations: { readOnlyHint: true },
    description: 'Fixture only',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
  }
  const provider = { name: 'workbench', tools: { count: entry } }
  assert.equal(codexCatalog([provider], 'owner').length, 1)
  assert.deepEqual(codexCatalog([provider]), [])
  assert.deepEqual(codexCatalog([provider, provider], 'owner'), [])
  for (const bad of [
    { authStatus: 'notLoggedIn' },
    { toolsError: 'x' },
    { runtimeStatus: 'starting' },
    { pluginId: 'plugin' },
  ]) {
    assert.deepEqual(codexCatalog([{ ...provider, ...bad }], 'owner'), [])
  }
  for (const change of [
    { annotations: {} },
    { annotations: { readOnlyHint: true, destructiveHint: true } },
    { name: 'mismatch' },
    { inputSchema: { type: 'object', default: 'sk-fixture-' + 'synthetic'.repeat(4) } },
  ]) {
    assert.deepEqual(
      codexCatalog([{ ...provider, tools: { count: { ...entry, ...change } } }], 'owner'),
      [],
    )
  }
  const a = codexCatalog([provider], 'owner')[0]
  assert.ok(!JSON.stringify(a.public).includes('owner'))
  assert.notEqual(a.fingerprint, codexCatalog([provider], 'changed')[0].fingerprint)
})
test('public data checks TLS destination before dialing and sends only the approved GET', async () => {
  const signal = new AbortController().signal
  for (const url of [
    'http://example.org',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://localhost/',
    'https://demo.local',
    'https://foo:bar@example.org/',
    'https://example.org:8080/',
    'https://example.org/?api_key=private',
    'https://example.org/?t%6fken=x',
    'https://example.org/#private',
    'https://example.org/%0a/',
  ]) {
    assert.throws(() => publicEndpoint(url))
  }
  const url = publicEndpoint('https://Example.org/forecast?city=London')
  const ip = '93.184.216.34'
  let connected = 0
  const receive = async () => {
    connected++
    return '{}'
  }
  for (const unsafe of [
    '0.0.0.0',
    '127.0.0.1',
    '::1',
    '10.0.0.1',
    '172.31.0.1',
    '169.254.169.254',
    '100.64.99.90',
    '192.168.10.1',
    '198.18.1.1',
    '192.0.2.1',
    '203.0.113.1',
    '224.1.1.1',
    '255.255.255.255',
  ]) {
    await assert.rejects(
      readPublic(url, signal, async () => [ip, unsafe], receive),
      /unavailable/,
    )
  }
  assert.equal(connected, 0)
  const data = await readPublic(
    url,
    signal,
    async (host) => {
      assert.equal(host, 'example.org')
      return [ip]
    },
    async (opts) => {
      assert.equal(opts.hostname, ip)
      assert.equal(opts.servername, url.hostname)
      assert.equal(opts.rejectUnauthorized, true)
      assert.equal(opts.agent, false)
      assert.equal(opts.method, 'GET')
      assert.equal(opts.path, '/forecast?city=London')
      assert.ok(!/cookie|authorization|referer/i.test(JSON.stringify(opts.headers)))
      return '{"temp":5}'
    },
  )
  assert.equal(JSON.parse(data).temp, 5)
  const cancel = new AbortController()
  await assert.rejects(
    readPublic(
      url,
      cancel.signal,
      async () => {
        cancel.abort()
        return [ip]
      },
      receive,
    ),
  )
  assert.equal(connected, 0)
})
test('review text is complete, diagnostics are bounded and secrets stay out of service data', () => {
  const data = { prompt: 'x'.repeat(3500), target: 'example@example.org' }
  assert.ok(forReview(JSON.stringify(data)).includes(data.target))
  assert.ok(!redact(JSON.stringify(data)).includes(data.target))
  assert.ok(redact(data.target).includes('[account]'))
  assert.throws(() =>
    serviceData({ type: 'object', properties: { api_key: { default: 'fixture-password' } } }),
  )
  assert.throws(() => serviceData({ nested: { accessToken: 'fixture only' } }))
  assert.throws(() => serviceData('Bearer abcdefghijklmnop'))
  assert.throws(() => serviceData('eyJ' + 'x'.repeat(40)))
  assert.throws(() => serviceData('prefixeyJ12345678.content123.signature1234'))
  assert.doesNotThrow(() =>
    serviceData({ preview: 'data:image/jpeg;base64,/9j/AAAAeyJ' + 'A'.repeat(60) }),
  )
  assert.doesNotThrow(() => serviceData({ count: 3, account: 'provider' }))
})

test('token activity exposes only valid counts and calendar dates, never gaps as zero or account fields', () => {
  const now = Date.parse('2026-12-27T18:00:00Z')
  const result = activitySnapshot(
    {
      summary: {
        lifetimeTokens: 9876,
        peakDailyTokens: 0,
        longestRunningTurnSec: -1,
        currentStreakDays: null,
        longestStreakDays: '5',
        opaque: 'sensitive',
      },
      threadUsage: { sensitive: 'hidden' },
      dailyUsageBuckets: [
        { startDate: '2026-12-27', tokens: 18, name: 'hidden' },
        { startDate: '2026-12-25', tokens: 0 },
        { startDate: '2026-12-25', tokens: 0 },
        { startDate: '2026-12-24', tokens: 4 },
        { startDate: '2026-12-24', tokens: 12 },
        { startDate: '2026-12-22', tokens: -12 },
        { startDate: '2026-12-21', tokens: 1.9 },
        { startDate: '2026-02-29', tokens: 4 },
        { startDate: '2026-00-05', tokens: 2 },
        { startDate: '2027-04-04', tokens: 3 },
        { startDate: '2026-11-30', tokens: Number.MAX_SAFE_INTEGER + 1 },
      ],
    },
    0,
    now,
  )
  assert.deepEqual(result, {
    at: new Date(now).toISOString(),
    summary: {
      lifetimeTokens: 9876,
      peakDailyTokens: 0,
      longestRunningTurnSec: null,
      currentStreakDays: null,
      longestStreakDays: null,
    },
    dailyUsageBuckets: [
      { startDate: '2026-12-25', tokens: 0 },
      { startDate: '2026-12-27', tokens: 18 },
    ],
    availableResets: 0,
  })
  const noDates = activitySnapshot({ summary: { currentStreakDays: 0 }, dailyUsageBuckets: null }, -2)
  assert.deepEqual(noDates.dailyUsageBuckets, [])
  assert.equal(noDates.availableResets, null)
  assert.throws(() => activitySnapshot({ summary: null, dailyUsageBuckets: null }), /no token activity/)
  const dates = Array.from({ length: 400 }, (_, i) => ({
    tokens: 400 - i,
    startDate: new Date(now - i * 86400000).toISOString().slice(0, 10),
  }))
  assert.equal(activitySnapshot({ dailyUsageBuckets: dates }).dailyUsageBuckets.length, 366)
})

test('redacts private key material, headers, recognized bearer tokens and signed links before diagnostics or export', () => {
  const secret = 'only-a-synthetic-value'
  for (const sample of [
    'Authorization: Bearer ' + secret,
    'https://storage.example/file?X-Amz-Signature=' + secret,
    'https://storage.example/file?sig=' + secret,
    '-----BEGIN PRIVATE KEY-----\n' + secret,
    'ya29.' + secret,
    'eyJ123456.' + secret + '.someSignature',
  ]) {
    assert.throws(() => rejectCredential(sample))
    assert.ok(!redact(sample).includes(secret))
    assert.ok(!forReview(sample).includes(secret))
  }
  assert.doesNotThrow(() => rejectCredential('Display a label explaining the Authorization step.'))
})
