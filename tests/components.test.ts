import test from 'node:test'
import assert from 'node:assert/strict'
import { components, componentSource } from '../src/contracts/components'
import { inspectSource } from '../src/core/semantic'
import { kit } from '../src/sdk/kit'
import { starter } from '../src/shared/project'
test('every component is in the gallery, with copyable examples checked by the Studio TypeScript worker', async () => {
  const names = ['LabPage', ...Object.keys(kit)]
  assert.deepEqual(names.sort(), components.map((c) => c.name).sort())
  const src = components
    .map((c, i) => componentSource(c).replace('function App()', 'function Example' + i + '()'))
    .join('\n')
  const result = await inspectSource({
    ...starter,
    manifest: {
      ...starter.manifest,
      capabilities: { required: ['calendar.events.read', 'connections.connect'], optional: [] },
    },
    tsx: src + '\nfunction App(){return <Example0/>}',
  })
  assert.deepEqual(result.errors, [])
  const missing = await inspectSource({
    ...starter,
    tsx: componentSource(components.find((c) => c.name === 'ConnectButton')!),
  })
  assert.match(missing.errors.join(' '), /connections.connect/)
})
