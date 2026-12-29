import type { Activity, Approval } from '../shared/types'
import type {
  ActivityFacts,
  ActivityItem,
  ActivityType,
  Issue,
  IssueAction,
  Outcome,
} from '../shared/activity'
import { catalogue } from '../contracts/catalog'
import { recovery, type Code } from '../contracts/errors'
import { reportTitles } from '../shared/activity'
import { opaque } from './meter'

type Copy = Pick<Issue, 'title' | 'next' | 'impact' | 'action' | 'severity'>
const warning = (
  title: string,
  impact: string,
  next: string,
  action: IssueAction,
  error = false,
): Copy => ({
  title,
  impact,
  next,
  action,
  severity: error ? 'error' : 'warning',
})

function category(capability: string): ActivityType {
  switch (capability.split('.')[0]) {
    case 'devices':
    case 'media':
    case 'audio':
      return 'Devices'
    case 'files':
    case 'documents':
      return 'Files'
    case 'automations':
    case 'schedule':
    case 'background':
      return 'Automations'
    case 'ai':
      return 'AI'
    case 'permissions':
    case 'secrets':
      return 'Permissions'
    case 'system':
    case 'shell':
    case 'notifications':
    case 'clipboard':
      return 'System'
    case 'data':
    case 'settings':
    case 'apps':
    case 'window':
    case 'app':
      return 'Applications'
    default:
      return 'Connections'
  }
}

// Only exact, host-authored fields can identify a legacy operation. In particular,
// a generated app's log, exception or permission summary is never system copy.
function legacy(x: Activity): ActivityFacts {
  if (x.job || /^(Original preserved|Restored original) · /.test(x.title)) return { source: 'archive' }
  if (x.turn) return { source: 'studio', stopped: x.detail === 'Cancelled' }
  if (x.title.startsWith('Local build ')) return { source: 'build' }
  if (/^(Installed |Updated |Rolled back )/.test(x.title) && /^Version \d+$/.test(x.detail))
    return { source: 'install' }
  if (x.title === 'App log' || x.title === 'Application error') return { source: 'app' }
  if (x.title === 'Could not open application') return { source: 'launch' }
  if (/^(Denied|Permission saved|Allowed once|YOLO enabled for this window)$/.test(x.title))
    return { source: 'permission' }
  const found = /^([\w.]+)(?: · ([A-Z_]+))?$/.exec(x.detail)
  if (found && catalogue.has(found[1]))
    return {
      source: 'capability',
      capability: found[1],
      code: Object.hasOwn(recovery, found[2]) ? (found[2] as Code) : undefined,
      scope: 'legacy',
    }
  if (/ · (Completed|Failed|Interrupted|Cancelled)$/.test(x.title))
    return { source: 'flow', stopped: x.title.endsWith(' · Cancelled'), nested: true }
  return { source: 'host' }
}

