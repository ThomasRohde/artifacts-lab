// Capture only the one Windows shell dispatch. Playwright navigates the resulting
// on-disk page in the installed browser, without operating the user's own tabs.
const assert = require('node:assert/strict')
const processes = require('node:child_process')
const { pathToFileURL } = require('node:url')
const { join, dirname } = require('node:path')
const { EventEmitter } = require('node:events')
const { realpathSync } = require('node:fs')
processes.spawn = (path, args, options) => {
  assert.equal(path.toLowerCase(), join(process.env.SystemRoot, 'explorer.exe').toLowerCase())
  assert.equal(args.length, 1)
  assert.equal(realpathSync.native(dirname(args[0])), realpathSync.native(process.env.TEMP))
  assert.match(args[0], /\\artifacts-lab-[0-9a-f]{32}\.html$/)
  assert.ok(!options.shell && options.windowsHide)
  process.send(pathToFileURL(args[0]).href)
  return Object.assign(new EventEmitter(), { unref() {} })
}
processes.execFile = () => {
  throw Error('Unexpected Work process')
}
require('node:module').syncBuiltinESMExports()
