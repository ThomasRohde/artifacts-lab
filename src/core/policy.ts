import { execFileSync } from 'node:child_process'
import { join, resolve, dirname } from 'node:path'
import { existsSync, mkdirSync, lstatSync, realpathSync } from 'node:fs'
import { z } from 'zod'
import { providers, type Provider } from '../shared/agent'
import type { Profile, Policy, Switch } from '../shared/profile'
import { usageTool, activityTool, usageServer } from '../shared/capabilities'

import { pcPolicy } from './pc-spec'
const work = z
  .object({
    copilotLogin: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/)
      .optional(),
    copilotHost: z
      .string()
      .regex(/^(github\.com|[a-z0-9-]+\.ghe\.com)$/)
      .default('github.com'),
    providers: z.array(z.literal('copilot')).default([]),
    tools: z.array(z.literal('lab-device/vitals')).default([]),
    localPackages: z.boolean().default(false),
    installation: z.boolean().default(true),
    retention: z
      .object({
        historyDays: z.union([z.literal(30), z.literal(60), z.literal(90), z.literal(365)]),
        previewDays: z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(90)]),
      })
      .strict()
      .optional(),
    attachments: z.boolean().default(false),
    sharing: z.boolean().default(false),
    background: z.boolean().default(false),
    pc: pcPolicy.optional(),
    gateway: z
      .object({
        clients: z
          .array(z.enum(['cli', 'mcp', 'http', 'repository', 'artifact']))
          .max(5)
          .default([]),
        capabilities: z.array(z.string().min(1).max(110)).max(256).default([]),
        repositories: z.array(z.string().min(1).max(1024)).max(100).default([]),
        http: z.boolean().default(false),
        mcp: z.boolean().default(false),
        collection: z.boolean().default(false),
        export: z.boolean().default(false),
        retentionDays: z.number().int().min(1).max(90).default(7),
      })
      .strict()
      .optional(),
  })
  .strict()

export function policyFor(profile: Profile, base: string, document?: string): Policy {
  const storage = join(resolve(base), 'Profiles', profile)
  if (profile === 'Personal')
    return {
      profile,
      storage,
      managed: false,
      externalAI: true,
      serviceAccess: true,
      everyday: true,
      publicData: true,
      codexUsage: true,
      codexTools: true,
      device: true,
      providers: [...providers],
      handover: true,
      tools: ['*'],
      localPackages: true,
      nativeFiles: true,
      clipboard: true,
      sharing: true,
      attachments: true,
      background: true,
      yolo: true,
      telemetry: false,
      customMcp: true,
      copilotHost: 'github.com',
    }
  let cfg = work.parse({}),
    managed = false
  if (document)
    try {
      cfg = work.parse(JSON.parse(document))
      managed = true
    } catch {}
  return {
    profile,
    storage,
    managed,
    ...cfg,
    externalAI: false,
    serviceAccess: false,
    everyday: false,
    publicData: false,
    codexUsage: false,
    codexTools: false,
    device: cfg.tools.includes('lab-device/vitals'),
    providers: cfg.copilotLogin ? cfg.providers : [],
    handover: false,
    nativeFiles: false,
    clipboard: false,
    yolo: false,
    customMcp: false,
    telemetry: false,
  }
}
export function exchangeFolder(policy: Policy) {
  requireOption(policy, 'localPackages')
  if (policy.profile !== 'Work') return
  const folder = join(policy.storage, 'Exchange')
  mkdirSync(folder, { recursive: true })
  if (
    lstatSync(folder).isSymbolicLink() ||
    realpathSync.native(folder).toLowerCase() !== folder.toLowerCase()
  )
    throw Error('Use the Exchange folder without directory links.')
  return folder
}
export function checkExchange(policy: Policy, path: string) {
  const folder = exchangeFolder(policy)
  if (
    folder &&
    (dirname(resolve(path)).toLowerCase() !== folder.toLowerCase() ||
      path.slice(2).includes(':') ||
      (existsSync(path) && (lstatSync(path).isSymbolicLink() || lstatSync(path).nlink !== 1)))
  )
    throw Error('Packages must stay directly inside the Exchange folder.')
}
export function machinePolicy() {
  try {
    const out = execFileSync(
      join(process.env.SystemRoot!, 'System32', 'reg.exe'),
      ['query', 'HKLM\\SOFTWARE\\Artifacts Lab', '/v', 'WorkPolicy', '/reg:64'],
      { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 },
    )
    return out.match(/WorkPolicy\s+REG_SZ\s+(.+)/)?.[1]?.trim()
  } catch {
    return undefined
  }
}
export function disabledProvider(policy: Policy) {
  return policy.profile === 'Work'
    ? 'This connection is disabled in this library. No credentials were loaded.'
    : 'Blocked by Personal policy. No credentials were loaded.'
}
export function requireProvider(policy: Policy, id: Provider, runtime = false) {
  if (!policy.providers.includes(id)) throw Error(disabledProvider(policy))
  if (runtime && (policy.profile === 'Work' || id !== 'codex'))
    throw Error('Runtime AI is not enabled for this account and profile.')
}
export function canUseTool(policy: Policy, server: string, tool: string) {
  if (!policy.tools.some((k) => k === '*' || k === server + '/' + tool)) return false
  if (server === 'lab-device') return policy.device && tool === 'vitals'
  if (server === usageServer)
    return (
      policy.profile === 'Personal' &&
      policy.codexUsage &&
      policy.providers.includes('codex') &&
      (tool === usageTool || tool === activityTool)
    )
  if (server.startsWith('codex.'))
    return policy.profile === 'Personal' && policy.codexTools && policy.providers.includes('codex')
  return (
    policy.customMcp || (policy.profile === 'Work' && policy.serviceAccess && server.startsWith('work.'))
  )
}
export function requireTool(policy: Policy, server: string, tool: string) {
  if (!canUseTool(policy, server, tool))
    throw Error(
      policy.profile === 'Work'
        ? 'This tool is disabled in this library.'
        : 'Tool blocked by Personal policy.',
    )
}
export function requireOption(policy: Policy, key: Switch) {
  if (!policy[key])
    throw Error(
      (policy.profile === 'Work' ? 'Disabled in this library · ' : 'Blocked by Personal policy · ') +
        key,
    )
}
