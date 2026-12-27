import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { restoreLayout } from '../src/core/window-layout'
import { Registry } from '../src/core/registry'
import { policyFor } from '../src/core/policy'

const primary = { id: 1, workArea: { x: 0, y: 40, width: 1440, height: 900 } }
const left = { id: 2, workArea: { x: -1600, y: -300, width: 1600, height: 1080 } }
const saved = {
  display: 2,
  area: left.workArea,
  bounds: { x: -1500, y: -250, width: 700, height: 560 },
  maximized: true,
}

test('a window follows its display when the desktop arrangement changes', () => {
  const same = restoreLayout(saved, [primary, left], primary)
  assert.deepEqual(same.options, { ...saved.bounds, minWidth: 360, minHeight: 320 })
  assert.ok(same.maximized)
  const moved = { id: 2, workArea: { x: 1440, y: 50, width: 1920, height: 1040 } }
  const shifted = restoreLayout(saved, [primary, moved], primary)
  assert.deepEqual(shifted.options, { ...same.options, x: 1540, y: 100 })
})
test('unplugged monitors, new taskbars and smaller work areas keep the window accessible', () => {
  const restored = restoreLayout(saved, [primary], primary)
  assert.deepEqual(restored.options, {
    x: 370,
    y: 210,
    width: 700,
    height: 560,
    minWidth: 360,
    minHeight: 320,
  })
  const small = { id: 2, workArea: { x: 100, y: 50, width: 600, height: 400 } }
  assert.deepEqual(restoreLayout(saved, [small], small, true).options, {
    ...small.workArea,
    minWidth: 600,
    minHeight: 400,
  })
  const off = { ...saved, bounds: { x: -5000, y: 9000, width: 40, height: 30 } }
  assert.deepEqual(restoreLayout(off, [left], left).options, {
    x: -1600,
    y: 460,
    width: 360,
    height: 320,
    minWidth: 360,
    minHeight: 320,
  })
})
test('malformed or missing bounds give a fresh non-maximized window', () => {
  for (const x of [
    undefined,
    null,
    {},
    { ...saved, bounds: { ...saved.bounds, width: -33 } },
    { ...saved, maximized: 'true' },
  ])
    assert.deepEqual(restoreLayout(x, [primary], primary), {
      options: { width: 980, height: 740, minWidth: 360, minHeight: 320 },
      maximized: false,
    })
})
test('window settings survive archive and restart, are scoped to one app and profile and erased on deletion', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'artifacts-lab-layout-'))
  const personal = policyFor('Personal', root)
  let db = new Registry(personal)
  const work = new Registry(policyFor('Work', root))
  t.after(() => {
    db.close()
    work.close()
    rmSync(root, { recursive: true, force: true })
  })
  const app = db.add('first', { provider: 'codex' })
  const other = db.add('second', { provider: 'codex' })
  db.saveWindowState(app.id, saved)
  db.saveWindowState('lab', { ...saved, maximized: false })
  db.archive(app.id, false)
  db.close()
  db = new Registry(personal)
  assert.deepEqual(db.windowState(app.id), saved)
  assert.equal(db.windowState(other.id), undefined)
  assert.equal(work.windowState(app.id), undefined)
  db.archive(app.id, true)
  assert.equal(db.windowState(app.id), undefined)
  assert.deepEqual(db.windowState('lab'), { ...saved, maximized: false })
})
