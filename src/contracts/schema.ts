// A bounded, portable JSON Schema subset shared by host, Studio and reference generator.
// Deliberately excludes remote references, executable refinements and user-defined patterns.
export type Schema = {
  type?: 'object' | 'array' | 'number' | 'integer' | 'boolean' | 'string' | 'null'
  properties?: Record<string, Schema>
  additionalProperties?: boolean
  required?: string[]
  items?: Schema
  enum?: (string | number | boolean | null)[]
  maxLength?: number
  minLength?: number
  maxItems?: number
  minItems?: number
  minimum?: number
  maximum?: number
  description?: string
  anyOf?: Schema[]
}
export const s = (maxLength = 256, minLength = 0): Schema => ({ type: 'string', minLength, maxLength })
export const str = s(),
  label = s(128, 1),
  id = s(100, 1),
  text = s(1000000)
export const num = (minimum?: number, maximum?: number): Schema => ({
  type: 'number',
  ...(minimum !== undefined ? { minimum } : {}),
  ...(maximum !== undefined ? { maximum } : {}),
})
export const int = (minimum = 0, maximum = Number.MAX_SAFE_INTEGER): Schema => ({
  type: 'integer',
  minimum,
  maximum,
})
export const n = num(),
  count = int(),
  percent = num(0, 100),
  bool: Schema = { type: 'boolean' },
  nothing: Schema = { type: 'null' }
export const json: Schema = {},
  record: Schema = { type: 'object', additionalProperties: true }
export const one = (...values: string[]): Schema => ({ type: 'string', enum: values })
export const many = (items: Schema, maxItems = 1000, minItems = 0): Schema => ({
  type: 'array',
  items,
  maxItems,
  minItems,
})
export const either = (...anyOf: Schema[]): Schema => ({ anyOf })
export const maybe = (shape: Schema) => either(shape, nothing)
// A trailing ? makes a property optional. Objects are closed unless a schema explicitly opts out.
export function obj(props: Record<string, Schema> = {}): Schema {
  return {
    type: 'object',
    properties: Object.fromEntries(Object.entries(props).map(([k, v]) => [k.replace(/\?$/, ''), v])),
    required: Object.keys(props).filter((k) => !k.endsWith('?')),
    additionalProperties: false,
  }
}
export const empty = obj()
export const safeKey = (k: string) =>
  !['__proto__', 'prototype', 'constructor'].includes(k) && k.length <= 256 && !/[\u0000-\u001f]/.test(k)