const names: Record<string, string> = {
  'devices.list': 'Device discovery',
  'devices.read': 'Device monitoring',
  'devices.command': 'Device control',
  'ai.usage.read': 'Usage refresh',
  'ai.usage.history': 'Usage history',
  'ai.usage.sources': 'Usage sources',
  'media.current': 'Playback check',
  'system.resources.read': 'System monitoring',
  'connections.list': 'Connection check',
  'files.list': 'Folder check',
  'files.removable': 'Drive discovery',
  'services.list': 'Service discovery',
  'mail.messages.read': 'Email access',
  'mail.messages.search': 'Email search',
  'mail.drafts.create': 'Email draft',
  'mail.messages.send': 'Email delivery',
  'calendar.events.read': 'Calendar refresh',
  'calendar.events.create': 'Calendar event',
  'files.read': 'File access',
  'files.save': 'File save',
  'files.folder.pick': 'Folder selection',
  'files.pick': 'File selection',
  'web.json': 'Data refresh',
  'web.text': 'Page refresh',
  'ai.tasks.start': 'AI task',
  'permissions.list': 'Access check',
  'audio.preview': 'Audio preview',
  'notifications.show': 'App notification',
  'automations.history': 'Run history',
  'ai.tasks.history': 'AI task history',
}
function describe(x: Activity, f: ActivityFacts, result: Outcome): [ActivityType, string] {
  const ok = result === 'Successful',
    stopped = result === 'Cancelled',
    running = result === 'Running'
  switch (f.source) {
    case 'gateway':
      return [
        'Connections',
        f.gateway === 'aggregate'
          ? 'Gateway · ' +
            Number(f.delivered || 0).toLocaleString('en-US') +
            ' delivered' +
            (f.repositories
              ? ' · ' + f.repositories + ' ' + (f.repositories === 1 ? 'repository' : 'repositories')
              : '')
          : ok
            ? 'Gateway connection restored'
            : f.gateway === 'hooks'
              ? 'Repository hooks need repair'
              : f.gateway === 'queue'
                ? 'Check the delivery queue'
                : 'Gateway could not start',
      ]
    case 'report':
      return ['Applications', ok ? 'App report resolved' : reportTitles[f.report!]]
    case 'overflow':
      return ['Applications', 'Multiple actions failed']
    case 'archive':
      return ['System', 'Previous installation']
    case 'queue':
      return ['Studio', ok ? 'Queue resumed' : 'Queue paused']
    case 'build':
      return ['Studio', ok ? 'Local build passed' : 'Local build failed']
    case 'studio':
      return [
        'Studio',
        stopped
          ? 'Request stopped'
          : running
            ? 'Building in Studio'
            : ok
              ? x.title === 'Agent reply'
                ? 'Agent replied'
                : 'App built'
              : 'Studio request failed',
      ]
    case 'runtime':
      return ['AI', 'AI task']
    case 'flow':
      return [
        'Automations',
        stopped
          ? 'Run cancelled'
          : ok
            ? 'Run completed'
            : f.code === 'INTERRUPTED'
              ? 'Run interrupted'
              : 'Automation paused',
      ]
    case 'permission':
      return [
        'Permissions',
        [
          'Permission saved',
          'Allowed once',
          'Denied',
          'YOLO enabled for this window',
          'Access revoked',
        ].includes(x.title)
          ? x.title
          : 'Access reviewed',
      ]
    case 'app':
      return ['Applications', x.title === 'App log' ? 'App message' : ok ? 'App restarted' : 'App error']
    case 'launch':
      return ['Applications', ok ? 'App opened' : 'App could not open']
    case 'install':
      return [
        'Applications',
        x.title.startsWith('Rolled back ')
          ? 'Previous version restored'
          : x.title.startsWith('Updated ')
            ? 'App updated'
            : 'App installed',
      ]
    case 'host':
      return [
        'System',
        [
          'Lab window interrupted',
          'Lab Guide could not open',
          'Lab shortcut',
          'Profile could not open',
        ].includes(x.title)
          ? x.title
          : ok
            ? 'Completed in Lab'
            : result === 'Failed'
              ? 'Lab operation failed'
              : 'Lab activity',
      ]
    case 'capability': {
      const id = f.capability || ''
      return [category(id), names[id] || catalogue.get(id)?.name || 'App operation']
    }
  }
}

