import { I } from './art'
// Each beat uses the position of the local audio element, including after a seek or a speed change.
const beats = [
  [
    [
      0,
      'Quota',
      'Example account',
      'How much is left?',
      'Weekly allowance',
      'Check usage',
      'title',
      'meter',
    ],
    [
      4.85,
      'Capability Explorer',
      'Simulate',
      'Find a capability',
      'Search capabilities',
      'Run example',
      'title',
      'search',
    ],
    [
      6.36,
      'Capability Explorer',
      'Simulate',
      'Read current allowance',
      'allowance',
      'Run example',
      'line',
      'search',
    ],
    [
      8.78,
      'Capability Explorer',
      'Simulate',
      'Read current allowance',
      'Source · Example account',
      'Run example',
      'action',
      'search',
    ],
    [
      10.26,
      'Capability Explorer',
      'Simulation',
      '38% used',
      'Session · 62% weekly usage',
      'Simulated result',
      'action',
      'meter',
    ],
    [13.65, 'Quota', 'Example account', 'Usage source', 'Codex   ⌄', 'Connect', 'line', 'meter'],
    [16.95, 'Quota', 'Example account', 'Usage source', 'Codex   ⌄', 'Connect', 'action', 'meter'],
    [
      18.42,
      'Lab · Quota',
      'Personal',
      'Read current allowance',
      'Codex · Example account',
      'Allow once',
      'action',
      'meter',
    ],
    [
      20.58,
      'Quota',
      'Example account',
      '38% left',
      'Weekly · Resets Monday',
      'History off',
      'title',
      'meter',
    ],
    [
      22.05,
      'Quota',
      'Example account',
      '38% left',
      'Weekly · Resets Monday',
      'History off',
      'action',
      'meter',
    ],
  ],
  [
    [
      0,
      'Morning Brief',
      'Today',
      'Your day at a glance',
      'No sources yet',
      'Choose sources',
      'title',
      'brief',
    ],
    [
      3.88,
      'Morning Brief',
      'Today',
      'Your day at a glance',
      'No sources yet',
      'Choose sources',
      'action',
      'brief',
    ],
    [5.45, 'Morning Brief', 'Sources', 'Calendar', '✓  Studio calendar', 'Read my day', 'line', 'brief'],
    [
      6.96,
      'Morning Brief',
      'Today',
      'Calendar only',
      'Studio calendar',
      'Read my day',
      'action',
      'brief',
    ],
    [
      9.07,
      'Morning Brief',
      'Today',
      '09:00   Cover review',
      'With the design team',
      'Schedule',
      'title',
      'brief',
    ],
    [
      12.93,
      'Morning Brief',
      'Today',
      '09:00   Cover review',
      'With the design team',
      'Schedule',
      'action',
      'brief',
    ],
    [
      14.25,
      'Morning Brief',
      'Delivery',
      'Weekdays',
      '07:30   ·   Local time',
      'Schedule delivery',
      'line',
      'brief',
    ],
    [
      15.55,
      'Lab · Morning Brief',
      'Background',
      'Read calendar events',
      'Studio calendar · 07:30',
      'Allow once',
      'tab',
      'approval',
    ],
    [
      17.67,
      'Automations',
      'Morning Brief',
      'Weekday briefing',
      '07:30   ·   Enabled',
      'Run now',
      'title',
      'brief',
    ],
    [
      19.08,
      'Automations',
      'Morning Brief',
      'Weekday briefing',
      '07:30   ·   Enabled',
      'Run now',
      'action',
      'brief',
    ],
    [
      21.37,
      'Automations',
      'History',
      'Delivery complete',
      'Calendar read   ✓',
      'Open edition',
      'tab',
      'brief',
    ],
  ],
  [
    [
      0,
      'Document Intelligence',
      'Library',
      'Press invoice.pdf',
      'Invoice PH-2407',
      'Import file',
      'action',
      'pdf',
    ],
    [
      3.36,
      'Document Intelligence',
      'Overview',
      'Press invoice.pdf',
      '1 page · 3 passages',
      'Index for meaning',
      'title',
      'pdf',
    ],
    [
      5.67,
      'Document Intelligence',
      'Local only',
      'Offline English model',
      'No external models',
      'Index for meaning',
      'tab',
      'pdf',
    ],
    [
      9.38,
      'Document Intelligence',
      'Local only',
      'Offline English model',
      'No external models',
      'Index for meaning',
      'action',
      'pdf',
    ],
    [
      11.53,
      'Document Intelligence',
      'Meaning',
      'Search library',
      'Keywords   →   Meaning',
      'Search',
      'tab',
      'search',
    ],
    [
      13.71,
      'Document Intelligence',
      'Meaning',
      'Search library',
      'How much do we owe?',
      'Search',
      'line',
      'search',
    ],
    [
      16.4,
      'Document Intelligence',
      'Meaning',
      'Search library',
      'How much do we owe?',
      'Search',
      'action',
      'search',
    ],
    [
      17.24,
      'Document Intelligence',
      'Matches',
      'Press invoice.pdf',
      '¶ 2   ·   Balance EUR 4,680',
      'Source',
      'action',
      'pdf',
    ],
    [
      19.63,
      'Document Intelligence',
      'Source',
      'Balance EUR 4,680',
      '¶ 2   ·   Due 21 January',
      'Compare',
      'title',
      'pdf',
    ],
    [
      21.1,
      'Document Intelligence',
      'Source',
      'Balance EUR 4,680',
      '¶ 2   ·   Due 21 January',
      'Compare',
      'action',
      'pdf',
    ],
    [
      22.6,
      'Document Intelligence',
      'Compare',
      'Revised invoice.docx',
      'Due 21 Jan   →   Due 31 Jan',
      'Source',
      'line',
      'pdf',
    ],
  ],
  [
    [
      0,
      'Personal Dashboard',
      'Sources',
      'Meeting schedule',
      'Start with a published view',
      'Sources',
      'title',
      'board',
    ],
    [3.15, 'Morning Brief', 'Sources', '✓   Calendar', 'Mail   ·   Off', 'Read my day', 'line', 'brief'],
    [
      5.49,
      'Morning Brief',
      'Today',
      '09:00   Cover review',
      '1 event    ·    No mail',
      'Publish',
      'action',
      'brief',
    ],
    [
      8.12,
      'Morning Brief',
      'Publish',
      '09:00   Cover review',
      '1 title and time · No summary',
      'Publish this edition',
      'line',
      'brief',
    ],
    [
      10.52,
      'Morning Brief',
      'Publish',
      '09:00   Cover review',
      '1 title and time · No summary',
      'Publish this edition',
      'action',
      'brief',
    ],
    [
      11.59,
      'Personal Dashboard',
      'Today',
      'Choose a shared view',
      '1 new publication',
      'Sources',
      'action',
      'board',
    ],
    [
      14.42,
      'Personal Dashboard',
      'Sources',
      'Agenda',
      'Morning Brief   ·   Dataset',
      'Connect',
      'action',
      'board',
    ],
    [
      15.88,
      'Lab · Personal Dashboard',
      'Personal',
      'Read agenda',
      'Morning Brief · Read only',
      'Allow once',
      'action',
      'approval',
    ],
    [
      17.77,
      'Personal Dashboard',
      'Today',
      '09:00   Cover review',
      'Morning Brief · Window closed',
      'Refresh',
      'title',
      'board',
    ],
    [
      21.45,
      'Connections',
      'Sharing',
      'Agenda',
      'Published by Morning Brief',
      'Withdraw',
      'action',
      'board',
    ],
  ],
  [
    [
      0,
      'Lab · Settings',
      'Personal',
      'Who pays for an answer?',
      'App settings',
      'Runtime AI',
      'title',
      'approval',
    ],
    [3.65, 'Lab · Settings', 'Personal', 'App settings', 'Runtime AI', 'Review', 'line', 'approval'],
    [
      5.35,
      'Lab · Settings',
      'Personal',
      'Runtime AI',
      'Codex   ·   Subscription',
      'Review',
      'title',
      'approval',
    ],
    [
      8.66,
      'Studio',
      'Agent',
      'Claude Code',
      'Development   ·   Subscription',
      'Review',
      'title',
      'approval',
    ],
    [
      11.62,
      'Lab · Runtime AI',
      'Example account',
      'Copilot with OpenAI',
      'OpenAI   ·   Example model',
      'Review',
      'tab',
      'approval',
    ],
    [
      13.08,
      'Lab · Runtime AI',
      'Example account',
      'Copilot with OpenAI',
      'OpenAI   ·   Example model',
      'Review',
      'line',
      'approval',
    ],
    [
      14.26,
      'Lab · Runtime AI',
      'Example account',
      'OpenAI API key',
      'Separately metered',
      'Review',
      'line',
      'approval',
    ],
    [
      17.44,
      'Lab · Review request',
      'Metered',
      'Summarize document',
      'Input   ·   Full invoice text',
      'Deny',
      'line',
      'approval',
    ],
    [
      20.87,
      'Lab · Review request',
      'Metered',
      'Summarize document',
      'Input   ·   Full invoice text',
      'Deny',
      'action',
      'approval',
    ],
    [
      22.4,
      'Document Intelligence',
      'Local only',
      'Press invoice.pdf',
      'No external request sent',
      'Search',
      'tab',
      'pdf',
    ],
  ],
  [
    [
      0,
      'Reading journal',
      'SDK v1',
      'Far Shore   ·   Page 42',
      'Upgrade required',
      'Studio',
      'title',
      'book',
    ],
    [
      3.28,
      'Reading journal',
      'SDK v1',
      'Far Shore   ·   Page 42',
      'Upgrade required',
      'Studio',
      'action',
      'book',
    ],
    [
      5.2,
      'Studio',
      'Upgrade report',
      'Original backed up',
      'Source   ·   1 saved value',
      'Original source',
      'title',
      'book',
    ],
    [
      7.71,
      'Studio',
      'SDK v1 → SDK v2',
      'lab.storage.get("page")',
      'lab.data.get("page")',
      'Create 2.0 preview',
      'line',
      'code',
    ],
    [
      11.07,
      'Studio',
      'SDK v1 → SDK v2',
      'lab.storage.get("page")',
      'lab.data.get("page")',
      'Create 2.0 preview',
      'action',
      'code',
    ],
    [12.92, 'Studio', 'Preview', 'Far Shore', 'Page 42', 'Save', 'action', 'book'],
    [14.73, 'Studio', 'Preview', 'Saved books', 'Far Shore   ·   Page 42', 'Open', 'action', 'book'],
    [
      16.17,
      'Studio',
      'Preview',
      'Far Shore   ·   Page 42',
      'Reading journal',
      'Review & install',
      'title',
      'book',
    ],
    [
      17.57,
      'Original and recovery',
      'SDK v1',
      'Original backed up',
      'Previous source and data',
      'Original source',
      'title',
      'book',
    ],
    [
      20.69,
      'Lab · Reading journal',
      'Personal',
      'Permissions',
      'Copy text   ·   Ask first',
      'Review',
      'line',
      'approval',
    ],
  ],
  [
    [0, 'Library', 'Examples', 'Developer Pulse', location.pathname === '/guide' ? 'Installed · Work' : 'Installed · Personal', 'Open', 'title', 'pulse'],
    [2.4, 'Developer Pulse', 'Integrations', 'Watch a checkout', 'Codex · Local only', 'Connect repository', 'action', 'pulse'],
    [5.4, 'Developer Pulse', 'Codex', 'Collection', 'File names · Off', 'Choose repository', 'line', 'approval'],
    [7.6, 'Artifacts Lab', location.pathname === '/guide' ? 'Work' : 'Personal', 'Example checkout', 'Local hooks · Review', 'Connect repository', 'action', 'approval'],
    [11.4, 'Codex', 'Project', 'Review the hooks', '/hooks', 'Review', 'line', 'code'],
    [13.95, 'Codex', 'Project', location.pathname === '/guide' ? 'Node observer' : 'Lab helper', 'Example checkout', 'Approve', 'action', 'approval'],
    [16, 'Codex', 'New session', 'Run the tests', 'Example checkout', 'Send', 'title', 'code'],
    [19.25, 'Developer Pulse', 'Live activity', 'Tests · Success', '3 passed · 680 ms', 'Open session', 'tab', 'pulse'],
    [21.5, 'Developer Pulse', 'Session', 'Test summary', '3 passed · 680 ms', 'View details', 'line', 'pulse'],
  ],
  [
    [0,"Library","Examples","Tune my PC","Practice folder","Open","title","disk"],
    [2.05,"Tune my PC","Storage","What to scan","Practice folder","Choose folder","action","disk"],
    [3.9,"Tune my PC","Storage","Practice folder","One location","Start scan","action","disk"],
    [5.55,"Artifacts Lab","PC Access","Tune my PC","PowerShell · Scan","Review","title","approval"],
    [8.1,"Artifacts Lab","PC Access","Windows account","Can change files","Review","line","approval"],
    [11.75,"Artifacts Lab","PC Access","Practice folder","Review command and source","View script","line","code"],
    [14.45,"Artifacts Lab","PC Access","Trusted script","One scan","Allow once","action","approval"],
    [17.45,"Tune my PC","Clean up","Build output","Practice folder","Verify selection","line","disk"],
    [19.8,"Tune my PC","Review","1 selected","Review every path","Move to Recycle Bin","title","disk"],
    [22,"Tune my PC","History","File recycled","Free space unchanged","Restore","line","disk"],
  ],
]
export const tourTimings = beats.map((frames) => frames.map(([start], index) => [start, String(index)]))
function Figure({ kind, t }) {
  if (kind === 'disk') return (
    <svg aria-hidden="true" width="72" height="72" viewBox="0 0 64 64">
      <rect x="0" y="0" width="64" height="64" fill="#ffffff" rx="12"/>
      <rect x="6" y="7" width="27" height="50" fill="#3657e8" rx="5"/>
      <rect x="36" y="7" width="22" height="26" fill="#108675" rx="5"/>
      <rect x="36" y="36" width="22" height="21" fill="#ffae6a" rx="5"/>
    </svg>
  )
  if (kind === 'pulse') return (
    <svg aria-hidden="true" width="72" height="72" viewBox="0 0 64 64">
      <rect x="1" y="1" width="62" height="62" fill="#10262b" rx="15"/>
      <path d="M8 33h11l7-21 11 40 7-24 4 5h8" fill="none" stroke="#61ebbe" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
  if (kind === 'meter')
    return (
      <div className="teach-meter" style={{ '--value': t > 18 ? '62%' : '38%' }}>
        <span>
          {t > 18 ? 62 : 38}%<small>used</small>
        </span>
      </div>
    )
  if (kind === 'board')
    return (
      <div className="teach-board">
        <span />
        <span />
        <span />
      </div>
    )
  if (kind === 'pdf')
    return (
      <div className="teach-file">
        <b>PDF</b>
        <i />
        <i />
        <i />
      </div>
    )
  if (kind === 'brief')
    return (
      <div className="teach-day">
        <span>MON</span>
        <strong>12</strong>
      </div>
    )
  if (kind === 'code') return <div className="teach-code">{'</>'}</div>
  return (
    <div className={'teach-symbol ' + kind}>
      <I n={kind === 'approval' ? 'tick' : kind} s={52} />
    </div>
  )
}
export function Illustration({ i, mark, at, t }) {
  const [start, app, tab, title, line, action, kind, visual] = beats[i - 3][Number(mark)]
  const toward = (key) => ({ ...at(String(key === kind ? mark : '-1')) })
  return (
    <div className={'replica lessonFrame l-' + visual}>
      <div className="wtop">
        <I n="layers" />
        <b>{app}</b>
        <small {...toward('tab')}>{tab}</small>
      </div>
      <div className="teach-content">
        <Figure kind={visual} t={t} />
        <div className="teach-lines">
          <strong {...toward('title')}>{title}</strong>
          <span {...toward('line')}>
            {visual === 'search' && kind === 'line'
              ? line.slice(0, Math.ceil(line.length * Math.max(0.04, Math.min(1, (t - start) * 1.2))))
              : line}
          </span>
          <b {...toward('action')} className="bluebtn">
            {action}
          </b>
        </div>
      </div>
    </div>
  )
}
