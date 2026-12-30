import { z } from 'zod'
import { requireOption } from './policy'
import { rejectCredential } from '../agents/process'
import { starter } from '../shared/project'
import { sessions } from './sessions'
import type { Registry } from './registry'
import type { StudioService } from './studio'
import type { Broker } from './broker'
import type { ActionMap } from '../shared/types'
import type { Policy } from '../shared/profile'

type ShellCommands = {
  [K in keyof ActionMap]: (arg: ActionMap[K][0]) => ActionMap[K][1] | Promise<ActionMap[K][1]>
}
export function platformCommands(host: {
  db: Registry
  broker: Broker
  policy: Policy
  studio: StudioService
  changed: () => void
}): Pick<
  ShellCommands,
  | 'sessions'
  | 'reviewTurn'
  | 'changeSession'
  | 'preferences'
  | 'studio'
  | 'create'
  | 'send'
  | 'cancel'
  | 'queue'
  | 'draft'
  | 'handover'
  | 'attach'
  | 'media'
  | 'source'
  | 'saveSource'
  | 'saveCheckpoint'
  | 'deleteCheckpoint'
  | 'pin'
  | 'respond'
  | 'withdraw'
  | 'revoke'
  | 'forgetHandle'
  | 'saveFlow'
  | 'automation'
  | 'job'
  | 'history'
  | 'acknowledge'
  | 'dismiss'
  | 'restoreIssue'
  | 'stopOperation'
> {
  return {
    sessions: (id) => sessions(host.db, id),
    reviewTurn: (r) => host.studio.reviewTurn(r),
    changeSession: (change) => host.studio.changeSession(change),
    preferences: ({ id, settings, session }) => host.studio.setAgent(id, settings, session),
    studio: ({ id, limit }) => {
      const session = host.db.require('project', id).sessionId ?? id
      const messages = host.db.conversation(id, session, Math.min(Math.max(1, limit), 500)).reverse()
      const active = host.studio.current(id)
      if (active && messages.at(-1)?.id === active.id) messages[messages.length - 1] = active
      return {
        messages,
        count: host.db.conversationCount(id, session),
        versions: host.db.all('version', id),
        keys: host.db.keys(id, 'installed'),
      }
    },
    create: (r) => host.studio.create(r.input, r.settings),
    send: (r) => host.studio.send(r.id, r.input, r.session),
    cancel: (id) => host.studio.cancel(id),
    queue: (q) => host.studio.queue(q),
    draft: (r) => host.studio.persist(r.id, r.input, r.session),
    handover: (r) => host.studio.handover(r.id, r.summary, r.cancel, r.session),
    attach: (file) => {
      requireOption(host.policy, 'attachments')
      const v = z
        .object({
          mime: z.enum(['image/png', 'image/jpeg', 'image/webp', 'text/plain']),
          name: z.string().max(160),
          data: z
            .string()
            .max(11000000)
            .regex(/^[A-Za-z0-9+/=]+$/),
        })
        .parse(file)
      rejectCredential(v.name)
      if (v.mime === 'text/plain') rejectCredential(Buffer.from(v.data, 'base64').toString('utf8'))
      return host.db.attach(v)
    },
    media: (hash) => {
      requireOption(host.policy, 'attachments')
      const m = host.db.media(hash)
      return 'data:' + m.mime + ';base64,' + m.data
    },
    source: ({ id, hash }) => {
      const p = host.db.require('project', id)
      if (
        hash &&
        hash !== p.draftHash &&
        hash !== p.upgrade?.source &&
        hash !== p.upgrade?.installed?.hash &&
        !host.db.all('version', id).some((v) => v.hash === hash)
      )
        throw Error('No matching source')
      return hash || p.draftHash ? host.db.bundle((hash || p.draftHash)!).source : starter
    },
    saveSource: ({ id, source }) => host.studio.manual(id, source),
    saveCheckpoint: ({ id, label }) => {
      host.db.checkpoint(host.db.require('project', id), label || 'Manual checkpoint', true)
      host.changed()
    },
    deleteCheckpoint: ({ id, version }) => {
      const v = host.db.require('version', version)
      if (v.appId !== id || v.kind !== 'manual') throw Error('No matching manual checkpoint')
      host.db.delete('version', v.id)
      host.changed()
    },
    pin: (id) => {
      const p = host.db.require('project', id)
      p.pinned = !p.pinned
      host.db.put('project', p)
      host.changed()
    },
    respond: (r) =>
      host.broker.respond(
        r.id,
        z.enum(['allow', 'once', 'deny', 'yolo', 'allowMetered']).parse(r.choice),
      ),
    withdraw: ({ owner, name }) => host.broker.publications.withdraw(owner, name),
    revoke: (id) => host.broker.revoke(id),
    forgetHandle: ({ appId, id }) => {
      host.broker.files.release(appId, id)
      host.broker.reconcile(appId)
    },
    saveFlow: ({ appId, recipe, id }) => host.broker.flows.save(appId, recipe, id).id,
    automation: (r) => {
      host.broker.flows.control(r.id, r.action)
    },
    job: (r) => host.broker.manage(r.id, r.action),
    history: (q) => host.db.activity.page(q),
    acknowledge: (id) => {
      host.db.activity.change(id, 'seen')
      host.changed()
    },
    dismiss: (id) => {
      host.db.activity.change(id, 'dismissed')
      host.changed()
    },
    restoreIssue: (id) => {
      host.db.activity.change(id, 'open')
      host.changed()
    },
    stopOperation: (id) => host.broker.stopOperation(z.string().uuid().parse(id)),
  }
}

export function platformState(host: { db: Registry; broker: Broker; studio: StudioService }) {
  return {
    scenarios: host.broker.previewScenarios,
    services: host.broker.services.state(),
    tasks: host.db.all('task', undefined, 100).map(({ id, appId, at, end, status, calls, images }) => ({
      id,
      appId,
      at,
      end,
      status,
      calls,
      images,
    })),
    settings: host.db.settings(),
    projects: host.db.all('project'),
    publications: host.broker.publications.info(),
    grants: host.db.all('grant'),
    capabilities: host.broker.inventory(),
    handles: host.broker.files.summaries(),
    jobs: host.db.all('job'),
    flows: host.db.all('flow'),
    executions: host.db.all('execution', undefined, 150),
    approvals: host.broker.approvals(),
    activity: host.db.activity.latest(),
    activityRevision: host.db.activity.revision,
    operations: host.broker.operations(),
    builds: host.studio.active.flatMap((appId) => {
      const m = host.studio.current(appId)
      return m ? [{ id: m.id, appId, at: m.at, title: 'Working in Studio', steps: m.events.length }] : []
    }),
    realPreview: host.broker.realPreview,
    pcAudit: host.db.pcAudit(),
    pcYolo: host.broker.pcYolo(),
    yolo: host.broker.yolo(),
  }
}