function problem(f: ActivityFacts, type: ActivityType, title: string): Copy {
  const code = f.code,
    device = f.capability?.startsWith('devices.')
  if (f.preview)
    return warning(
      'Preview needs review',
      'The installed app is unchanged.',
      'Check the preview in Studio.',
      'View in Studio',
    )
  switch (f.source) {
    case 'gateway':
      if (f.gateway === 'hooks')
        return warning(
          title,
          'One or more connected repositories may have stopped sending observations.',
          'Inspect the repository and test or repair its hooks.',
          'Review Gateway',
        )
      if (f.gateway === 'queue')
        return warning(
          title,
          'Some observations are waiting or could not be saved.',
          'Review delivery, resume the connection or clear rejected events.',
          'Review Gateway',
        )
      return warning(
        title,
        'External clients cannot reach this profile.',
        'Check the Gateway status, then try enabling it again.',
        'Review Gateway',
      )
    case 'report':
      return warning(
        title,
        'This issue was reported by the app.',
        'Open the app to review it.',
        'Open app',
      )
    case 'overflow':
      return warning(
        'Several actions failed',
        'There are more failures than can be shown separately.',
        'Review the affected operations in Diagnostics.',
        'Diagnostics',
        true,
      )
    case 'flow':
      return warning(
        f.dispatched
          ? 'Check the last run'
          : code === 'INTERRUPTED'
            ? 'Run interrupted'
            : 'Automation paused',
        f.dispatched
          ? 'A change or charge may have gone through. The automation is paused.'
          : 'Scheduled work has stopped.',
        f.dispatched
          ? 'Check completed steps before starting another run.'
          : 'Review the failed step and decide when to resume.',
        'Review run',
        true,
      )
    case 'queue':
      return warning(
        'Queue paused',
        'Pending prompts are saved.',
        code === 'POLICY'
          ? 'Review the attachments before resuming.'
          : 'Review the connection before resuming.',
        'Review queue',
      )
    case 'studio':
      return warning(
        code === 'INTERRUPTED' ? 'Studio was interrupted' : 'Studio request failed',
        'The last working draft is safe.',
        'Check the request in Studio before trying again.',
        'Review request',
        true,
      )
    case 'runtime':
      return warning(
        'AI task interrupted',
        'The last request may have been sent.',
        'Check the result in the app before trying again.',
        'Open app',
        true,
      )
    case 'build':
      return warning(
        'Build failed',
        'The last working version is unchanged.',
        'Check the build details in Studio.',
        'View in Studio',
        true,
      )
    case 'launch':
      return warning(
        'App could not open',
        'The app did not start.',
        'Try opening it again or review it in Studio.',
        'Open app',
        true,
      )
    case 'app':
      return warning(
        'App error',
        'Some features may be unavailable.',
        'Reopen the app or check its code in Studio.',
        'View in Studio',
        true,
      )
    case 'host':
      return warning(
        title,
        title === 'Lab window interrupted'
          ? 'The Lab window closed unexpectedly.'
          : 'Lab could not finish this action.',
        title === 'Lab Guide could not open'
          ? 'Reinstall Lab to restore the guide.'
          : 'Return to the Library and try again.',
        'Open Library',
        true,
      )
  }
  if (code === 'POLICY')
    return warning(
      'Blocked by policy',
      'This action is unavailable in this profile.',
      'Check the profile restrictions in Settings.',
      'Open settings',
    )
  if (
    device &&
    code &&
    ['OFFLINE', 'UNAVAILABLE', 'CHANGED', 'SIGN_IN', 'NOT_FOUND', 'TIMEOUT'].includes(code)
  )
    return warning(
      'Device unavailable',
      'Device information may be out of date.',
      'Reconnect the device, then refresh in the app.',
      'Open app',
    )
  if (type === 'Files' && code && ['DENIED', 'CHANGED', 'NOT_FOUND', 'UNAVAILABLE'].includes(code))
    return warning(
      f.capability?.includes('folder') || f.capability === 'files.list'
        ? 'Folder access required'
        : 'File access required',
      'The app cannot reach the selected item.',
      'Open the app and choose the item again.',
      'Open app',
    )
  if (code === 'DENIED')
    return warning(
      'Access required',
      'The app could not complete this action.',
      'Check access and request it again in the app.',
      'Permissions',
    )
  if (code === 'QUOTA' || code === 'BUDGET')
    return warning(
      'Usage limit reached',
      'The request could not continue.',
      'Check your allowance before trying again.',
      'Connections',
    )
  if (code && ['NO_ACCOUNT', 'SIGN_IN', 'CHANGED', 'UNAVAILABLE'].includes(code))
    return warning(
      code === 'SIGN_IN'
        ? 'Sign in again'
        : code === 'CHANGED'
          ? 'Connection changed'
          : 'Connection required',
      'The app can’t reach the selected service.',
      'Review the connection before trying again.',
      'Connections',
    )
  if (f.dispatched)
    return warning(
      'Check the last action',
      'The result of this action is uncertain.',
      'Check whether the change went through before retrying.',
      'Open app',
      true,
    )
  if (code === 'TIMEOUT' || code === 'OFFLINE' || code === 'LIMIT' || f.quiet)
    return warning(
      'Refresh paused',
      'Information may be out of date.',
      'Check the connection and refresh in the app.',
      'Open app',
    )
  return warning(
    'Action failed',
    'The app could not finish this action.',
    'Check the result in the app before retrying.',
    'Open app',
    true,
  )
}
const transient = new Set<Code>([
  'UNAVAILABLE',
  'OFFLINE',
  'TIMEOUT',
  'NOT_FOUND',
  'FAILED',
  'LIMIT',
  'BAD_RESPONSE',
  'CHANGED',
])
export function operationKey(appId: string | undefined, f: ActivityFacts, title?: string) {
  return opaque(
    appId,
    f.source,
    f.capability,
    !!f.preview,
    f.flow,
    f.scope || f.report || f.session,
    f.source === 'host' ? title : undefined,
  )
}

