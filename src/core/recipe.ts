import type { Condition, Recipe, Step } from '../shared/workflow'
import { nextTime, polled } from '../shared/workflow'
import { safeJSON, safeKey, validate } from '../contracts/schema'
import { catalogue } from '../contracts/catalog'
import { recipeSchema } from '../contracts/automation'
import { declared } from '../contracts/manifest'
import { stop } from '../contracts/errors'
import type { Manifest } from '../shared/project'
import type { Contract } from '../contracts/definition'
export const idPattern = /^[a-zA-Z][a-zA-Z0-9_-]{0,62}$/
export const safeRead = (d: Contract) => d.effect === 'read' && d.billing === 'none'
export function validateRecipe(m: Manifest, recipe: Recipe, host = false) {
  safeJSON(recipe, 48000)
  validate(recipeSchema, recipe, 'Automation')
  const { steps, trigger: t } = recipe
  if (m.sdkVersion !== 2 || !m.background) stop('DENIED', 'This app has not declared background access.')
  if (
    !host &&
    m.automations?.length &&
    !m.automations.some((x) => steps.every((s) => x.steps.includes(s.capability)))
  )
    stop('DENIED', 'These steps are outside the declared workflow.')
  if (t.type === 'event' && !idPattern.test(t.event || ''))
    stop('INVALID', 'Give the event a short name without spaces.')
  if (t.type === 'threshold' && (!t.path || (t.above == null) === (t.below == null)))
    stop('INVALID', 'Choose one numeric threshold and a result path.')
  if (t.type === 'once' && !nextTime(t)) stop('INVALID', 'Choose a date in the future.')
  nextTime(t)
  if (polled(t)) {
    const first = steps[0]
    if (steps.length < 2 || first.when || first.unless || first.optional || first.confirm)
      stop('INVALID', 'Use an unconditional read as the first step, followed by at least one action.')
    const expected = (
      { file: 'files.read', folder: 'files.list', dataset: 'datasets.read' } as Record<string, string>
    )[t.type]
    if (expected && first.capability !== expected) stop('INVALID', 'Start with ' + expected + '.')
  }
  const previous = new Set(['run', 'event'])
  const checkPath = (path: unknown) => {
    if (
      typeof path !== 'string' ||
      path.length > 256 ||
      !previous.has(path.split('.')[0]) ||
      !path.split('.').every((p) => p && safeKey(p))
    )
      stop('INVALID', 'Use a reference to a previous step, run or event.')
  }
  for (const s of steps) {
    const d = catalogue.get(s.capability)
    if (!d?.background || !declared(m, d))
      stop('DENIED', 'Declare a background-capable operation for ' + s.capability + '.')
    if (!idPattern.test(s.id) || !safeKey(s.id) || previous.has(s.id))
      stop('INVALID', 'Use unique step names beginning with a letter.')
    if ((s.retries || 0) > 0 && !safeRead(d))
      stop('INVALID', 'Only unmetered reads can retry automatically.')
    if (d.billing !== 'none' && !(recipe.meteredCalls || 0) && d.billing === 'metered')
      stop('BUDGET', 'Set a limit for paid calls first.')
    if (s === steps[0] && polled(t) && !safeRead(d))
      stop('INVALID', 'Use a free read for change detection.')
    if (s.when) checkPath(s.when.path)
    if (s.unless) checkPath(s.unless.path)
    let dynamic = false
    const inspect = (v: unknown, key: string) => {
      if (!v || typeof v !== 'object') return
      const x = v as Record<string, unknown>
      if (Object.hasOwn(x, '$ref')) {
        checkPath(x.$ref)
        if (!Object.keys(x).every((k) => ['$ref', 'default', 'as', 'limit', 'fields'].includes(k)))
          stop('INVALID', 'Unknown reference option.')
        if (x.as !== undefined && x.as !== 'text') stop('INVALID', 'Use text for reference conversion.')
        if (
          x.fields !== undefined &&
          (!Array.isArray(x.fields) ||
            !x.fields.length ||
            x.fields.length > 40 ||
            x.fields.some((field) => typeof field !== 'string' || !field || !safeKey(field)))
        )
          stop('INVALID', 'Choose up to 40 safe fields for a reference.')
        if (
          d.id === 'calendar.events.read' &&
          ['from', 'to'].includes(key) &&
          ['run.date', 'run.tomorrow', 'run.at'].includes(String(x.$ref))
        ) {
          dynamic = true
          return
        }
        if (
          [
            'account',
            'source',
            'connection',
            'route',
            'model',
            'service',
            'address',
            'url',
            'to',
            'from',
            'cc',
            'bcc',
            'recipients',
            'target',
            'calendar',
            'channel',
            'repository',
            'owner',
            'provider',
            'recipient',
            'destination',
            'action',
            'dataset',
            'name',
            'tool',
            'capability',
            'prompt',
            'instructions',
            'schema',
          ].includes(key) ||
          (d.effect === 'external' && !['body', 'text', 'subject'].includes(key)) ||
          (d.effect === 'transfer' &&
            !['context', 'input', 'inputs', 'text', 'data', 'documents', 'attachments'].includes(key))
        )
          stop('DENIED', 'Keep destinations, instructions, service and account choices fixed.')
        dynamic = true
        return
      }
      for (const child of Object.values(x)) inspect(child, key)
    }
    for (const [key, value] of Object.entries(s.input || {})) inspect(value, key)
    if (!dynamic) validate(d.input, s.input || {}, s.id)
    else {
      for (const k of d.input.required || [])
        if (!Object.hasOwn(s.input || {}, k)) stop('INVALID', s.id + ' needs ' + k + '.')
      for (const k of Object.keys(s.input || {}))
        if (!Object.hasOwn(d.input.properties || {}, k))
          stop('INVALID', s.id + ' has no field ' + k + '.')
    }
    previous.add(s.id)
  }
}
export function lookup(root: unknown, path: string) {
  let current: any = root
  for (const part of path.split('.')) {
    if (!safeKey(part) || current == null || !Object.hasOwn(current, part)) return undefined
    current = current[part]
  }
  return current
}
export function matches(values: unknown, c: Condition) {
  const x = lookup(values, c.path),
    y = c.value
  switch (c.op) {
    case 'exists':
      return x != null
    case '=':
      return x === y
    case '!=':
      return x !== y
    case 'contains':
      return (
        (typeof x === 'string' && typeof y === 'string' && x.includes(y)) ||
        (Array.isArray(x) && x.includes(y))
      )
    default:
      if (typeof x !== 'number' || typeof y !== 'number') return false
      return c.op === '<' ? x < y : c.op === '>' ? x > y : c.op === '>=' ? x >= y : x <= y
  }
}
// Only the reviewed definition is interpreted. Results are data and are never evaluated as templates.
export function stepInput(step: Step, values: Record<string, unknown>) {
  let budget = 1100000
  const resolve = (node: any): any => {
    if (node === null || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map(resolve)
    if (Object.hasOwn(node, '$ref')) {
      let value = lookup(values, node.$ref)
      if (value === undefined) {
        if (!Object.hasOwn(node, 'default')) stop('INVALID', 'Missing result for ' + node.$ref + '.')
        value = node.default
      }
      if (node.fields !== undefined) {
        // A missing optional list becomes empty. No service content is interpreted as code or a new reference.
        if (value == null && Array.isArray(node.default)) value = node.default
        if (!Array.isArray(value) || !Array.isArray(node.fields))
          stop('INVALID', 'Choose fields from a list of records.')
        value = value.map((row) => {
          if (!row || typeof row !== 'object' || Array.isArray(row))
            stop('INVALID', 'Each row must be a record.')
          return Object.fromEntries(
            node.fields
              .filter((key: string) => safeKey(key) && Object.hasOwn(row, key))
              .map((key: string) => [key, row[key]]),
          )
        })
      }
      if (node.as === 'text' && typeof value !== 'string') value = JSON.stringify(value)
      if (
        Number.isSafeInteger(node.limit) &&
        node.limit >= 0 &&
        (typeof value === 'string' || Array.isArray(value))
      )
        value = value.slice(0, node.limit)
      budget -= JSON.stringify(value).length
      if (budget < 0) stop('BUDGET')
      return value
    }
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, resolve(v)]))
  }
  return resolve(step.input || {})
}
