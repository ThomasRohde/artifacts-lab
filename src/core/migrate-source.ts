import ts from 'typescript'
import type { Source } from '../shared/project'
import type { MigrationPlan } from '../shared/migration'
import type { Contract } from '../contracts/definition'
// This runs inside the same time- and memory-bounded checker as ordinary Studio builds.
// Never execute the input, follow imports, inspect private values or rewrite a shadowed identifier.
export function convert(
  source: Source,
  app: ts.SourceFile,
  checker: ts.TypeChecker,
  paths: Map<string, Contract>,
): MigrationPlan {
  const changes = new Set<string>(),
    review = new Set<string>(),
    ids = new Set<string>()
  const edits: { from: number; to: number; replacement: string }[] = []
  const simple: Record<string, string> = {
    'storage.get': 'data.get',
    'storage.set': 'data.set',
    'storage.remove': 'data.remove',
    'storage.keys': 'data.keys',
    'storage.watch': 'data.watch',
    'device.vitals': 'system.resources',
    'clipboard.read': 'clipboard.readText',
    'clipboard.write': 'clipboard.writeText',
    'connections.watchAccess': 'connections.watchAccess',
    'settings.get': 'settings.get',
    'settings.set': 'settings.set',
    'settings.remove': 'settings.remove',
    'web.json': 'web.json',
    'web.text': 'web.text',
    log: 'diagnostics.log',
  }
  const count = { changes: 0, review: 0 }
  const add = (node: ts.Node, text: string, problem = false) => {
    const list = problem ? review : changes
    if (problem) count.review++
    else count.changes++
    if (list.size < 40)
      list.add('Line ' + (app.getLineAndCharacterOfPosition(node.getStart(app)).line + 1) + ' · ' + text)
  }
  const request = (path: string) => {
    const d = paths.get(path)
    if (d && d.access !== 'private') ids.add(d.id)
  }
  const replace = (node: ts.Node, replacement: string) =>
    edits.push({ from: node.getStart(app), to: node.getEnd(), replacement })
  const constant = (arg?: ts.Expression) => {
    if (!arg) return
    if (ts.isStringLiteralLike(arg)) return arg.text
    if (!ts.isIdentifier(arg)) return
    const d = checker.getSymbolAtLocation(arg)?.valueDeclaration
    if (
      d &&
      ts.isVariableDeclaration(d) &&
      ts.isVariableDeclarationList(d.parent) &&
      d.parent.flags & ts.NodeFlags.Const &&
      d.initializer &&
      ts.isStringLiteralLike(d.initializer)
    )
      return d.initializer.text
  }
  function inspect(node: ts.Identifier) {
    if (checker.getSymbolAtLocation(node)?.declarations?.some((d) => d.getSourceFile() === app)) return
    if (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) return
    if (ts.isPropertyAssignment(node.parent) && node.parent.name === node) return
    const parts: string[] = []
    let expr: ts.Expression = node
    while (ts.isPropertyAccessExpression(expr.parent) && expr.parent.expression === expr) {
      parts.push(expr.parent.name.text)
      expr = expr.parent
    }
    const parent = expr.parent,
      path = parts.join('.')
    if (parts[0] === 'env') return
    if (
      !ts.isCallExpression(parent) ||
      parent.expression !== expr ||
      parent.arguments.some((a) => ts.isSpreadElement(a))
    ) {
      add(
        node,
        'Review lab' +
          (path ? '.' + path : '') +
          (ts.isElementAccessExpression(parent)
            ? ' · Dynamic property access.'
            : ' · Alias or indirect call.'),
        true,
      )
      return
    }
    const args = parent.arguments,
      label = 'lab.' + path
    if (Object.hasOwn(simple, path)) {
      const name = simple[path]
      if (path.startsWith('storage.') && constant(args[0])?.startsWith('settings.')) {
        add(
          node,
          label + ' · This key belongs to settings. Use lab.settings with the prefix removed.',
          true,
        )
        return
      }
      request(name)
      if (
        ['storage.set', 'storage.remove', 'settings.set', 'settings.remove', 'clipboard.write'].includes(
          path,
        ) &&
        !ts.isAwaitExpression(parent.parent)
      ) {
        edits.push({ from: parent.getEnd(), to: parent.getEnd(), replacement: '.then(() => undefined)' })
      }
      if (path !== name) {
        replace(expr, 'lab.' + name)
        add(node, label + ' → lab.' + name)
      } else if (path.startsWith('web.')) add(node, label + ' · Reconfirm each HTTPS destination.')
      return
    }
    let dest = '',
      text = ''
    const [a, b] = args.map((arg) => '(' + arg.getText(app) + ')')
    if (path === 'files.openText' && !args.length) {
      dest = 'files.pick'
      request('files.read')
      text =
        '(async()=>{const f=await lab.files.pick();if(!f)return null;try{return {name:f.name,text:await lab.files.read({handle:f.id})}}finally{await lab.files.release(f.id)}})()'
    } else if (path === 'files.saveText' && args.length === 2) {
      dest = 'files.save'
      text = 'lab.files.save({name:' + a + ',text:' + b + '})'
    } else if (path === 'notify' && args.length === 2) {
      dest = 'notifications.show'
      text = 'lab.notifications.show({title:' + a + ',body:' + b + '})'
    } else if (path === 'ai.ask' && (args.length === 1 || args.length === 2)) {
      dest = 'ai.generate'
      text =
        'lab.ai.generate({input:' + a + ',includedOnly:true}' + (b ? ',{onDelta:' + b + '}' : '') + ')'
    } else if (
      ['mcp.call', 'connections.call'].includes(path) &&
      constant(args[0]) === 'lab-device' &&
      constant(args[1]) === 'vitals' &&
      (args.length === 2 ||
        (args.length === 3 && ts.isObjectLiteralExpression(args[2]) && !args[2].properties.length))
    ) {
      dest = 'system.resources'
      text = 'lab.system.resources()'
    }
    if (text && !args.some((a) => /\blab\b/.test(a.getText(app)))) {
      request(dest)
      replace(parent, text)
      add(
        node,
        label +
          ' → lab.' +
          dest +
          (dest === 'ai.generate' ? ' · Included usage only. Confirm Runtime AI before use.' : ''),
      )
      return
    }
    const hint = {
      jobs: 'Define a reviewed workflow using lab.automations. Keep previous schedules stopped.',
      usage: 'Let the user pick a source from lab.ai.usage.sources(), then map its windows and history.',
      mcp: 'Choose a semantic operation in Explorer or map a reviewed service in Connections.',
      connections: 'List connections for a specific capability and ask the user to select it.',
      shares: 'Publish a named dataset with a schema. Each reader needs separate consent.',
      ai: 'Choose a route and declare an output schema for lab.ai.structured.',
      files: 'Choose a scoped file and release the handle when done.',
    } as Record<string, string>
    add(
      node,
      label +
        ' · ' +
        (Object.hasOwn(hint, parts[0]) ? hint[parts[0]] : 'Review this call in the SDK reference.'),
      true,
    )
  }
  function visit(n: ts.Node) {
    if (ts.isIdentifier(n) && n.text === 'lab' && n.getStart(app) < source.tsx.length) inspect(n)
    ts.forEachChild(n, visit)
  }
  visit(app)
  let tsx = '',
    cursor = 0
  for (const e of edits.sort((a, b) => a.from - b.from)) {
    if (e.from < cursor || e.to > source.tsx.length) throw Error('Nested conversion requires review.')
    tsx += source.tsx.slice(cursor, e.from) + e.replacement
    cursor = e.to
  }
  tsx += source.tsx.slice(cursor)
  const { name, description, tone, icon, checks, dataVersion } = source.manifest
  return {
    source: {
      tsx,
      css: source.css,
      manifest: {
        name,
        description,
        tone,
        icon,
        checks,
        dataVersion,
        sdkVersion: 2,
        capabilities: { required: [], optional: [...ids] },
      },
    },
    changes: [...changes],
    review: [...review],
    counts: count,
    checks: [],
  }
}
