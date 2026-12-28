import { useState } from 'react'
import { Copy, RotateCw, Search } from 'lucide-react'
import { components } from '../contracts/components'
import { kit } from '../sdk/kit'
import { LabPage } from '../sdk/page'
import { examples, snippets } from '../../dist/lab.samples.jsx'
import { useLab, call, Glyph } from './common'
import '../sdk/toolkit.css'
// Only literals from the reviewed catalogue are compiled by scripts/reference at build time.
// This is never an evaluator for an app, a document, or text supplied in a playground.
function DemoConnect({ label }: { label?: string }) {
  const [active, toggle] = useState(false)
  return <kit.ConnectButton label={active ? 'Example selected' : label} onConnect={() => toggle(true)} />
}
const previews = examples({ ...kit, ConnectButton: DemoConnect }, LabPage)
export function Gallery() {
  const { s, toast } = useLab(),
    [query, filter] = useState(''),
    [name, select] = useState('DataGrid'),
    [revision, reset] = useState(0)
  const filtered = components.filter((c) =>
    (c.name + ' ' + c.topics + ' ' + c.purpose).toLowerCase().includes(query.toLowerCase()),
  )
  const active = filtered.find((c) => c.name === name) || filtered[0]
  const Demo = active ? previews[active.name] : undefined
  const snippet = active && snippets[active.name]
  return (
    <div className="lab-gallery">
      <div className="gallery-index">
        <label className="ex-search">
          <Search size={16} />
          <input
            aria-label="Find a component"
            value={query}
            type="search"
            placeholder="Find a control…"
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        <div>
          {Array.from(new Set(filtered.map((v) => v.group))).map((g) => (
            <section key={g}>
              <h3>{g}</h3>
              {filtered
                .filter((v) => v.group === g)
                .map((c) => (
                  <button
                    type="button"
                    aria-pressed={active === c}
                    key={c.name}
                    onClick={() => select(c.name)}
                  >
                    {c.name}
                  </button>
                ))}
            </section>
          ))}
        </div>
      </div>
      {active && Demo ? (
        <section className="gallery-content" key={active.name}>
          <div className="ex-head">
            <div>
              <h2>{active.name}</h2>
              <p>{active.purpose}</p>
            </div>
            <Glyph label="Reset example" icon={RotateCw} onClick={() => reset((n) => n + 1)} />
          </div>
          <div className="gallery-live" key={revision}>
            <Demo />
          </div>
          <div className="ex-head">
            <h3>App example</h3>
            <button
              className="secondary"
              disabled={!s.policy.clipboard}
              onClick={async () => {
                await call('copy', snippet)
                toast('Copied app.tsx')
              }}
            >
              <Copy />
              Copy example
            </button>
          </div>
          <kit.Code value={snippet} language="tsx" />
          <p>
            {active.name === 'ConnectButton'
              ? 'Declare calendar.events.read and connections.connect. This example uses a simulated account.'
              : 'The live example uses local sample data. Paste the code into app.tsx to try it in Studio.'}
          </p>
        </section>
      ) : (
        <kit.Empty
          title="No matching controls"
          action={<button onClick={() => filter('')}>Clear search</button>}
        />
      )}
    </div>
  )
}
