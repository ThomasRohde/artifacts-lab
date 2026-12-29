export const icons = [
  'wave',
  'timer',
  'notebook',
  'planet',
  'palette',
  'audio',
  'peak',
  'calendar',
  'lens',
  'bars',
  'plane',
  'layers',
  'compass',
  'leaf',
  'spark',
  'sun',
  'pencil',
  'pulse',
  'trace',
  'coffee',
  'book',
  'bolt',
  'moon',
  'flame',
  'cube',
  'clock',
  'list',
  'star',
  'cloud',
  'calculator',
  'flask',
] as const
export const tones = [
  'ocean',
  'cobalt',
  'pine',
  'coral',
  'plum',
  'charcoal',
  'copper',
  'rose',
  'gold',
  'sky',
] as const
export type Manifest = import('../contracts/manifest').IntentManifest & {
  name: string
  description: string
  icon: (typeof icons)[number]
  tone: (typeof tones)[number]
  dataVersion: number
  checks: string[]
  interactions?: { click?: string; fill?: string; value?: string; expect: string }[]
}
export type Source = { manifest: Manifest; tsx: string; css: string; native?: Record<string, string> }
export type JobPlan = {
  name: string
  trigger: 'interval' | 'resume' | 'unlock' | 'startup'
  minutes?: number
  server: string
  tool: string
  args: Record<string, unknown>
  key: string
}
export type Target = 'preview' | 'installed' | 'check' | 'background'
export type Bundle = {
  hash: string
  source: Source
  js: string
  validation?: { warnings: string[]; uses: string[] }
}
export const starter: Source = {
  manifest: {
    name: 'New app',
    sdkVersion: 2,
    capabilities: { required: [], optional: [] },
    description: 'Ready for your first request',
    icon: 'layers',
    tone: 'cobalt',
    dataVersion: 1,
    checks: [],
  },
  tsx: 'function App(){return <LabPage title="New app" subtitle="Your first build will appear here."/>}',
  css: '',
}
export const designHelp = `React 19 · Write app.tsx without imports, exports, modules or mounting. Define function App() returning JSX. React, useState, useEffect, useRef, useMemo, useCallback, useId, useReducer, Fragment and lab are globals. Use className. In the UI, no external dependencies, direct network requests, Node, package managers, shell or eval. Put approved native work exclusively in PC Access operations. No file input or forms that navigate. Keep state in React, persist via lab.data, never localStorage. Handle missing data, cancellation and permission errors gracefully. Avoid writing until a user's action. A smoke check mounts App with isolated empty storage, so render some UI immediately and don't trigger native actions, agent calls, jobs or permission prompts on load.
Design system: optional <LabPage title="..." subtitle="..." actions={...}>...</LabPage> with .panel, .grid, .stack, .row, .muted, .primary, .quiet, .metric, .split (list/detail), .compact (compact utility) and .editor, shared button/input/textarea/table styling. CSS variables --bg, --ink, --panel, --accent, --muted, --line, --tint. Use a distinct, polished visual identity and responsive sizes incl. 360px. Support dark mode via [data-theme="dark"]. CSS goes in styles.css. The Windows title bar follows the top surface automatically. Set --lab-titlebar on the app root to a six-digit hex color for a precise match. No external fonts/images, use CSS and inline SVG. No emoji for icons. Keyboard accessible. Manifest checks are CSS selectors that must exist on first render, e.g. ["h1"].`
