import test from 'node:test'
import assert from 'node:assert/strict'
import { platform } from './platform'
import { nextTime, type Recipe } from '../src/shared/workflow'
import { Automations } from '../src/core/automations'
import { CapabilityError } from '../src/contracts/errors'
import { stepInput, validateRecipe } from '../src/core/recipe'
const manifest = {
  background: true,
  capabilities: {
    required: ['automations.schedule', 'automations.run', 'automations.retry', 'notifications.show'],
    optional: [],
  },
}
const recipe: Recipe = {
  name: 'Afternoon',
  trigger: { type: 'daily', weekdays: true, at: '16:30' },
  steps: [
    { id: 'remember', capability: 'data.set', input: { key: 'test', value: { $ref: 'run.date' } } },
    {
      id: 'reminder',
      capability: 'notifications.show',
      input: { title: 'Ready', body: 'Read the briefing' },
    },
  ],
}
test('scheduled, closed, manual, individual background approval, revoke, pause and duplicate prevention', async (t) => {
  let sent = 0
  const {
    broker: b,
    install,
    view,
    respond,
    db,
    close,
  } = platform('Personal', undefined, {
    native: async (c, method) => {
      assert.equal(method, 'notify')
      assert.equal(c.target, 'background')
      sent++
      return null
    },
  })
  t.after(close)
  const id = install(manifest),
    v = view(id)
  const req = v.request('automations.schedule', recipe)
  const initial = await respond('allow')
  assert.equal(initial.background, false)
  const flow = await req
  v.abort.abort()
  const engine = b.flows
  engine.tick('interval', flow.next)
  const a = await respond('allow')
  assert.equal(a.background, true)
  assert.equal(a.yolo, false)
  await engine.drain()
  assert.equal(sent, 1)
  const run = engine.start(flow.id, 'manual', 'day2')
  assert.equal(engine.start(flow.id, 'manual', 'day2'), run)
  await engine.drain()
  assert.equal(sent, 2)
  assert.equal(engine.start(flow.id, 'manual', 'day2'), run)
  assert.equal((await view(id).request('automations.history', {})).length, 2)
  b.revoke(id + ':' + a.action)
  assert.equal(db.require('flow', flow.id).enabled, false)
  engine.tick('interval', Date.now() + 864000000)
  await engine.drain()
  assert.equal(sent, 2)
  engine.control(flow.id, 'resume')
  engine.control(flow.id, 'run')
  await respond('deny')
  await engine.drain()
  assert.equal(db.require('flow', flow.id).enabled, false)
  assert.equal(sent, 2)
  assert.equal(db.all('execution')[0].state, 'Failed')
  assert.throws(() => engine.control(db.all('execution')[0].id, 'retry'), /Review effects/)
})
test('workflow filters, references, event isolation, threshold crossing, sign-in, resume and missed runs', async (t) => {
  const { broker: b, db, install, view, close } = platform()
  t.after(close)
  const id = install(manifest),
    v = view(id),
    w = b.flows,
    other = view(install(manifest))
  const step = {
    id: 'write',
    capability: 'data.set',
    input: { key: 'result', value: { $ref: 'event.text' } },
  }
  const f = w.save(id, {
    name: 'Save',
    trigger: { type: 'event', event: 'loaded' },
    steps: [
      { ...step, when: { path: 'event.count', op: '>', value: 2 } },
      {
        ...step,
        id: 'else',
        unless: { path: 'event.count', op: '>', value: 2 },
        input: { key: 'result', value: 'small' },
      },
    ],
  })
  const event = { name: 'loaded', key: 'once', data: { count: 3, text: 'done' } }
  await other.request('events.emit', event)
  assert.equal(db.all('execution').length, 0)
  await v.request('events.emit', event)
  await w.drain()
  assert.equal(await v.request('data.get', { key: 'result' }), 'done')
  await v.request('events.emit', event)
  await w.drain()
  assert.equal(db.all('execution').length, 1)
  assert.equal(db.all('execution')[0].steps[1].state, 'Skipped')
  w.control(f.id, 'pause')
  for (const type of ['open', 'login', 'startup', 'resume', 'unlock'] as const) {
    const ff = w.save(id, { name: type, trigger: { type }, steps: [recipe.steps[0]] })
    w.tick(type)
    await w.drain()
    assert.equal(db.all('execution')[0].flow, ff.id)
  }
  const proc = w.save(id, {
    name: 'Watch',
    trigger: { type: 'threshold', above: 20, path: 'value' },
    steps: [{ id: 'start', capability: 'data.get', input: { key: 'total' } }, recipe.steps[0]],
  })
  for (const value of [2, 22, 25, 15, 34]) {
    await v.request('data.set', { key: 'total', value: { value } })
    w.tick('interval', db.require('flow', proc.id).next!)
    await w.drain()
  }
  assert.deepEqual(
    db
      .all('execution')
      .filter((x) => x.flow === proc.id)
      .map((x) => x.state),
    ['Completed', 'Skipped', 'Skipped', 'Completed', 'Skipped'],
  )
  const skip = w.save(id, {
    name: 'Skip',
    trigger: { type: 'once', at: new Date(Date.now() + 3000).toISOString(), missed: 'skip' },
    steps: [recipe.steps[0]],
  })
  w.tick('interval', skip.next! + 70000)
  assert.equal(db.require('flow', skip.id).enabled, false)
  assert.equal(
    db.all('execution').some((e) => e.flow === skip.id),
    false,
  )
  assert.equal(new Date(nextTime(recipe.trigger, new Date(2026, 1, 6, 17).getTime())!).getDay(), 1)
  assert.throws(() => nextTime({ type: 'daily', at: '25:10' }))
})
test('validation, no permission escalation, cancellation, safe recovery, unsupported repeats and charge guards', async (t) => {
  const { broker: b, db, install, view, close, respond } = platform()
  t.after(close)
  const app = install({
      ...manifest,
      capabilities: { ...manifest.capabilities, optional: ['web.text'] },
    }),
    v = view(app),
    w = b.flows
  assert.throws(() => w.save(app, { ...recipe, steps: [{ ...recipe.steps[1], retries: 1 }] }), /retry/)
  assert.throws(
    () =>
      w.save(app, {
        ...recipe,
        steps: [{ id: 'data', capability: 'web.text', input: { url: { $ref: 'event.url' } } }],
      }),
    /fixed/,
  )
  assert.throws(
    () =>
      w.save(app, {
        ...recipe,
        steps: [{ id: 'data', capability: 'data.set', input: { key: 'x', value: { $ref: 'later' } } }],
      }),
    /reference/,
  )
  const hostile = { $ref: 'run.date' }
  assert.deepEqual(
    stepInput(
      { id: 's', capability: 'data.set', input: { value: { $ref: 'event' } } },
      { event: hostile },
    ),
    { value: hostile },
  )
  const f = w.save(app, { ...recipe, steps: [recipe.steps[1]] })
  const rid = w.start(f.id, 'manual', 'r')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(db.require('execution', rid).state, 'Waiting')
  w.control(f.id, 'cancel')
  await w.drain()
  assert.equal(b.approvals().length, 0)
  assert.equal(db.require('execution', rid).state, 'Cancelled')
  const id = w.control(rid, 'retry')!
  await respond('once')
  await w.drain()
  assert.equal(db.require('execution', id).state, 'Completed')
  assert.throws(() => w.control(rid, 'retry'))
  const r = db.require('execution', id)
  db.put('execution', { ...r, end: undefined, state: 'Running' })
  const after = new Automations(b)
  assert.equal(db.require('execution', id).state, 'Interrupted')
  assert.equal(db.require('flow', f.id).enabled, false)
  assert.throws(() => after.control(id, 'retry'))
  assert.equal(after.start(f.id, 'manual', 'r'), rid)
  const limited = w.save(app, { ...recipe, budget: 1 })
  w.control(limited.id, 'run')
  await w.drain()
  assert.match(db.require('flow', limited.id).issue || '', /BUDGET/)
  db.setPolicy('background', false)
  b.reconcile()
  assert.throws(() => w.control(f.id, 'run'), CapabilityError)
  await assert.rejects(v.request('automations.schedule', recipe), CapabilityError)
})

test('workflows can pass selected fields to a private record or a publication without passing other fields', () => {
  const source = {
    events: [{ name: 'Review', body: 'Personal', id: 'private', room: '310' }, { name: 'Briefing' }],
  }
  const value = { $ref: 'events', fields: ['name', 'room'] }
  const step = { id: 'copy', capability: 'data.set', input: { key: 'agenda', value } }
  assert.deepEqual(stepInput(step, source), {
    key: 'agenda',
    value: [{ name: 'Review', room: '310' }, { name: 'Briefing' }],
  })
  assert.throws(() => stepInput(step, { events: 123 }))
  for (const field of ['constructor', '__proto__', ''])
    assert.throws(
      () =>
        validateRecipe(
          {
            name: 'Test',
            description: '',
            icon: 'sun',
            tone: 'coral',
            checks: [],
            sdkVersion: 2,
            dataVersion: 1,
            ...manifest,
          },
          {
            ...recipe,
            steps: [
              { id: 'events', capability: 'data.get', input: { key: 'fetch' } },
              { ...step, input: { ...step.input, value: { ...value, fields: [field] } } },
            ],
          },
        ),
      /safe fields/,
    )
})
