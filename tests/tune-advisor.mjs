// The generated artifact has one TSX entry point. Test its real pure rules without
// rendering it or giving test fixtures access to Lab credentials or native tools.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
const src = readFileSync('apps/tune/app.tsx', 'utf8')
function section(start, end) {
  const i = src.indexOf(start),
    j = src.indexOf(end, i + 1)
  assert(i >= 0 && j > i, 'Rule section must exist')
  return src.slice(i, j)
}
const core = [
  section('const fmt =', 'const change ='),
  section('// Begin Tune evidence rules', '// End Tune evidence rules'),
  section('// Begin workstation rules', '// End workstation rules'),
  section('const newBook', 'function useAdvisor'),
  section('// Begin optional agent boundary', '// End optional agent boundary'),
].join('\n')
const { code } = transformSync(
  core +
    '\nexport {samples,pathStats,routeFinding,comparePaths,pathMatch,projectEvidence,visibleProcesses,storageTrend,workStats,sameWork,compareWork,baseline,suggest,newBook,trimHistory,activeModel,routeKey,describeEvidence,verifyResponse,aiError,questions,privacyIssue,advisorInstructions,replySchema}',
  { loader: 'tsx', format: 'esm' },
)
const R = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
const good = () => ({
  at: '2026-03-31T12:00:00Z',
  ms: 10200,
  known: true,
  defaults: 1,
  kind: 'Wi-Fi',
  ipv4: true,
  ipv6: false,
  route: 'A',
  index: 2,
  multiple: false,
  service: 'github',
  radio: { quality: 89 },
  power: 'AC',
  load: 20,
  endLoad: 17,
  reason: '',
  vpn: false,
  proxy: 'Direct',
  gateway: [3, 2, 2, 4, 1],
  reference: site(),
  target: site(),
})
function site(time = 95) {
  return {
    dns: [25, 2, 1].map((ms) => ({ ms, v4: true })),
    https: [0, 1, 2].map((n) => ({ status: 200, total: time + n, tcp: 10, tls: 35, wait: 50 })),
    echo: [15, 15, 12, 16, 14],
  }
}
function trial(label, delta, code, level) {
  test('Path · ' + label, () => {
    const n = good()
    delta(n)
    const d = R.routeFinding(n)
    assert.equal(d.code, 'path.' + code)
    if (level) assert.equal(d.level, level)
    for (const k of ['fact', 'why', 'next', 'verify', 'confidence'])
      assert.ok(d[k] && !/undefined|NaN|Infinity/.test(d[k]))
  })
}
trial('healthy short run', () => {}, 'clear', 'healthy')
trial(
  'offline, not diagnosed from a missed ping',
  (n) => {
    n.defaults = 0
  },
  'offline',
)
trial(
  'unavailable counters',
  (n) => {
    n.known = false
  },
  'unknown',
)
trial(
  'VPN or tunnel',
  (n) => {
    n.vpn = true
  },
  'managed',
  'unknown',
)
trial(
  'proxy policy',
  (n) => {
    n.reason = 'proxy'
  },
  'managed',
  'unknown',
)
trial(
  'multiple adapters with competing routes',
  (n) => {
    n.multiple = true
  },
  'managed',
)
trial(
  'route changed',
  (n) => {
    n.reason = 'changed'
  },
  'managed',
)
trial(
  'weak radio and slow gateway',
  (n) => {
    n.radio.quality = 30
    n.gateway = [25, 80, 40, 70, 30]
  },
  'weak',
)
trial(
  'no radio statistics with local info only',
  (n) => {
    n.radio = null
    n.service = 'local'
  },
  'local',
)
trial(
  'gateway delay',
  (n) => {
    n.gateway = [60, 80, 80, 67, 60]
  },
  'local-delay',
)
trial(
  'one gateway spike is not persistent',
  (n) => {
    n.gateway = [1, 1, 1, 1, 43]
  },
  'clear',
)
trial(
  'intermittent echo replies',
  (n) => {
    n.gateway[2] = null
  },
  'variable',
)
trial(
  'filtered ICMP, successful HTTPS',
  (n) => {
    n.gateway = Array(5).fill(null)
    n.reference.echo = Array(5).fill(null)
  },
  'filtered',
)
trial(
  'slow configured resolver',
  (n) => {
    for (const r of [n.reference, n.target]) r.dns = [190, 210, 220].map((ms) => ({ ms }))
  },
  'dns',
)
trial(
  'only initial DNS lookup cold',
  (n) => {
    n.reference.dns[0].ms = 220
  },
  'clear',
)
trial(
  'a nonpublic answer aborts a site',
  (n) => {
    n.target = { dns: [{ ms: null, error: 'Non-public answer' }], echo: [], https: [] }
  },
  'restricted',
)
trial(
  'service-specific delay',
  (n) => {
    n.target = site(1350)
  },
  'site',
)
trial(
  'reference site failed',
  (n) => {
    n.reference.https.forEach((x) => {
      x.status = 503
    })
  },
  'site',
)
trial(
  'both sites slow',
  (n) => {
    n.reference = site(800)
    n.target = site(770)
  },
  'upstream',
)
trial(
  'unavailable external measurements',
  (n) => {
    n.target = null
  },
  'incomplete',
  'unknown',
)
trial(
  'TLS failure',
  (n) => {
    n.target.https[1] = { total: null, status: null, error: 'TLS validation failed' }
  },
  'partial',
  'check',
)
trial(
  'no trusted time for an unreachable router',
  (n) => {
    n.gateway = []
  },
  'filtered',
)
test('Jitter only counts adjacent replies. Comparisons explain changes in conditions', () => {
  const s = R.samples([2, 4, null, 80, 80])
  assert.equal(s.jitter, 1)
  assert.equal(s.n, 4)
  assert.equal(s.median, 42)
  assert.equal(s.miss, 1)
  for (const alt of [
    { route: 'B' },
    { load: 95 },
    { power: 'Battery' },
    { power: 'Unknown' },
    { service: 'learn' },
    { ms: 90000 },
    { ipv6: true },
  ]) {
    assert.match(R.comparePaths(good(), { ...good(), ...alt }), /Inconclusive/)
  }
  assert.match(R.comparePaths(good(), good()), /No clear change/)
  assert.match(
    R.comparePaths({ ...good(), target: site(1200) }, good()),
    /faster.*cannot establish cause/,
  )
})

