import ts from 'typescript'
import { convert } from './migrate-source'
import { workerData, parentPort } from 'node:worker_threads'
import { validate } from '../contracts/schema'
import type { Source } from '../shared/project'
import type { Contract } from '../contracts/definition'
import type { SemanticCheck } from './semantic'
const { files, contracts } = workerData as { files: Record<string, string>; contracts: Contract[] }
const paths = new Map(contracts.map((c) => [c.path, c]))
const ids = new Map(contracts.map((c) => [c.id, c]))
const opts: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2023,
  jsx: ts.JsxEmit.React,
  module: ts.ModuleKind.ESNext,
  strict: true,
  allowUmdGlobalAccess: true,
  noEmit: true,
  types: [],
  noLib: true,
  skipLibCheck: true,
  noErrorTruncation: false,
}
const libs = new Map(
  Object.entries(files).map(([name, value]) => [
    name,
    ts.createSourceFile(name, value, opts.target!, true),
  ]),
)
const input = '/app.tsx'
function typecheck(source: Source, allowed: string[], migrate = false): SemanticCheck {
  const warnings = new Set<string>(),
    errors = new Set<string>(),
    uses = new Set<string>()
  const app = ts.createSourceFile(
    input,
    source.tsx + '\n;const __lab_app_check__: React.ComponentType = App;\nexport {};\n',
    opts.target!,
    true,
    ts.ScriptKind.TSX,
  )
  const host: ts.CompilerHost = {
    getSourceFile: (n) => (n === input ? app : libs.get(n)),
    getDefaultLibFileName: () => '/lib.es2023.d.ts',
    fileExists: (n) => n === input || libs.has(n),
    readFile: (n) => libs.get(n)?.text,
    writeFile() {},
    getCurrentDirectory: () => '/',
    getCanonicalFileName: (f) => f,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    resolveModuleNames: (names) =>
      names.map((name) =>
        name === 'csstype'
          ? { resolvedFileName: '/css.d.ts', extension: ts.Extension.Dts, isExternalLibraryImport: true }
          : undefined,
      ),
  }
  const program = ts.createProgram([...libs.keys(), input], opts, host)
  const checker = program.getTypeChecker()
  if (migrate)
    return { errors: [], warnings: [], uses: [], proposal: convert(source, app, checker, paths) }
  const where = (pos: number) => {
    const { line, character } = app.getLineAndCharacterOfPosition(pos)
    return 'app.tsx(' + (line + 1) + ',' + (character + 1) + ') '
  }
  if (/@ts-(?:expect-error|ignore|nocheck)|<reference\s+(?:path|lib|types)\s*=/.test(source.tsx))
    errors.add('Remove type suppressions and external reference directives.')
  for (const diag of [...program.getSyntacticDiagnostics(app), ...program.getSemanticDiagnostics(app)]) {
    errors.add(
      where(diag.start || 0) +
        'TS' +
        diag.code +
        ' ' +
        ts.flattenDiagnosticMessageText(diag.messageText, ' ').slice(0, 480),
    )
    if (errors.size > 10) break
  }
  const issue = (node: ts.Node, msg: string, warn = false) => {
    const list = warn ? warnings : errors
    if (list.size < 12) list.add(where(node.getStart(app)) + msg)
  }
  const request = (node: ts.Node, id: string, check = true) => {
    if (!ids.has(id))
      return issue(node, 'Unknown capability ' + id + '. Choose an operation in Explorer.')
    if (check) {
      uses.add(id)
      if (!allowed.includes(id))
        issue(node, 'Add ' + id + ' to required or optional capabilities in manifest.json.')
    }
  }
  const literal = (node?: ts.Node): unknown => {
    if (!node) return undefined
    if (ts.isStringLiteralLike(node)) return node.text
    if (ts.isNumericLiteral(node)) return +node.text
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false
    if (node.kind === ts.SyntaxKind.NullKeyword) return null
    if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node))
      return literal(node.expression)
    if (ts.isArrayLiteralExpression(node)) {
      const arr = node.elements.map((x) => literal(x))
      return arr.every((v) => v !== undefined) ? arr : undefined
    }
    if (ts.isObjectLiteralExpression(node)) {
      const obj: Record<string, unknown> = Object.create(null)
      for (const prop of node.properties) {
        if (
          !ts.isPropertyAssignment(prop) ||
          !(ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))
        )
          return undefined
        const value = literal(prop.initializer)
        if (value === undefined) return undefined
        obj[prop.name.text] = value
      }
      return obj
    }
    return undefined
  }
  const caught = (node: ts.Node) => {
    for (let p: ts.Node | undefined = node; p; p = p.parent) {
      if (ts.isTryStatement(p) && p.catchClause && node.pos < p.catchClause.pos) return true
      if (
        ts.isCallExpression(p) &&
        ts.isPropertyAccessExpression(p.expression) &&
        (p.expression.name.text === 'catch' ||
          (p.expression.name.text === 'then' && p.arguments.length > 1))
      )
        return true
      if (ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p)) break
    }
    return false
  }
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      node.tagName.getText(app) === 'UI.ConnectButton'
    ) {
      const attr = (name: string) =>
        node.attributes.properties.find(
          (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(app) === name,
        )
      if (!attr('onConnect')) {
        request(node, 'connections.connect')
        const cap = attr('capability')?.initializer
        if (cap && ts.isStringLiteral(cap)) request(node, cap.text)
        if (!cap) issue(node, 'Choose a capability for the connection button.')
      }
    }
    if (
      ts.isImportDeclaration(node) ||
      (ts.isExportDeclaration(node) && node.moduleSpecifier) ||
      ts.isImportTypeNode(node) ||
      ts.isModuleDeclaration(node)
    )
      issue(node, 'Imports and global overrides are unavailable.')
    if (
      ts.isIdentifier(node) &&
      [
        'eval',
        'Function',
        'fetch',
        'XMLHttpRequest',
        'WebSocket',
        'Worker',
        'WebTransport',
        'EventSource',
        'localStorage',
        'sessionStorage',
        'indexedDB',
        'labChannel',
      ].includes(node.text)
    ) {
      const target = checker.getSymbolAtLocation(node)
      if (!target || target.declarations?.some((x) => x.getSourceFile() !== app))
        issue(node, 'Use the Lab SDK instead of ' + node.text + '.')
    }
    if (ts.isCallExpression(node)) {
      const key = node.expression.getText(app).replace(/\s|\?/g, '')
      const signature = checker.getResolvedSignature(node)?.getDeclaration()
      let path = key.startsWith('lab.') ? key.slice(4) : ''
      if (
        signature?.getSourceFile().fileName === '/lab.d.ts' &&
        ts.isMethodSignature(signature) &&
        ts.isInterfaceDeclaration(signature.parent)
      ) {
        path =
          signature.parent.name.text.replace(/^Lab_/, '').replaceAll('_', '.') +
          '.' +
          signature.name.getText()
      }
      const d = paths.get(path)
      const first = literal(node.arguments[0])
      if (d) {
        request(node, d.id)
        if (d.access !== 'private' && !caught(node))
          issue(node, 'Handle denial, loss of access and cancellation for ' + d.id + '.', true)
        const arg = d.positional
          ? Object.fromEntries(
              d.positional
                .slice(0, node.arguments.length)
                .map((field, i) => [field, literal(node.arguments[i])]),
            )
          : first
        if (
          arg !== undefined &&
          arg !== null &&
          typeof arg === 'object' &&
          !Object.values(arg).includes(undefined) &&
          Object.keys(d.input.properties || {}).length
        ) {
          try {
            validate(d.input, arg, 'lab.' + path)
          } catch (e) {
            issue(node, (e as Error).message)
          }
          if ('capability' in arg && typeof arg.capability === 'string')
            request(node, arg.capability, !d.id.startsWith('capabilities.'))
        }
        if (d.id === 'capabilities.describe' && typeof first === 'string') request(node, first, false)
        if (d.id === 'automations.schedule') {
          if (!source.manifest.background)
            issue(node, 'Declare background in the manifest before scheduling work.')
          if (first && typeof first === 'object' && 'steps' in first && Array.isArray(first.steps))
            for (const step of first.steps) {
              request(node, step.capability)
              if (!ids.get(step.capability)?.background)
                issue(node, step.capability + ' cannot run in the background.')
            }
        }
        if (
          (d.id === 'actions.publish' || d.id === 'datasets.publish') &&
          first &&
          typeof first === 'object' &&
          'name' in first &&
          !source.manifest.publishes?.some((p) => p.id === first.name)
        )
          issue(node, 'Declare the publication in manifest.json.')
      }
      if (
        path === 'data.collection' &&
        typeof first === 'string' &&
        !Object.hasOwn(source.manifest.collections || {}, first) &&
        !source.tsx.includes('lab.data.define')
      )
        issue(node, 'Declare the collection ' + first + ' and its schema in manifest.json.')
      if (path === 'actions.bind') request(node, 'actions.invoke')
      if (
        path === 'datasets.open' &&
        !allowed.includes('datasets.read') &&
        !allowed.includes('datasets.write')
      )
        issue(node, 'Declare datasets.read or datasets.write in manifest.json.')
      if (path.startsWith('permissions.') && key.includes('.allow'))
        issue(node, 'Only the host can approve access.')
    }
    ts.forEachChild(node, visit)
  }
  visit(app)
  return { warnings: [...warnings], errors: [...errors], uses: [...uses] }
}
parentPort!.on('message', ({ source, allowed, migrate, emit }) => {
  try {
    const check = typecheck(source, allowed, migrate)
    if (emit && !check.errors.length) {
      // Only emit the already checked virtual file. No disk module resolution or execution.
      check.javascript = ts.transpileModule(source.tsx + '\n;window.__mount(App);', {
        fileName: 'app.tsx',
        compilerOptions: {
          target: ts.ScriptTarget.ES2023,
          jsx: ts.JsxEmit.React,
          module: ts.ModuleKind.None,
          inlineSourceMap: true,
          inlineSources: true,
        },
      }).outputText
    }
    parentPort!.postMessage(check)
  } catch {
    parentPort!.postMessage({
      warnings: [],
      uses: [],
      errors: ['Could not validate this source. Reduce nesting and check the syntax.'],
    })
  }
})
