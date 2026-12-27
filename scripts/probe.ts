import { Gateway } from '../src/agents'
import { type Provider, providers } from '../src/shared/agent'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const g = new Gateway(resolve('.local/agents'))
const info = await g.discover()
mkdirSync('evidence', { recursive: true })
console.log(info.map((a) => [a.id, a.version, a.auth, a.models.length, a.issue]))
const results: unknown[] = []
const mode = process.argv[2] || 'proof'
const ids = process.argv.slice(3) as Provider[]
for (const provider of ids.length ? ids : providers) {
  const ctrl = new AbortController(),
    counts: Record<string, number> = {}
  const started = Date.now()
  const timeout = setTimeout(() => ctrl.abort(), 90000)
  const report: any = { provider, mode, counts }
  try {
    const result = await g.turn({
      provider,
      prompt:
        mode === 'cancel'
          ? 'Write a list of the first thirty small integers.'
          : 'What is the name of the coffee journal in this screenshot? Output the name and a JavaScript constant declaration for the sum of 18 and 24. No tools. Two lines.',
      system:
        'You are in an isolated visual programming test. Return only the answer in text. Do not use any tools, files or commands.',
      images:
        mode === 'cancel'
          ? []
          : [
              {
                name: 'daybreak.png',
                mime: 'image/png',
                data: readFileSync('docs/images/daybreak.png').toString('base64'),
              },
            ],
      signal: ctrl.signal,
      emit: (e) => {
        counts[e.kind] = (counts[e.kind] || 0) + 1
        if (e.kind === 'session') {
          report.model = e.model
          if (mode === 'cancel') setTimeout(() => ctrl.abort(), 500)
        }
        if (e.kind === 'warning') report.warning = e.text
      },
    })
    report.output = result.slice(0, 200)
  } catch (e) {
    report.error = (e as Error).message.slice(0, 500)
  } finally {
    clearTimeout(timeout)
  }
  report.ms = Date.now() - started
  results.push(report)
  console.log(report)
}
writeFileSync(
  'evidence/probe-' + mode + (ids.length ? '-' + ids.join('-') : '') + '.json',
  JSON.stringify({ info, results }, null, 2),
)
