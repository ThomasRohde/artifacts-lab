// Run after scripts/reference.ts. Only the reviewed registry and component examples
// are eligible inputs. Never export a snapshot of a user's Explorer or activity.
import { readFileSync, writeFileSync } from 'node:fs'
import { contracts } from '../src/contracts/catalog'
import { domains, exampleCode } from '../src/contracts/definition'
import { recovery } from '../src/contracts/errors'
import { components, componentSource } from '../src/contracts/components'
import { format } from 'prettier'
const check = process.argv.includes('--check')
const load = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n').trimEnd() + '\n'
const emit = (name: string, text: string) => {
  const file = 'docs/' + name,
    value = text.trimEnd() + '\n'
  if (check) {
    if (load(file) !== value) throw Error('Stale ' + file + '. Run npm run docs.')
  } else writeFileSync(file, value)
}
const tick = String.fromCharCode(96)
const inline = (s: string) => tick + s + tick
const code = (text: string, lang = 'ts') =>
  tick.repeat(3) + lang + '\n' + text.trim() + '\n' + tick.repeat(3)
const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
emit('sdk-v2.d.ts', load('dist/lab.d.ts'))
emit('catalog.json', load('dist/catalog.json'))
const title =
  'Generated from the same contracts used by Studio. To refresh, run ' + inline('npm run docs') + '.'
const guide = [
  '# SDK v2 by capability',
  title,
  'Use the [developer guide](sdk.md) for a working app, [PC Access](pc-access.md) for native Windows operations and the [TypeScript file](sdk-v2.d.ts) for every argument, result, callback and UI prop. The [machine-readable catalogue](catalog.json) gives exact bounds, examples, errors, service requirements and simulation settings. The [component gallery](components.md) has complete TSX examples.',
  'Each operation has its own contract revision. For example, revision 1 of an operation can run on SDK v2. Use the contract ID in your manifest and the method after ' +
    inline('lab.') +
    ' in your code. Entries marked automatic can still be restricted by profile, resource, route or execution mode. Background eligibility means the host can use this step after a separate review.',
  'Examples show input shape. Use real IDs from discovery, current dates and handles you obtained through a picker. Replace example destinations. Some examples send data, spend money or change state if used in an installed app. Start in Explorer simulation. Check live availability and billing before you proceed.',
  '## Index',
  domains
    .map(
      (domain) =>
        '- [' +
        domain +
        '](#' +
        key(domain) +
        ') (' +
        contracts.filter((c) => c.domain === domain).length +
        ')',
    )
    .join('\n') + '\n- [Errors and recovery](#errors-and-recovery)',
]
const access = {
  private: 'App scope',
  everyday: 'Everyday access',
  choose: 'User choice',
  review: 'Review',
  publish: 'Publication review',
}
for (const domain of domains) {
  const group = contracts.filter((c) => c.domain === domain)
  guide.push(
    '## ' + domain,
    [
      '| Operation | Method | Access | Effect | Billing |',
      '| --- | --- | --- | --- | --- |',
      ...group.map(
        (c) =>
          '| [' +
          c.name +
          '](#' +
          'lab' +
          c.path.replaceAll('.', '').toLowerCase() +
          ') | ' +
          inline('lab.' + c.path) +
          ' | ' +
          access[c.access] +
          ' | ' +
          c.effect +
          ' | ' +
          c.billing +
          ' |',
      ),
    ].join('\n'),
  )
  for (const c of group) {
    const flags = [
      c.offline
        ? 'Offline option'
        : c.implementations.includes('Local snapshot')
          ? 'Local snapshots work offline'
          : 'No offline guarantee',
      c.stream ? 'Streaming' : '',
      c.background ? 'Background eligible' : 'Foreground only',
      c.taskInput ? 'Managed task input' : '',
      c.personal ? 'Personal only' : '',
      c.event ? 'Event ' + inline(c.event) : '',
    ]
      .filter(Boolean)
      .join(' · ')
    const text = await format(exampleCode(c), {
      parser: 'typescript',
      singleQuote: true,
      semi: false,
      printWidth: 88,
    })
    guide.push(
      '### lab.' + c.path,
      '**' +
        c.name +
        '** · ' +
        inline(c.id) +
        ' revision ' +
        c.version +
        ' · ' +
        (c.access !== 'private' || c.restricted ? 'Declare in the manifest' : 'Automatic in app scope'),
      c.description,
      code(text),
      [
        '- ' + flags,
        '- ' + c.implementations.join(', ') + ' · ' + c.authentication,
        '- ' +
          access[c.access] +
          ' · ' +
          c.scope +
          ' · ' +
          c.sensitivity +
          ' data' +
          (c.policy ? ' · Policy ' + inline(c.policy) : ''),
        '- ' + c.preview + ' · ' + c.limits,
      ].join('\n'),
    )
  }
}
guide.push(
  '## Errors and recovery',
  'Read ' +
    inline('error.code') +
    ' for control flow. Show ' +
    inline('error.recovery') +
    ' as a next step. A lost response can follow a successful external action. Check before repeating it.',
  [
    '| Code | Recovery |',
    '| --- | --- |',
    ...Object.entries(recovery).map(([k, v]) => '| ' + inline(k) + ' | ' + v + ' |'),
  ].join('\n'),
)
emit('reference.md', guide.join('\n\n'))
const ui = [
  '# SDK v2 component gallery',
  title,
  'Use these as complete ' +
    inline('app.tsx') +
    ' files. Each component renders in the sandbox. Details and action callbacks use standard React props from [the generated declaration file](sdk-v2.d.ts). Select a component in Explorer to try it. Connection examples need the corresponding operations in [the manifest](sdk.md#manifest).',
]
for (const group of new Set(components.map((c) => c.group))) {
  ui.push('## ' + group)
  for (const c of components.filter((c) => c.group === group)) {
    const src = await format(componentSource(c), {
      parser: 'typescript',
      filepath: 'app.tsx',
      singleQuote: true,
      semi: false,
      printWidth: 82,
    })
    ui.push('### ' + c.name, c.purpose, code(src, 'tsx'))
  }
}
emit('components.md', ui.join('\n\n'))
console.log(
  check ? 'Verified' : 'Generated',
  contracts.length,
  'operations and',
  components.length,
  'component examples.',
)
