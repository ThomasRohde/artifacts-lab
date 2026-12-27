import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import { Gateway } from '../src/agents'
import { decode, developmentRules } from '../src/core/prompt'
import { starter } from '../src/shared/project'
import { compile } from '../src/core/build'
const gateway = new Gateway(resolve('.local/agents'))
await gateway.discover()
const text = await gateway.turn({
  provider: 'codex',
  effort: 'low',
  system: developmentRules('src/sdk/lab.d.ts'),
  prompt:
    'Create a tiny coral-themed test utility that converts a numeric input from seconds to minutes. Pure local arithmetic. Keep code under 25 lines. Include DOM checks.',
  images: [],
  signal: AbortSignal.timeout(120000),
  emit: (event) => {
    if (event.kind === 'status') console.log(event.text)
  },
})
const result = decode(text, starter)
if (!result.source || !result.files?.includes('app.tsx')) throw Error(result.summary)
const bundle = await compile(
  result.source,
  resolve('node_modules/@esbuild/win32-x64/esbuild.exe'),
  resolve('.local'),
)
writeFileSync('.local/vertical.json', JSON.stringify(bundle, null, 2))
console.log(result.summary, result.files, bundle.hash, bundle.js.length)
