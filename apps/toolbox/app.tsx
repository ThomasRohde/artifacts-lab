const tools = [
  ['node', 'JS', 'Node.js', 'node.exe --version'],
  ['git', '±', 'Git', 'git.exe --version'],
  ['python', 'Py', 'Python', 'python.exe --version'],
  ['pwsh', '>_', 'PowerShell 7', 'pwsh.exe --version'],
  ['dotnet', 'C#', '.NET', 'dotnet.exe --list-runtimes'],
]
function App() {
  const [results, update] = useState<Record<string, string>>({})
  const [claimed, busy] = useState('')
  async function check(id: string) {
    busy(id)
    let value = ''
    try {
      const r = await lab.pc.execute(id, {})
      value = r.simulated
        ? 'Enable real PC tests to read a version.'
        : r.exitCode
          ? 'Tool returned ' + r.exitCode
          : r.stdout
              .trim()
              .split('\n')
              .map((l) => l.split(' [')[0])
              .join('\n') || 'No version reported'
    } catch (e) {
      const error = e as LabError
      value =
        error.code === 'UNAVAILABLE'
          ? 'Not found in available Windows program locations.'
          : error.message
    }
    update((prev) => ({ ...prev, [id]: value }))
    busy('')
  }
  return (
    <main className="meter">
      <header>
        <div>
          <span className="eyebrow">Developer environment</span>
          <h1>Toolbox</h1>
          <p>Check local runtimes one tool at a time.</p>
        </div>
      </header>
      <section className="list">
        {tools.map(([id, icon, label, command]) => (
          <div key={id} className="row">
            <i>{icon}</i>
            <div>
              <strong>{label}</strong>
              <small>{command}</small>
              {results[id] && <p role="status">{results[id]}</p>}
            </div>
            <button aria-label={'Check ' + label} disabled={!!claimed} onClick={() => check(id)}>
              {claimed === id ? 'Checking…' : results[id] ? 'Recheck' : 'Check'}
            </button>
          </div>
        ))}
      </section>
      <footer>Uses the listed switches. No installers, package downloads or background tasks.</footer>
    </main>
  )
}