trial(
  'one truncated set of HTTP timings',
  (n) => {
    n.target.https[0].total = null
  },
  'partial',
  'check',
)
trial(
  'only one echo sample',
  (n) => {
    n.gateway = [1]
  },
  'filtered',
  'check',
)
trial(
  'missing DNS samples',
  (n) => {
    n.target.dns = []
  },
  'partial',
  'check',
)
trial(
  'one large gateway outlier',
  (n) => {
    n.gateway = [2, 2, 2, 2, 250]
  },
  'clear',
)
const day = 86400000,
  now = Date.now()
const task = { name: 'node', pid: 42, bytes: 1024 ** 3, age: 4, cpu: 28, parentGone: false }
function windowData(values = {}, extra = {}) {
  const power = { power: 'AC', mode: 'Balanced', plan: 'Balanced', battery: 65 }
  return {
    window: 'focus',
    ramMB: 32000,
    cores: 8,
    power,
    endPower: { ...power },
    tasks: [{ ...task }],
    disk: { available: 225e9, free: 225e9, total: 1e12 },
    points: Array.from({ length: 30 }, (_, i) => ({
      elapsed: (i + 1) * 1000,
      available: 7600,
      cpu: 37,
      outgoing: 2,
      incoming: 100,
      diskMs: 1,
      queue: 0,
      commit: 65,
      ...values,
    })),
    ...extra,
  }
}
const row = (work = windowData(), at = now) => ({
  work,
  at,
  id: 'P' + at.toString(36).toUpperCase(),
  kind: 'work',
  rule: '2.0.0',
})
const findings = (work, rest = {}, snapshot) =>
  R.suggest({ ...R.newBook(), rows: [row(work)], ...rest }, snapshot, now)
