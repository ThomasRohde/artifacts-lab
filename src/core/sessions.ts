import { randomUUID } from 'node:crypto'
import type { Registry } from './registry'
import type { Gateway } from '../agents'
import { accountReview } from '../shared/agent'
import {
  emptyDraft,
  type StudioSession,
  type SessionInfo,
  type Project,
  type SessionChange,
  type RequestDraft,
} from '../shared/types'
import { requireOption, requireProvider } from './policy'

export function activeProject(db: Registry, id: string, session?: string) {
  const p = db.require('project', id)
  // Older callers without a session token can only target the initial conversation.
  if ((session ?? id) !== (p.sessionId ?? id))
    throw Error('This session changed. Reopen it from Session history.')
  return p
}

function current(p: Project): StudioSession {
  return {
    id: p.sessionId ?? p.id,
    appId: p.id,
    at: p.sessionAt ?? p.created,
    settings: p.settings,
    input: p.input,
    queue: p.queue,
  }
}

export function sessions(db: Registry, id: string): SessionInfo[] {
  const active = current(db.require('project', id))
  return [active, ...db.all('session', id)].map((s) => {
    const [last] = db.conversation(id, s.id, 1)
    const draft = !!(s.input.text.trim() || s.input.media.length || s.input.selection)
    const subject =
      s.input.text ||
      s.queue[0]?.text ||
      (last?.stage === 'handover' ? last.response : last?.request.text)
    return {
      id: s.id,
      at: s.at,
      title:
        subject?.replace(/\s+/g, ' ').trim().slice(0, 100) ||
        (last || draft ? 'Visual edit' : 'New session'),
      provider: s.settings.provider,
      queued: s.queue.length,
      draft,
      count: db.conversationCount(id, s.id),
      latestFailure:
        last && (last.stage === 'failure' || last.stage === 'stopped') ? last.id : undefined,
    }
  })
}

// No SDK process is resumed here. Exchange just the conversational state in a
// single transaction. Code, versions, runtime, permissions and user data stay put.
export function changeSession(
  db: Registry,
  gateway: Gateway,
  change: SessionChange,
  checkDraft: (d: RequestDraft) => RequestDraft,
) {
  db.atomic(() => {
    const p = activeProject(db, change.id, change.from)
    if (p.archived || p.active || p.handover)
      throw Error('Finish the request or handover before changing sessions.')
    const before = current(p)
    let next: StudioSession
    if (change.action === 'resume') {
      if (change.session === before.id) return
      next = db.require('session', change.session)
      if (next.appId !== p.id) throw Error('This session belongs to another app.')
      db.delete('session', next.id)
    } else if (change.action === 'new') {
      const settings = { ...p.settings }
      requireProvider(db.policy, settings.provider)
      const agent = gateway.agents.get(settings.provider)
      const review = accountReview(settings, agent)
      if (review || change.account !== undefined) {
        requireOption(db.policy, 'handover')
        if (
          !review ||
          settings.keyId ||
          !agent?.available ||
          !agent.identity ||
          change.account !== agent.identity
        )
          throw Error('Review the signed-in account before starting a new session.')
        settings.identity = agent.identity
        gateway.validate(settings)
      }
      // Preserve explicit model, subscription or key. An unavailable route stays
      // unavailable, and a new session never silently substitutes another one.
      next = {
        id: randomUUID(),
        appId: p.id,
        at: Date.now(),
        settings: gateway.route(settings),
        input: emptyDraft(),
        queue: [],
      }
      if (change.restore === 'draft') next.input = checkDraft(before.input)
      else if (change.restore !== undefined) {
        const [last] = db.conversation(p.id, before.id, 1)
        if (!last || last.id !== change.restore || !['failure', 'stopped'].includes(last.stage))
          throw Error('The previous request changed. Open Session history to review it.')
        const { text, media, selection } = last.request
        next.input = checkDraft({ text, media, selection })
      }
    } else throw Error('Unknown session action.')
    db.put('session', before)
    p.sessionId = next.id
    p.sessionAt = next.at
    p.settings = next.settings
    p.input = next.input
    p.queue = next.queue
    p.paused = next.queue.length > 0
    db.put('project', p)
  })
}
