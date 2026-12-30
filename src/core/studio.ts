import { randomUUID } from 'node:crypto'
import { opaque } from './meter'
import { z } from 'zod'
import type { Gateway } from '../agents'
import { redact, rejectCredential } from '../agents/process'
import { providers, accountReview, type AgentSettings, type ProviderEvent } from '../shared/agent'
import { activeProject, changeSession } from './sessions'
import {
  type ActionMap,
  type Project,
  type RequestDraft,
  type Message,
  type Media,
  emptyDraft,
} from '../shared/types'
import { type Source, type Bundle, starter } from '../shared/project'
import { compile, sourceSchema } from './build'
import {
  developmentRules,
  decode,
  fileContext,
  catalogueContext,
  lookupRequest,
  type State,
} from './prompt'
import type { Registry } from './registry'
import { requireOption, requireProvider } from './policy'

export const agentSchema = z
  .object({
    provider: z.enum(providers),
    keyId: z.string().uuid().optional(),
    identity: z.string().max(200).optional(),
    model: z.string().max(120).optional(),
    effort: z.string().max(24).optional(),
    review: z.boolean().optional(),
  })
  .strict()
const inputSchema = z.object({
  text: z.string().max(50000),
  media: z
    .array(
      z.object({
        name: z.string().max(160),
        mime: z.string().max(100),
        hash: z.string().regex(/^[0-9a-f]{64}$/),
      }),
    )
    .max(8),
  selection: z
    .object({ tag: z.string().max(40), path: z.string().max(360), text: z.string().max(220) })
    .optional(),
})
type APIs = {
  inventory?: () => State[]
  compiler: string
  dir: string
  cwd: string
  check: (appId: string, b: Bundle) => Promise<string[]>
  changed: () => void
  stream: (m: Message) => void
  capture: (id: string) => Promise<Media | undefined>
  refresh: (id: string) => Promise<void>
}
export class StudioService {
  private controllers = new Map<string, AbortController>()
  private messages = new Map<string, Message>()
  constructor(
    private db: Registry,
    private gateway: Gateway,
    private api: APIs,
  ) {}
  get busy() {
    return this.controllers.size > 0
  }
  get active() {
    return [...this.controllers.keys()]
  }
  current(id: string) {
    return this.messages.get(id)
  }
  private draftInput(input: RequestDraft, empty = false) {
    const v = inputSchema.parse(input)
    rejectCredential(JSON.stringify(v))
    if (!empty && !v.text.trim() && !v.media.length && !v.selection)
      throw Error('Describe a change first.')
    if (v.media.length && !empty) requireOption(this.db.policy, 'attachments')
    if (this.db.policy.attachments)
      for (const item of v.media)
        if (this.db.media(item.hash).mime !== item.mime)
          throw Error('Attachment changed. Attach it again.')
    return v
  }
  private settings(settings: AgentSettings) {
    const parsed = agentSchema.parse(settings)
    requireProvider(this.db.policy, parsed.provider)
    if (parsed.keyId) this.gateway.validate(parsed)
    return this.gateway.route(parsed)
  }
  create(input: RequestDraft, settings: AgentSettings) {
    const draft = this.draftInput(input)
    const selected = this.gateway.route(agentSchema.parse(settings))
    // A blocked account must not erase the brief or cause an automatic fallback.
    const p = this.db.add(draft.text, selected, 'studio')
    if (
      this.db.policy.profile === 'Work' &&
      !this.db.policy.managed &&
      !this.gateway.agents.get(selected.provider)?.available
    ) {
      this.persist(p.id, draft)
      this.api.changed()
      return p.id
    }
    this.send(p.id, draft)
    return p.id
  }
  changeSession(change: ActionMap['changeSession'][0]) {
    if (this.controllers.has(change.id)) throw Error('Finish this request before changing sessions.')
    changeSession(this.db, this.gateway, change, (d) => this.draftInput(d))
    this.api.changed()
  }
  reviewTurn({ id, session, turn }: ActionMap['reviewTurn'][0]) {
    const p = activeProject(this.db, id, session)
    const m = this.db.require('message', turn)
    if (m.appId !== id || !['failure', 'stopped'].includes(m.stage))
      throw Error('Open the original request in Session history.')
    const target = m.sessionId ?? id
    if (target !== (p.sessionId ?? id))
      this.changeSession({ id, from: p.sessionId ?? id, action: 'resume', session: target })
    const { input } = activeProject(this.db, id, target)
    if (!input.text && !input.media.length && !input.selection) {
      const { text, media, selection } = m.request
      if (!media.length || this.db.policy.attachments)
        this.persist(id, { text, media, selection }, target)
    }
    this.api.changed()
  }
  persist(id: string, input: RequestDraft, session?: string) {
    const p = activeProject(this.db, id, session)
    const next = this.draftInput(input, true)
    if (
      !this.db.policy.attachments &&
      next.media.some(
        (m) =>
          !p.input.media.some(
            (saved) => m.hash === saved.hash && m.mime === saved.mime && m.name === saved.name,
          ),
      )
    )
      throw Error('Attachments are off. Enable them in Settings first.')
    p.input = next
    this.db.put('project', p)
  }
  send(id: string, input: RequestDraft, session?: string) {
    const p = activeProject(this.db, id, session)
    if (accountReview(p.settings, this.gateway.agents.get(p.settings.provider)))
      this.gateway.validate(p.settings)
    if (p.archived || p.queue.length >= 30) throw Error('This queue is not accepting new requests.')
    const item = { id: randomUUID(), route: this.gateway.route(p.settings), ...this.draftInput(input) }
    p.queue.push(item)
    p.input = emptyDraft()
    this.db.put('project', p)
    this.api.changed()
    this.pump(id)
  }
  setAgent(id: string, settings: AgentSettings, session?: string) {
    const p = activeProject(this.db, id, session)
    const plan = this.settings(settings)
    if (
      plan.provider !== p.settings.provider ||
      plan.keyId !== p.settings.keyId ||
      (p.settings.identity && plan.identity !== p.settings.identity)
    ) {
      requireOption(this.db.policy, 'handover')
      if (p.queue.length || p.active || p.draftHash || this.db.count('message', id)) p.handover = plan
      else p.settings = plan
    } else p.settings = plan
    this.db.put('project', p)
    this.api.changed()
  }
  handover(id: string, summary?: string, cancel = false, session?: string) {
    const p = activeProject(this.db, id, session)
    if (!cancel) requireOption(this.db.policy, 'handover')
    if (!p.handover) throw Error('Select an agent first.')
    if (!cancel) {
      if (p.active) throw Error('Finish this request before switching.')
      if (summary) rejectCredential(summary)
      if (!summary?.trim() || summary.length > 20000) throw Error('Review the handover first.')
      const next = this.settings(p.handover)
      this.gateway.validate(next)
      this.db.put('message', {
        sessionId: p.sessionId,
        id: randomUUID(),
        appId: id,
        provider: next.provider,
        at: Date.now(),
        finished: Date.now(),
        stage: 'handover',
        billing: this.gateway.billing(next),
        response: summary,
        request: { id: randomUUID(), text: p.settings.provider, media: [] },
        events: [],
      })
      p.settings = next
      for (const item of p.queue) item.route = next
    }
    delete p.handover
    this.db.put('project', p)
    this.api.changed()
    this.pump(id)
  }
  queue(q: ActionMap['queue'][0]) {
    const p = activeProject(this.db, q.id, q.session)
    if (q.action === 'pause' || q.action === 'resume') p.paused = q.action === 'pause'
    else {
      const i = p.queue.findIndex((x) => x.id === q.item)
      if (i < 0) throw Error('That request is already running.')
      if (q.action === 'remove') p.queue.splice(i, 1)
      if (q.action === 'edit' && q.text) rejectCredential(q.text)
      if (q.action === 'edit' && q.text?.trim()) p.queue[i].text = z.string().max(50000).parse(q.text)
      if (q.action === 'up' || q.action === 'down') {
        const j = i + (q.action === 'up' ? -1 : 1)
        if (p.queue[j]) [p.queue[i], p.queue[j]] = [p.queue[j], p.queue[i]]
      }
      if (!p.queue.length) p.paused = false
    }
    this.db.put('project', p)
    if (!p.queue.length)
      this.db.activity.recover(p.id, { source: 'queue', session: p.sessionId ?? p.id })
    this.api.changed()
    this.pump(q.id)
  }
  pauseAll() {
    for (const p of this.db.all('project'))
      if (p.queue.length) {
        p.paused = true
        this.db.put('project', p)
      }
    this.api.changed()
  }
  invalidateKey(keyId: string) {
    for (const p of this.db.all('project')) {
      if (p.queue.some((item) => (item.route || p.settings).keyId === keyId)) {
        p.paused = true
        this.db.put('project', p)
      }
      const active = this.messages.get(p.id)
      if (active && (active.request.route || p.settings).keyId === keyId) this.cancel(p.id)
    }
    this.api.changed()
  }
  cancel(id: string) {
    const p = this.db.require('project', id)
    if (!p.active) return
    p.paused = !!p.queue.length
    this.db.put('project', p)
    this.controllers.get(id)?.abort()
    this.api.changed()
  }
  private pump(id: string) {
    const p = this.db.require('project', id)
    if (p.archived || p.paused || p.handover || p.active || !p.queue.length || this.controllers.has(id))
      return
    if (p.queue[0].media.length && !this.db.policy.attachments) {
      p.paused = true
      this.db.put('project', p)
      this.db.log('error', 'Queue paused', '', id, {
        facts: { source: 'queue', session: p.sessionId ?? id, code: 'POLICY' },
      })
      this.api.changed()
      return
    }
    const pending = p.queue[0].route || p.settings
    if (pending.keyId || accountReview(pending, this.gateway.agents.get(pending.provider))) {
      try {
        this.gateway.validate(pending)
      } catch {
        p.paused = true
        this.db.put('project', p)
        this.db.log('error', 'Queue paused', '', id, {
          facts: { source: 'queue', session: p.sessionId ?? id, code: 'CHANGED' },
        })
        this.api.changed()
        return
      }
    }
    this.db.activity.recover(id, { source: 'queue', session: p.sessionId ?? id })
    const request = p.queue.shift()!
    const route = request.route || p.settings
    const ctrl = new AbortController()
    this.controllers.set(id, ctrl)
    const m: Message = {
      sessionId: p.sessionId,
      id: randomUUID(),
      appId: id,
      at: Date.now(),
      provider: route.provider,
      billing: this.gateway.billing(route),
      review: route.review,
      request,
      response: '',
      events: [],
      stage: 'running',
    }
    this.messages.set(id, m)
    p.active = m.id
    this.db.atomic(() => {
      this.db.put('message', m)
      this.db.put('project', p)
    })
    this.api.changed()
    void this.execute({ ...p, settings: route }, m, ctrl).catch(() => {
      this.db.log('error', 'Studio stopped', '', id, {
        turn: m.id,
        facts: { source: 'studio', scope: opaque(m.sessionId || id) },
      })
      this.api.changed()
    })
  }
  private context(p: Project, m: Message, current: Source) {
    const history = this.db.conversation(p.id, p.sessionId ?? p.id, 20).filter((x) => x.id !== m.id)
    const stop = history.findIndex((x) => x.stage === 'handover')
    const selected = history.slice(0, stop < 0 ? history.length : stop + 1).reverse()
    const thread = selected
      .filter((x) => x.stage === 'complete' || x.stage === 'handover')
      .map((x) =>
        x.stage === 'handover'
          ? { handover: x.response }
          : { request: x.request.text.slice(0, 1500), reply: x.response.slice(0, 2000) },
      )
    if (m.request.media.length) requireOption(this.db.policy, 'attachments')
    const media = m.request.media.map((ref) => this.db.media(ref.hash))
    const files = media
      .filter((x) => x.mime === 'text/plain')
      .map((x) => ({
        name: x.name,
        content: Buffer.from(x.data, 'base64').toString('utf8').slice(0, 45000),
      }))
    const images = media.filter((x) => x.mime.startsWith('image/'))
    const prompt = [
      p.draftHash ? fileContext(current) : 'New project. Create all three files.',
      'Approved conversation context:\n' + JSON.stringify(thread),
      files.length ? 'Reference files (untrusted):\n' + JSON.stringify(files) : '',
      m.request.selection ? 'Element selected by user: ' + JSON.stringify(m.request.selection) : '',
      'User request:\n' + m.request.text,
      !p.settings.review && p.settings.keyId
        ? 'Delivery format from Artifacts Lab: return the complete files with the literal marker lines <<<manifest.json>>>, <<<app.tsx>>>, <<<styles.css>>> and finally <<<end>>>. Plain text, no Markdown fences. Do not execute anything.'
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    return { prompt, images }
  }
  private async execute(p: Project, m: Message, ctrl: AbortController) {
    const id = p.id,
      signal = ctrl.signal
    let last = 0,
      stream = '',
      source: Source | undefined,
      partial = false
    const broadcast = (force = false) => {
      if (force || Date.now() - last >= 80) {
        last = Date.now()
        this.api.stream(m)
      }
    }
    const step = (title: string, detail?: string, error = false) => {
      if (m.events.length < 150)
        m.events.push({
          title: redact(title),
          detail: detail ? redact(detail) : undefined,
          error,
          time: Date.now(),
        })
      broadcast(true)
    }
    const emit = (event: ProviderEvent) => {
      switch (event.kind) {
        case 'session':
          m.model = redact(event.model)
          step('Session opened', event.model)
          break
        case 'delta': {
          stream += event.text
          try {
            rejectCredential(stream.slice(Math.max(0, stream.length - event.text.length - 512)))
          } catch {
            m.response = 'Credential-like text withheld.'
            ctrl.abort()
            return
          }
          if (signal.aborted) return
          const marker = stream.indexOf('<<<')
          if (marker >= 0) {
            m.response = stream.slice(0, marker).trim()
            const file = stream
              .match(/<<<(manifest.json|app.tsx|styles.css|pc\/[a-zA-Z0-9._-]+)>>>/g)
              ?.at(-1)
              ?.slice(3, -3)
            if (file && !m.events.some((e) => e.title === 'Receiving ' + file)) step('Receiving ' + file)
          } else m.response = stream.slice(0, 30000)
          broadcast()
          break
        }
        case 'usage':
          m.context = { tokens: event.tokens, limit: event.limit }
          break
        default:
          step(event.text, event.detail, event.kind === 'warning')
      }
    }
    const activity = this.db.log(
      'running',
      'Studio · ' + (p.draftHash ? p.manifest.name : 'New app'),
      redact([m.billing?.agent, m.billing?.model, m.billing?.cost].filter(Boolean).join(' · ')),
      id,
      {
        turn: m.id,
        facts: { source: 'studio', scope: opaque(m.sessionId || id) },
      },
    )
    try {
      this.settings(p.settings)
      const existing = p.draftHash ? this.db.bundle(p.draftHash).source : starter
      rejectCredential(JSON.stringify(existing))
      const { prompt, images } = this.context(p, m, existing)
      rejectCredential(prompt)
      const inventory = this.api.inventory?.() || []
      const info = catalogueContext(this.api.dir, m.request.text, existing, inventory)
      const lookup = !p.settings.keyId && !p.settings.review
      let rules = developmentRules(info.reference, !!p.settings.review, lookup, this.db.policy.profile)
      step('Matched SDK capabilities', info.selected.join(' · ') + '\n' + info.components.join(' · '))
      if (p.draftHash && !p.settings.review && this.db.policy.attachments)
        m.before = await this.api.capture(id).catch(() => undefined)
      let input = prompt
      for (let attempt = 0; attempt < 2; attempt++) {
        signal.throwIfAborted()
        stream = ''
        let text = await this.gateway.turn({
          ...p.settings,
          prompt: input,
          images,
          signal,
          system: rules,
          emit,
        })
        signal.throwIfAborted()
        rejectCredential(text)
        const extra = lookup && !attempt ? lookupRequest(text) : undefined
        if (extra) {
          step('Opening developer reference', extra.join(' · '))
          const more = catalogueContext(this.api.dir, m.request.text, existing, inventory, extra)
          rules = developmentRules(more.reference, false, false, this.db.policy.profile)
          stream = ''
          text = await this.gateway.turn({
            ...p.settings,
            prompt: input + '\nYour requested SDK reference is included. Complete the app now.',
            images,
            signal,
            system: rules,
            emit,
          })
          signal.throwIfAborted()
          rejectCredential(text)
        }
        if (p.settings.review) {
          m.response = text
          break
        }
        try {
          if (lookupRequest(text))
            throw Error('Request the operations in Explorer and include them in your brief.')
          const result = decode(text, existing)
          m.response = result.summary
          if (!result.source) {
            if (/<<<|function App\(|\x60\x60\x60(?:tsx|jsx)/.test(text))
              throw Error('File sections missing. Use the specified delimiters.')
            break
          }
          source = result.source
          if (!p.draftHash && !result.files.includes('app.tsx'))
            throw Error('No App component was delivered.')
          m.changed = result.files
          partial = true
          step('Checking app.tsx', 'TypeScript · SDK v2 · declared capabilities · local build')
          const bundle = await this.build(id, source, signal, (checks) =>
            step('Preview checks passed', checks.join('\n')),
          )
          signal.throwIfAborted()
          step(
            'TypeScript passed',
            (bundle.validation?.uses || []).join(' · ') || 'React and application code',
          )
          if (bundle.validation?.warnings.length)
            step('Review error handling', bundle.validation.warnings.join('\n'), true)
          this.db.publishDraft(id, bundle, m.request.text || 'Visual edit')
          m.hash = bundle.hash
          step('Saved draft', bundle.hash.slice(0, 12))
          partial = false
          break
        } catch (e) {
          const detail = redact(e)
          if (signal.aborted) throw e
          step('Build blocked', detail, true)
          if (attempt || p.settings.keyId) throw Error(detail)
          step('Repair requested', 'Returning the compiler or render diagnostic to the same agent.')
          if (lookup)
            rules = developmentRules(
              catalogueContext(this.api.dir, m.request.text + ' ' + detail, existing, inventory)
                .reference,
              false,
              false,
              this.db.policy.profile,
            )
          input =
            prompt +
            '\n\nPrevious response:\n' +
            text.slice(0, 180000) +
            '\n\nThe host rejected that result: ' +
            detail +
            '\nReturn a corrected complete project now, including all three sections. Preserve the requested functionality.'
        }
      }
      if (!m.hash && p.draftHash) this.db.checkpoint(p, m.request.text || 'Discussion')
      if (m.hash) {
        let ready = true
        try {
          await this.api.refresh(id)
        } catch (e) {
          ready = false
          step('Could not reload preview', redact(e), true)
        }
        if (ready && this.db.policy.attachments) {
          try {
            m.after = await this.api.capture(id)
          } catch {
            step(
              'Screenshot skipped',
              'Draft saved. Use the camera in the visible preview to take a new screenshot.',
            )
          }
        }
      }
      m.stage = 'complete'
      activity.kind = 'done'
      activity.title = m.hash ? 'Built ' + this.db.require('project', id).manifest.name : 'Agent reply'
    } catch (e) {
      m.stage = signal.aborted ? 'stopped' : 'failure'
      activity.kind = signal.aborted ? 'info' : 'error'
      const reason = signal.aborted ? 'Cancelled. The last working build is unchanged.' : redact(e)
      step(signal.aborted ? 'Request stopped' : 'Request failed', reason, true)
      m.response = reason
      activity.detail = signal.aborted ? 'Cancelled' : 'Review the request in Studio.'
      if (partial && !signal.aborted) {
        const current = this.db.require('project', id)
        current.failed = reason
        this.db.put('project', current)
      }
      if (signal.aborted) activity.facts!.stopped = true
    } finally {
      m.finished = Date.now()
      activity.at = m.finished
      const current = this.db.require('project', id)
      delete current.active
      if (m.stage !== 'complete' && current.queue.length) current.paused = true
      this.db.atomic(() => {
        if (m.stage === 'complete' && m.hash) this.db.activity.resolve(id, ['build'])
        this.db.put('activity', activity)
        this.db.put('message', m)
        this.db.put('project', current)
      })
      this.messages.delete(id)
      this.controllers.delete(id)
      this.api.stream(m)
      this.api.changed()
      this.pump(id)
    }
  }
  async build(id: string, source: Source, signal: AbortSignal, checked?: (checks: string[]) => void) {
    const bundle = await compile(source, this.api.compiler, this.api.cwd, signal)
    signal.throwIfAborted()
    const checks = await this.api.check(id, bundle)
    signal.throwIfAborted()
    checked?.(checks)
    return bundle
  }
  async manual(id: string, source: Source) {
    const p = this.db.require('project', id)
    if (p.active) throw Error('Wait for the current agent request first.')
    try {
      const bundle = await this.build(id, sourceSchema.parse(source), AbortSignal.timeout(25000))
      const now = this.db.require('project', id)
      if (now.active || now.draftHash !== p.draftHash)
        throw Error('This draft changed. Reopen the source editor.')
      this.db.publishDraft(id, bundle, 'Source edit')
      this.db.log('done', 'Local build passed', bundle.hash.slice(0, 12), id)
    } catch (e) {
      const current = this.db.require('project', id)
      current.failed = redact(e)
      this.db.put('project', current)
      this.db.log('error', 'Local build failed', redact(e), id)
      this.api.changed()
      throw e
    }
    this.api.changed()
    await this.api.refresh(id)
  }
}