test('Local advisor · healthy activity and one brief spike are not sustained pressure', () => {
  const normal = windowData()
  assert.ok(findings(normal).every((x) => x.level === 'healthy'))
  normal.points[5].cpu = 100
  normal.points[5].available = 35
  normal.points[5].diskMs = 500
  assert.ok(!findings(normal).some((x) => x.level === 'attention'))
  assert.equal(findings(normal).find((x) => x.code === 'pc.cpuWindow').level, 'check')
  assert.deepEqual(R.suggest(R.newBook(), undefined, now), [])
})
test('Local advisor · short, missing counters and repeated paging have different outcomes', () => {
  const empty = windowData({ available: null, commit: null, cpu: null, diskMs: null })
  assert.deepEqual(
    findings(empty)
      .filter((x) => x.page === 'Performance')
      .map((x) => x.level),
    ['unknown', 'unknown'],
  )
  const hot = windowData({ cpu: 95, available: 512, diskMs: 40, outgoing: 170 })
  const list = findings(hot)
  assert.ok(list.every((x, i) => !i || list[i - 1].rank >= x.rank))
  assert.equal(list.find((x) => x.code === 'pc.memory').confidence, 'Strong')
  assert.equal(list.find((x) => x.code === 'pc.memory').action, 'focus')
  assert.equal(list.find((x) => x.code === 'pc.disk').level, 'attention')
  assert.equal(list.find((x) => x.code === 'pc.cpu').confidence, 'Moderate')
  assert.ok(list.every((x) => x.verify && x.why && x.fact && x.next && x.cost))
  assert.equal(
    findings(hot, { rows: [row(hot), row(hot, now - 300000)] }).find((x) => x.code === 'pc.cpu')
      .confidence,
    'Strong',
  )
  hot.points = hot.points.slice(0, 4)
  assert.ok(!findings(hot).some((x) => x.level === 'attention'))
})
test('Local advisor · missing parent needs duration, age, working set and low use, with uncertainty', () => {
  const idle = windowData({}, { tasks: [{ ...task, parentGone: true, cpu: 0.02 }] })
  const hint = () => findings(idle).find((x) => x.code === 'pc.devWaiting')
  assert.equal(hint().confidence, 'Limited')
  assert.match(hint().why, /detached/)
  assert.equal(
    findings(idle, { expected: ['node'] }).find((x) => x.code === 'pc.devWaiting').marked.mode,
    'Expected',
  )
  idle.tasks[0].parentGone = null
  assert.equal(hint(), undefined)
})
test('Local advisor · expected process must contribute substantially, marks expire, history is not live', () => {
  const w = windowData({ cpu: 96 }),
    cpu = (extra) => findings(w, extra).find((x) => x.code === 'pc.cpu')
  assert.equal(cpu({ expected: ['node'] }).marked.mode, 'Expected')
  w.tasks[0].cpu = 1
  assert.equal(cpu({ expected: ['node'] }).marked, undefined)
  assert.equal(cpu({ rows: [row(w, now - 16 * 60000)] }).stale, true)
  const m = { id: row().id, code: 'pc.cpu', mode: 'Dismissed', until: now + day }
  assert.equal(cpu({ marks: [m] }).marked.mode, 'Dismissed')
  for (const entry of [
    { ...m, id: 'OTHER' },
    { ...m, mode: 'Snoozed', until: now - 1 },
  ])
    assert.equal(cpu({ marks: [entry] }).marked, undefined)
})
test('Local advisor · only matching power, workload, hardware and sample span inform the baseline', () => {
  const a = windowData({ cpu: 70 })
  const b = windowData({ cpu: 40 })
  const historical = [0, 1, 2, 3].map((d) => row(windowData({ cpu: 32 + d }), now - d * day))
  assert.match(R.compareWork(a, b), /More headroom.*cannot establish cause/)
  for (const change of ['Different workload', 'Finished a build', 'Changed power mode']) {
    assert.match(R.compareWork(a, b, change), /Inconclusive.*you reported/)
    const noted = { ...historical[1], change }
    assert.equal(R.baseline(noted, historical).n, 0)
    assert.equal(R.baseline(historical[0], [noted, ...historical.slice(2)]).n, 1)
    assert.ok(
      !R.describeEvidence([noted, ...historical.slice(2)], [], 'overview', now).some(
        (x) => x.area === 'comparable performance',
      ),
    )
  }
  const changed = [
    { ...a, power: { ...a.power, power: 'Battery' } },
    { ...a, endPower: { ...a.endPower, plan: 'Power saver' } },
    { ...a, window: 'watch' },
    { ...a, tasks: [{ ...task, name: 'chrome' }] },
    { ...a, cores: 16 },
    { ...a, points: a.points.slice(0, 8) },
    { ...a, power: { ...a.power, mode: 'Unreported' }, endPower: { ...a.power, mode: 'Unreported' } },
  ]
  for (const d of changed) assert.match(R.compareWork(a, d), /Inconclusive/)
  assert.equal(R.baseline(historical[0], historical.slice(0, 3)).cpu, null)
  const prev = R.baseline(historical[0], [
    ...historical,
    row(a, now - 32 * day),
    ...changed.map((d) => row(d, now - day)),
  ])
  assert.equal(prev.n, 3)
  assert.equal(prev.cpu, 34)
  assert.match(R.compareWork(a, windowData({ available: null })), /Too few/)
})
test('Local advisor · separate firmware notices, unavailable boot log, audio and repeated application faults', () => {
  const rows = [
    {
      kind: 'power',
      at: now,
      id: 'B123456',
      power: {
        state: { power: 'AC', mode: 'Balanced' },
        batteries: [{ design: 65, full: 68 }],
        limited: { count: 5, days: 2 },
      },
    },
    { kind: 'startup', at: now, id: 'S123456', startup: { boot: { ok: false, samples: [] }, count: 8 } },
    {
      kind: 'reliability',
      at: now,
      id: 'R123456',
      reliability: {
        groups: [{ name: 'sample', count: 3, days: 2 }],
        errors: 3,
        hangs: null,
        restarts: { count: 1 },
        audio: { muted: true },
        devices: { total: 0, disabled: 1 },
      },
    },
  ]
  const s = findings(null, { rows }),
    get = (key) => s.find((x) => x.code === key)
  assert.match(get('energy.limit').why, /cannot establish overheating/)
  assert.equal(get('energy.capacity'), undefined)
  assert.equal(get('boot.compare').level, 'unknown')
  assert.ok(get('stability.restart') && get('stability.crash') && get('stability.partial'))
  assert.match(get('stability.mute').verify, /listener/)
  assert.equal(get('stability.device'), undefined)
})
test('Retention · fixed entry limits, age cutoff, and byte growth without truncating samples', async (t) => {
  const sample = row()
  const book = R.newBook()
  const normal = {
    ...book,
    rows: Array(70).fill(sample),
    paths: Array(50).fill({ at: now, net: good() }),
  }
  const trimmed = R.trimHistory(normal)
  assert.equal(trimmed.rows.length, 64)
  assert.equal(trimmed.paths.length, 48)
  assert.equal(
    R.trimHistory({ ...book, keep: 7, rows: [row(windowData(), now - 8 * day)] }).rows.length,
    0,
  )
  const busy = {
    ...sample,
    work: {
      ...sample.work,
      tasks: Array.from({ length: 105 }, (_, i) => ({ ...task, name: 'windows-process-' + i })),
    },
  }
  const max = R.trimHistory({ ...normal, rows: Array(64).fill(busy) })
  assert.ok(max.rows.length > 1 && max.rows.length < 64)
  assert.ok(JSON.stringify(max).length <= 620000)
  assert.ok(max.rows.every((x) => x.work.tasks.length === 105))
  const { safeJSON } = await import('../src/contracts/schema.ts')
  safeJSON(max)
  t.diagnostic(
    JSON.stringify({
      bytesPerSample: Buffer.byteLength(JSON.stringify(sample)),
      boundedBytes: Buffer.byteLength(JSON.stringify(max)),
      rows: max.rows.length,
      paths: max.paths.length,
    }),
  )
})
const route = {
  id: 'fixture',
  profile: 'Personal',
  agent: 'Codex',
  provider: 'OpenAI',
  model: 'fixture',
  account: 'Synthetic account',
  billing: 'Subscription',
  verified: false,
  operations: ['ai.structured.generate'],
  active: true,
}
const link = { id: 'fixture', connected: true }
test('AI · strict route, entitlement independent of Studio, Work stays local', () => {
  const active = (x, l = {}, p = 'Personal') =>
    R.activeModel(p, [{ ...route, ...x }], [{ ...link, ...l }])
  assert.deepEqual(active({}), route)
  for (const x of [
    { issue: 'Quota' },
    { local: true },
    { operations: [] },
    { account: 'Unknown' },
    { profile: 'Work' },
    { billing: '' },
    { active: false },
  ])
    assert.equal(active(x), undefined)
  for (const l of [
    { id: 'different' },
    { connected: false },
    { issue: 'blocked' },
    { account: 'other' },
    { billing: 'Metered API' },
  ])
    assert.equal(active({}, l), undefined)
  assert.equal(active({}, {}, 'Work'), undefined)
  assert.equal(R.activeModel('Personal', [route, { ...route, id: 'x' }], [link]), undefined)
  for (const change of [
    { account: 'Other' },
    { model: 'other' },
    { billing: 'Metered API' },
    { provider: 'new' },
    { profile: 'Work' },
  ])
    assert.notEqual(R.routeKey(route), R.routeKey({ ...route, ...change }))
  for (const q of Object.values(R.questions)) assert.equal(R.privacyIssue(q), '')
  for (const x of [
    'PowerShell tail file',
    '192.0.2.1',
    '2001:db8::1',
    'user@example.invalid',
    'D:\\project',
    'secret password',
    'git.example.org',
    'Bearer test',
    'abc def\nraw log',
    'SSID Home',
    'New-Item $HOME',
    '00:11:22:33:44:55',
    'https://example.com',
  ])
    assert.ok(R.privacyIssue(x), x)
})
test('AI · redaction constructs only allowed metrics, safe measurement IDs and comparable earlier readings', () => {
  const secret = 'RAW_PRIVATE_DO_NOT_SEND'
  const data = windowData({}, { tasks: [{ ...task, name: secret }], command: secret })
  const rows = [
    row(data),
    row(data, now - day),
    row(data, now - 7 * day),
    {
      kind: 'reliability',
      reliability: { errors: 2, groups: [{ name: secret }] },
      at: now,
      id: 'R1234567',
    },
    {
      kind: 'startup',
      startup: { count: 1, entries: [secret], boot: { samples: [] } },
      at: now,
      id: secret,
    },
  ]
  const n = { ...good(), route: secret, ssid: secret, adapters: [{ address: secret }] }
  const paths = [{ id: 'N1234567', at: now, net: n, experiment: secret }]
  for (const key of Object.keys(R.questions)) {
    const brief = R.describeEvidence(rows, paths, key, now)
    assert.ok(brief.length > 0)
    assert.ok(!JSON.stringify(brief).includes(secret))
    assert.ok(brief.every((x) => Object.values(x.values).every(Number.isFinite)))
    if (key === 'network') assert.equal(brief.length, 1)
    if (key === 'week')
      assert.equal(brief.find((x) => x.area === 'comparable performance').ageMinutes, 7 * 24 * 60)
  }
})
const items = R.describeEvidence([row()], [], 'overview', now)
const cite = { id: items[0].id, metric: 'medianCpuPercent', value: 37 }
const answer = {
  interpretation: 'The workload had headroom.',
  uncertainty: 'The timing of the sample may have missed a spike.',
  citations: [cite],
  next: 'performance',
}
test('AI · valid citations, no command or unverified model action', () => {
  assert.deepEqual(R.verifyResponse(answer, items), answer)
  for (const patch of [
    { next: 'pc.execute' },
    { next: '__proto__' },
    { citations: [] },
    { interpretation: 'Memory reached 100 percent' },
    { interpretation: 'Disable your firewall.' },
    { uncertainty: 'Delete files and reinstall Windows.' },
    { url: 'http://localhost' },
    { interpretation: 'A laptop definitely caused this.' },
  ])
    assert.throws(() => R.verifyResponse({ ...answer, ...patch }, items), /Unsupported/)
  for (const patch of [
    { id: 'P111111' },
    { value: 10 },
    { metric: 'constructor' },
    { command: 'powershell' },
  ])
    assert.throws(() => R.verifyResponse({ ...answer, citations: [{ ...cite, ...patch }] }, items))
  assert.match(R.aiError({ code: 'QUOTA' }), /No other/)
  assert.match(R.aiError({ code: 'BUDGET' }), /budget/)
  assert.ok(!R.aiError(Error('Unsupported answer. private text')).includes('private'))
})

