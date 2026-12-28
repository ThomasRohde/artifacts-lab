import { catalogue } from '../contracts/catalog'
import { safeJSON, validate } from '../contracts/schema'
import { stop, errorOf } from '../contracts/errors'
import { canReadHere, playgroundId, type Trial, type TrialResult } from '../shared/explore'
import { starter } from '../shared/project'
import { developmentRoute } from '../shared/agent'
import { exampleResult, scenarioError } from './simulation'
import { redact } from '../agents/process'
import type { Broker } from './broker'

export class Explorer {
  private current?: { key: string; controller: AbortController }
  constructor(private broker: Broker) {}
  cancel(key?: string) {
    if (this.current && (!key || this.current.key === key)) this.current.controller.abort()
  }
  draft(ids: string[]) {
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 12 || new Set(ids).size !== ids.length)
      stop('INVALID')
    const entries = ids.map((id) => catalogue.get(id) || stop('UNSUPPORTED'))
    const db = this.broker.db
    const lines = entries.map(
      (c) => '- ' + c.name + ' using lab.' + c.path + ' (' + c.id + ' v' + c.version + ')',
    )
    const name = entries.length > 1 ? entries[0].domain + ' workspace' : entries[0].name
    const p = db.add(name, developmentRoute(db.settings()), 'studio')
    p.input.text =
      'Build an app that helps me ' +
      entries[0].name.toLowerCase() +
      '.\n\nUse these capabilities:\n' +
      lines.join('\n') +
      '\n\nAsk before external changes. Keep the app useful when a connection is missing and label simulated data in preview.'
    db.put('project', p)
    this.broker.hooks.changed()
    return p.id
  }
  async run(t: Trial, focused: () => boolean): Promise<TrialResult> {
    const start = Date.now(),
      live = t.live === true,
      d = catalogue.get(t.id)
    if (!d || typeof t.key !== 'string' || t.key.length > 100) stop('INVALID')
    if (this.current && !this.current.controller.signal.aborted)
      stop('LIMIT', 'Finish the current trial first.')
    const controller = new AbortController(),
      signal = controller.signal
    this.current = { key: t.key, controller }
    try {
      try {
        safeJSON(t.input)
        validate(d.input, t.input, 'Inputs')
      } catch (e) {
        stop('INVALID', redact(e))
      }
      let value
      if (!live) {
        const issue = scenarioError(t.scenario)
        if (issue) stop(issue)
        if (t.scenario === 'Slow response')
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(resolve, 2000)
            signal.addEventListener(
              'abort',
              () => {
                clearTimeout(timer)
                reject(signal.reason)
              },
              { once: true },
            )
          })
        value = exampleResult(t.id, t.scenario, t.input)
        validate(d.output, value, 'Example result')
      } else {
        if (!canReadHere(d.id) || d.effect !== 'read' || d.billing !== 'none' || !focused())
          stop(
            'DENIED',
            'Only selected read operations are available here. Open a reviewed app for this action.',
          )
        value = await this.broker.invoke(
          {
            appId: playgroundId,
            target: 'preview',
            hash: '',
            windowId: -1,
            manifest: {
              ...starter.manifest,
              name: 'Capability Explorer',
              capabilities: { required: [d.id], optional: [] },
            },
            focused,
            signal,
            checkpoint: true,
            delta: () => {},
          },
          t.id,
          t.input,
          0,
          60000,
        )
      }
      return { live, value, elapsed: Date.now() - start }
    } catch (e) {
      const issue = errorOf(e, redact(e))
      return {
        live,
        code: issue.code,
        error: issue.message,
        recovery: issue.recovery,
        elapsed: Date.now() - start,
      }
    } finally {
      if (this.current?.controller === controller) this.current = undefined
    }
  }
}
