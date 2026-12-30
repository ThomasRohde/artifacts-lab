import { checkPcSource, nativeFiles } from './pc-spec'
import { inspectSource } from './semantic'
import { createHash } from 'node:crypto'
import { manifestFields, validateManifest } from './manifest'
import { spawn } from 'node:child_process'
import { z } from 'zod'
import { type Bundle, type Source, icons, tones } from '../shared/project'
import { cleanEnv, rejectCredential } from '../agents/process'
export const manifestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(56)
      .regex(/^[^\p{Cc}<>:"/\\|?*]+$/u),
    description: z.string().max(200).default(''),
    icon: z.enum(icons).default('layers'),
    tone: z.enum(tones).default('cobalt'),
    dataVersion: z.number().int().min(1).max(10000).default(1),
    checks: z.array(z.string().max(128)).max(12).default([]),
    ...manifestFields,
  })
  .strict()
export const sourceSchema = z
  .object({
    manifest: manifestSchema,
    tsx: z.string().min(1).max(300000),
    css: z.string().max(120000),
    native: nativeFiles.optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    try {
      checkPcSource(s)
    } catch (e) {
      ctx.addIssue({ code: 'custom', message: (e as Error).message })
    }
  })
export const digest = (text: string) => createHash('sha256').update(text).digest('hex')
export function hashSource(input: Source) {
  return digest(JSON.stringify(sourceSchema.parse(input)))
}
export function archive(source: Source) {
  const clean = sourceSchema.parse(source)
  rejectCredential(JSON.stringify(clean))
  return JSON.stringify(
    {
      format: clean.manifest.sdkVersion === 2 ? 'artifacts-lab/2' : 'artifacts-lab/1',
      hash: hashSource(clean),
      source: clean,
    },
    null,
    2,
  )
}
export function unpack(json: string) {
  const entry = JSON.parse(json)
  const source = sourceSchema.parse(entry.source)
  if (
    entry.format !== (source.manifest.sdkVersion === 2 ? 'artifacts-lab/2' : 'artifacts-lab/1') ||
    entry.hash !== hashSource(source)
  )
    throw Error('This package is damaged or from an unsupported version.')
  return source
}
export function compilerArgs() {
  return [
    '--loader=tsx',
    '--sourcefile=app.tsx',
    '--target=es2022',
    '--format=iife',
    '--jsx=transform',
    '--tsconfig-raw={}',
    '--legal-comments=none',
    '--log-limit=5',
    '--color=false',
  ]
}
export async function compile(
  input: Source,
  binary: string,
  cwd: string,
  signal?: AbortSignal,
): Promise<Bundle> {
  const source = sourceSchema.parse(input)
  validateManifest(source.manifest)
  rejectCredential(JSON.stringify(source))
  if (!/\b(?:function|const|let|class)\s+App\b/.test(source.tsx))
    throw Error('Define an App component in app.tsx.')
  if (/^\s*(?:import\s+(?!type\b)|export\s+)|\b(?:require|import)\s*\(/m.test(source.tsx))
    throw Error('Use the built-in React globals. Imports and exports are not available.')
  if (/@import\b|url\s*\(\s*["']?(?!data:|#)[a-z]+:/i.test(source.css))
    throw Error('Use local styles, no external resources.')
  const validation = await inspectSource(source, signal, false, binary === ':typescript:')
  if (validation.errors.length)
    throw Error('TypeScript validation failed\n' + validation.errors.join('\n'))
  signal?.throwIfAborted()
  if (binary === ':typescript:') {
    const { javascript, ...diagnostics } = validation
    if (!javascript || javascript.length > 2000000)
      throw Error('Compilation failed or output exceeds 2 MB.')
    return { hash: hashSource(source), source, js: javascript, validation: diagnostics }
  }
  const js = await new Promise<string>((resolve, reject) => {
    const child = spawn(binary, compilerArgs(), {
      signal,
      cwd,
      env: cleanEnv(),
      windowsHide: true,
      stdio: 'pipe',
      timeout: 12000,
    })
    let output = '',
      errors = ''
    child.on('error', reject)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (s) => {
      output += s
      if (output.length > 1500000) child.kill()
    })
    child.stderr.on('data', (s) => {
      errors += s
    })
    child.on('close', (code) =>
      code === 0 && output
        ? resolve(output)
        : reject(Error(errors.slice(0, 3200) || 'Build interrupted or timed out')),
    )
    child.stdin.on('error', () => {})
    child.stdin.end(source.tsx + '\n;window.__mount(App);')
  })
  return { hash: hashSource(source), source, js, validation }
}
