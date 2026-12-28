import test from 'node:test'
import assert from 'node:assert/strict'
import { contracts } from '../src/contracts/catalog'
import { exampleCode } from '../src/contracts/definition'
import { inspectSource } from '../src/core/semantic'
import { starter } from '../src/shared/project'
test('all generated capability examples type-check in the actual Studio worker without executing', async () => {
  const declarations = contracts.map((c) => c.id)
  const publishes = contracts
    .filter((c) => ['actions.publish', 'datasets.publish'].includes(c.id))
    .map((c) => ({
      id: String(c.example.name),
      version: 1,
      kind: c.id === 'actions.publish' ? ('action' as const) : ('dataset' as const),
      title: c.name,
      description: c.description,
      schema: { type: 'object' as const, properties: { title: { type: 'string' as const } } },
    }))
  const checked = await inspectSource({
    ...starter,
    manifest: {
      ...starter.manifest,
      background: true,
      publishes,
      capabilities: { required: declarations, optional: [] },
    },
    tsx:
      'async function examples(){try{\n' +
      contracts.map(exampleCode).join('\n') +
      '\n}catch(e){console.error(e)}}\nfunction App(){return <h1>Review samples</h1>}',
  })
  assert.deepEqual(checked.errors, [])
  assert.deepEqual(checked.uses.sort(), declarations.sort())
})