function fail(at: string, why: string): never {
  throw new Error((at.slice(0, 150) || 'Value') + ' ' + why)
}
export function safeJSON(value: unknown, limit = 1100000) {
  let left = 120000
  function visit(v: unknown, depth: number): void {
    if (--left < 0 || depth > 32) fail('Value', 'is too complex.')
    if (
      v === null ||
      typeof v === 'string' ||
      typeof v === 'boolean' ||
      (typeof v === 'number' && Number.isFinite(v))
    )
      return
    if (typeof v !== 'object') fail('Value', 'must be JSON.')
    if (Array.isArray(v)) {
      for (const a of v) visit(a, depth + 1)
      return
    }
    const proto = Object.getPrototypeOf(v)
    if (proto !== null && proto !== Object.prototype) fail('Value', 'must be plain JSON.')
    for (const [key, a] of Object.entries(v)) {
      if (!safeKey(key)) fail('Property name', 'is reserved or too long.')
      visit(a, depth + 1)
    }
  }
  visit(value, 0)
  const encoded = JSON.stringify(value)
  if (encoded.length > limit) fail('Value', 'is too large. Request a smaller page.')
  return encoded
}
export function checkSchema(value: unknown): asserts value is Schema {
  safeJSON(value, 24000)
  let nodes = 0
  function visit(x: any, d: number) {
    if (!x || typeof x !== 'object' || Array.isArray(x) || ++nodes > 180 || d > 8)
      fail('Schema', 'is invalid or too complex.')
    const keys = ['type', 'enum', 'description']
    if (x.type === 'object') {
      keys.push('properties', 'additionalProperties', 'required')
      if (
        x.properties !== undefined &&
        (!x.properties || typeof x.properties !== 'object' || Array.isArray(x.properties))
      )
        fail('Schema', 'needs a properties object.')
      if (x.additionalProperties !== undefined && typeof x.additionalProperties !== 'boolean')
        fail('Schema', 'needs boolean additionalProperties.')
      if (
        x.required !== undefined &&
        (!Array.isArray(x.required) ||
          !x.required.every(
            (k: unknown) => typeof k === 'string' && Object.hasOwn(x.properties || {}, k),
          ))
      )
        fail('Schema', 'has unknown required fields.')
      for (const nested of Object.values(x.properties || {})) visit(nested, d + 1)
    } else if (x.type === 'array') {
      keys.push('items', 'minItems', 'maxItems')
      if (x.items !== undefined) visit(x.items, d + 1)
    } else if (x.type === 'string') keys.push('minLength', 'maxLength')
    else if (x.type === 'number' || x.type === 'integer') keys.push('minimum', 'maximum')
    else if (x.type !== undefined && !['boolean', 'null'].includes(x.type))
      fail('Schema', 'has an unsupported type.')
    if (x.description !== undefined && typeof x.description !== 'string')
      fail('Schema', 'needs text descriptions.')
    for (const k of Object.keys(x)) {
      if (!keys.includes(k)) fail('Schema', 'has an unsupported constraint ' + k + '.')
      if (
        /^m(in|ax)/.test(k) &&
        (!Number.isFinite(x[k]) ||
          (/(Items|Length)$/.test(k) && (!Number.isSafeInteger(x[k]) || x[k] < 0)))
      )
        fail(k, 'is not valid.')
    }
    if (x.minLength > x.maxLength || x.minItems > x.maxItems || x.minimum > x.maximum)
      fail('Schema', 'has a minimum larger than its maximum.')
    if (
      x.enum !== undefined &&
      (!Array.isArray(x.enum) ||
        x.enum.length < 1 ||
        x.enum.some((e: any) => e !== null && typeof e === 'object'))
    )
      fail('Schema', 'expects a non-empty list of scalar choices.')
    if (x.enum) for (const option of x.enum) validate(x, option, 'Schema enum value')
  }
  visit(value, 0)
}
export function validate(shape: Schema, v: any, path = 'Value'): void {
  if (shape.anyOf) {
    for (const branch of shape.anyOf) {
      try {
        validate(branch, v, path)
        return
      } catch {
        /* Try the next alternative. */
      }
    }
    fail(path, 'does not match an allowed form.')
  }
  if (shape.enum && !shape.enum.includes(v)) fail(path, 'must be one of ' + shape.enum.join(', ') + '.')
  switch (shape.type) {
    case 'null':
      if (v !== null) fail(path, 'must be null.')
      break
    case 'number':
    case 'integer':
      if (!Number.isFinite(v) || (shape.type === 'integer' && !Number.isSafeInteger(v)))
        fail(path, 'must be a finite ' + shape.type + '.')
      if (v < (shape.minimum ?? -Infinity) || v > (shape.maximum ?? Infinity))
        fail(path, 'is outside its allowed range.')
      break
    case 'boolean':
      if (typeof v !== 'boolean') fail(path, 'must be true or false.')
      break
    case 'string':
      if (
        typeof v !== 'string' ||
        v.length < (shape.minLength ?? 0) ||
        v.length > (shape.maxLength ?? Infinity)
      )
        fail(path, 'must be text of the requested length.')
      break
    case 'array':
      if (
        !Array.isArray(v) ||
        v.length < (shape.minItems ?? 0) ||
        v.length > (shape.maxItems ?? Infinity)
      )
        fail(path, 'must be a list of the requested size.')
      if (shape.items)
        v.forEach((value: unknown, i: number) => validate(shape.items!, value, path + '[' + i + ']'))
      break
    case 'object': {
      if (!v || typeof v !== 'object' || Array.isArray(v)) fail(path, 'must be an object.')
      for (const k of shape.required || [])
        if (!Object.hasOwn(v, k)) fail(path + '.' + k, 'is required.')
      const properties = shape.properties || {}
      for (const k of Object.keys(v)) {
        if (Object.hasOwn(properties, k)) validate(properties[k], v[k], path + '.' + k)
        else if (shape.additionalProperties === false) fail(path + '.' + k, 'is not recognized.')
      }
    }
  }
}
export function toType(shape: Schema): string {
  if (shape.anyOf) return shape.anyOf.map(toType).join(' | ')
  if (shape.enum) return shape.enum.map((v) => JSON.stringify(v)).join(' | ')
  switch (shape.type) {
    case 'array':
      return 'Array<' + toType(shape.items || {}) + '>'
    case 'object': {
      const fields = Object.entries(shape.properties || {}).map(
        ([k, v]) =>
          (/^[\w$]+$/.test(k) ? k : JSON.stringify(k)) +
          (shape.required?.includes(k) ? '' : '?') +
          ': ' +
          toType(v),
      )
      if (shape.additionalProperties !== false) fields.push('[field: string]: unknown')
      return '{ ' + fields.join('; ') + ' }'
    }
    case 'integer':
      return 'number'
    default:
      return shape.type || 'unknown'
  }
}