test('AI · the released broker handles the actual manifest and response format with a synthetic provider, denial, quota, account change and Work isolation', async (t) => {
  const { desktopPc, nativeSource } = await import('./pc-fixture.mjs')
  const d = desktopPc(),
    work = desktopPc('Work')
  t.after(d.close)
  t.after(work.close)
  const source = nativeSource('apps/tune')
  const v = d.view(d.install(source))
  const fixture = {
    id: 'codex',
    version: '1',
    auth: 'ChatGPT',
    runtime: true,
    available: true,
    detail: 'Fixture',
    identity: 'Synthetic',
    models: [{ id: 'one', name: 'One', default: true, efforts: [] }],
  }
  d.gateway.agents.set('codex', fixture)
  d.gateway.apiRecord = () => ({ id: 'separate', model: 'other', label: 'Fixture key' })
  let called = 0
  d.gateway.turn = async (r) => {
    called++
    assert.equal(r.provider, 'codex')
    assert.equal(r.runtime, true)
    assert.equal(r.model, 'one')
    assert.ok(!r.keyId)
    assert.match(r.prompt, /medianCpuPercent/)
    if (called === 1) return JSON.stringify(answer)
    if (called === 2) return JSON.stringify({ ...answer, next: 'unsafe' })
    throw Error('quota exhausted')
  }
  const selected = R.activeModel(
    'Personal',
    await v.request('ai.models.list'),
    await v.request('connections.list', { capability: 'ai.structured.generate' }),
  )
  assert.ok(selected)
  assert.equal(selected.billing, 'Subscription')
  const req = {
    route: selected.id,
    destinations: [selected.provider],
    includedOnly: true,
    input: { question: R.questions.overview, measurements: items },
    instructions: R.advisorInstructions,
    schema: R.replySchema,
  }
  const call = () => v.request('ai.structured.generate', req)
  const denied = call()
  const check = assert.rejects(denied, { code: 'DENIED' })
  const a = await d.review(denied, 'deny')
  assert.ok(!a.metered && !a.background)
  await check
  assert.equal(called, 0)
  const yes = call()
  const review = await d.review(yes, 'allow')
  assert.match(review.service, /Subscription/)
  assert.deepEqual(R.verifyResponse(await yes, items), answer)
  await assert.rejects(call(), { code: 'BAD_RESPONSE' })
  await assert.rejects(call(), { code: 'QUOTA' })
  fixture.identity = 'Another synthetic account'
  await assert.rejects(call(), (e) =>
    ['CHANGED', 'UNAVAILABLE', 'OFFLINE', 'DENIED', 'NOT_FOUND'].includes(e.code),
  )
  const isolated = work.view(work.install(source))
  await assert.rejects(isolated.request('ai.structured.generate', req), { code: 'POLICY' })
  assert.equal(called, 3)
})