export function classify(x: Activity) {
  const f = x.facts || legacy(x)
  const capability = f.capability && catalogue.has(f.capability) ? f.capability : undefined
  const code = f.code && Object.hasOwn(recovery, f.code) ? f.code : undefined
  const passive = !!f.quiet && (!code || transient.has(code))
  const cancelled = f.stopped || code === 'CANCELLED'
  const outcome: Outcome =
    f.source === 'report' && x.kind === 'info'
      ? 'Warning'
      : cancelled
        ? 'Cancelled'
        : x.kind === 'running'
          ? 'Running'
          : x.kind === 'done'
            ? 'Successful'
            : x.kind !== 'error'
              ? 'Information'
              : passive ||
                  code === 'DENIED' ||
                  code === 'POLICY' ||
                  code === 'OFFLINE' ||
                  code === 'SIGN_IN' ||
                  code === 'UNAVAILABLE'
                ? 'Warning'
                : 'Failed'
  const [type, title] = describe(x, f, outcome)
  const item: ActivityItem = {
    id: x.id,
    appId: x.appId,
    at: x.at,
    type,
    title,
    outcome,
    count: 1,
    capability,
    code,
    preview: f.preview,
    flow: f.flow,
    run: f.run,
    task: f.task,
  }
  const security =
    f.source === 'permission' ||
    code === 'POLICY' ||
    code === 'DENIED' ||
    (code === 'CHANGED' && !passive)
  const failure = outcome === 'Failed' || outcome === 'Warning'
  const routine =
    !security &&
    f.source === 'capability' &&
    (f.quiet ||
      f.nested ||
      (!!capability &&
        ((catalogue.get(capability)?.effect === 'read' &&
          !/\.pick$|\.export$|^clipboard\.|^audio\.preview|^documents\.|^actions\.invoke/.test(
            capability,
          )) ||
          /^web\./.test(capability))))
  const op = operationKey(x.appId, { ...f, capability }, title)
  const probe = f.quiet && code === 'DENIED'
  const stream =
    probe || (f.source === 'gateway' && f.gateway === 'aggregate')
      ? 'background'
      : f.source === 'archive' ||
          (f.nested && !security) ||
          outcome === 'Running' ||
          x.title === 'App log'
        ? 'diagnostics'
        : routine && (!failure || passive) && (!cancelled || f.quiet)
          ? 'background'
          : 'recent'
  const group = stream === 'background' ? opaque(op, outcome, code) : undefined
  const actionable =
    !probe &&
    failure &&
    !f.nested &&
    !x.job &&
    f.source !== 'archive' &&
    f.source !== 'permission' &&
    code !== 'APPROVAL'
  return {
    item,
    op,
    source: f.source,
    stream,
    group,
    security,
    passive,
    problem: actionable ? problem(f, type, title) : undefined,
  }
}
export function approvalIssue(a: Approval): Issue {
  const capability = a.capability && catalogue.has(a.capability) ? a.capability : undefined
  return {
    id: a.id,
    appId: a.appId,
    flow: a.background ? a.job : undefined,
    title: 'Approval required',
    action: 'Review',
    impact: a.background ? 'An automation is waiting for access.' : 'The app is waiting for access.',
    next: 'Review the request to let it continue.',
    at: a.time,
    first: a.time,
    count: 1,
    seen: false,
    severity: 'approval',
    type: 'Permissions',
    capability,
    preview: a.preview,
  }
}
