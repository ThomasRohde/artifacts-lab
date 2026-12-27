import type { Policy } from './profile'
import type { Project, Tool } from './types'

export const usageServer = 'lab-codex'
export const usageTool = 'account_rate_limits_read'
export const activityTool = 'account_usage_read'
export const builtins: Tool[] = [
  {
    server: 'lab-device',
    tool: 'vitals',
    service: 'This PC',
    label: 'Read device vitals',
    source: 'built-in',
    readOnly: true,
    description: 'CPU load, memory, uptime and logical cores.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    server: usageServer,
    tool: usageTool,
    service: 'Codex',
    label: 'Read Codex usage',
    source: 'built-in',
    readOnly: true,
    description:
      'Plan, usage percentages, window lengths and reset times from your signed-in Codex account. No messages, keys, billing details or model calls.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    server: usageServer,
    tool: activityTool,
    service: 'Codex',
    label: 'Read token activity',
    source: 'built-in',
    readOnly: true,
    description:
      'Daily token totals, lifetime use, peak day, streaks, longest turn and available resets for your signed-in account. No messages, file names, keys or charges.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
]
export const builtin = (server: string, tool: string) =>
  builtins.find((t) => t.server === server && t.tool === tool)
export function everyday(p: Project, policy: Policy) {
  return (
    policy.profile === 'Personal' &&
    policy.everyday &&
    (p.access ? p.access === 'everyday' : p.origin === 'studio')
  )
}
export const toolAction = (server: string, tool: string) => 'tool/' + server + '/' + tool
export const refreshAction = (server: string, tool: string) => 'refresh/' + server + '/' + tool
export const pretty = (value: string) =>
  value
    .replace(/^codex\./, '')
    .replace(/[-_.]+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase())