test('Saved map · growth only compares the same locations, counts nested output once and keeps overlapping project paths distinct', () => {
  const workspace = 'C:\\work'
  const entry = (path, n, category = 'Build output') => ({
    category,
    path: workspace + '\\' + path,
    projectPath: workspace,
    local: n,
    estimate: n * 2,
    eligible: true,
  })
  const map = {
    roots: [workspace, 'Q:\\aux'],
    at: 200,
    local: 800,
    skipped: 2,
    opportunities: [
      entry('out', 30),
      entry('out\\nested', 10),
      entry('outside', 20),
      entry('env', 60, 'Environments'),
      entry('qa', 30, 'Environments'),
      entry('archive', 75, 'Media'),
    ],
    folders: [entry('first', 20, 'Project'), entry('second', 40, 'Project')],
  }
  const groups = R.projectEvidence(map)
  assert.equal(groups.projects[0].local, 140)
  assert.equal(groups.groups.find((g) => g.key === 'Build output').candidate, 50)
  assert.equal(groups.large[0].local, 40)
  assert.equal(groups.env.length, 2)
  const trend = R.storageTrend(map, [
    { op: 'scan', at: 201, roots: map.roots, size: 870 },
    { op: 'scan', at: 199, roots: [workspace], size: 980 },
    { op: 'scan', at: 170, roots: [...map.roots].reverse(), size: 745 },
  ])
  assert.equal(trend.rows.length, 2)
  assert.equal(trend.gaps, true)
  assert.equal(trend.delta, 55)
  const w = windowData({}, { tasks: [task, { ...task, pid: 9, cpu: null }] })
  assert.deepEqual(R.visibleProcesses(w), [{ name: 'node', count: 2, bytes: 2 * 1024 ** 3, cpu: null }])
})
test('Pausing or expiring a prior check must not retain its readings through comparison text', () => {
  const second = { ...row(), previous: 'private', conclusion: 'Private numbers', feeling: 'Faster' }
  const current = R.trimHistory({
    ...R.newBook(),
    rows: [second],
    paths: [{ ...second, id: 'N123456' }],
  })
  for (const item of [current.rows[0], current.paths[0]])
    assert.ok(!item.previous && !item.conclusion && !item.feeling)
  const available = R.trimHistory({ ...R.newBook(), rows: [second, { ...row(), id: 'private' }] })
  assert.equal(available.rows[0].feeling, 'Faster')
})
