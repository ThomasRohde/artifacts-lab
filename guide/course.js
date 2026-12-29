export const course = [
  {
    title: 'Check your allowance',
    short: 'Explore Quota',
    tag: 'Explorer',
    desc: 'Try an example, then read a limit from your account.',
    steps: [
      [
        'Find the capability',
        'Open Explorer. Search for “allowance” and choose Read current allowance. Notice its source input, permission and result.',
      ],
      [
        'Try it without signing in',
        'Use Run example with the sample source. Session and weekly windows are examples. Try a failure scenario and read the recovery advice.',
      ],
      [
        'Get a real reading',
        'Install Quota from a trusted v2 package. In its own window, pick a usage source and select Connect. Confirm the account and approve just the reading you need.',
      ],
      [
        'Check what was measured',
        'An allowance may have a single reset window. History is independent. Local counts cover requests Lab recorded and can overlap provider totals. They are never a bill.',
      ],
    ],
    q: 'Explorer shows 38% used for a sample session. How much of your own allowance is left?',
    answers: [
      ['62% left', 'That result describes the example account.'],
      [
        'I need a live reading',
        'Right. Choose the account in the installed app and check its reset window.',
      ],
      ['Nothing left', 'No current reading is available yet.'],
    ],
    correct: 1,
    trial: [
      [
        'You want your limit without a usage log. Choose a reading.',
        'Quota · Example account',
        'Read current allowance',
        'Read usage activity',
        'Activity can include history. Start with the limit.',
      ],
      [
        'The weekly gauge says 62% used. How much is left?',
        'Weekly · Resets on Monday',
        '38% left',
        '62% left',
        'Subtract the used portion from 100.',
      ],
    ],
    success: ['You read the weekly limit.', '38% left · No history requested'],
  },
  {
    title: 'Plan your morning',
    short: 'Morning Brief',
    tag: 'Automations',
    desc: 'Build a daily briefing and check the first delivery.',
    steps: [
      [
        'Choose one source',
        'Under Connections, add a supported calendar or import a calendar snapshot in Personal. In Morning Brief open Sources. A snapshot stays fixed until replaced.',
      ],
      [
        'Check one edition',
        'Choose your calendar and select Read my day. Approve access and compare the first title and time with the original. Leave AI and publication off for this exercise.',
      ],
      [
        'Set a time',
        'Choose Schedule. Pick a local delivery time. Review the steps, including notification and publication options. Schedule delivery saves a routine. Sensitive background actions have separate approvals.',
      ],
      [
        'Test delivery',
        'Open Automations. Run now executes the steps, including real actions. Check history for a pause or failure. Keep the profile running in the tray for scheduled delivery.',
      ],
    ],
    q: 'Your briefing can read the calendar on screen. What else does a scheduled edition need?',
    answers: [
      ['Nothing else', 'A foreground approval applies to that foreground action.'],
      ['An open calendar window', 'The host can run the approved steps with the app closed.'],
      [
        'Background access for each sensitive step',
        'Right. Lab checks the routine and its steps independently.',
      ],
    ],
    correct: 2,
    trial: [
      [
        'Prepare a private edition on weekday mornings.',
        'Morning Brief · Calendar only',
        '07:30 weekdays',
        'Every 30 minutes',
        'Choose a single delivery before the workday starts.',
      ],
      [
        'Run now paused at the calendar step. What should you review?',
        '07:30 weekdays · No external delivery',
        'Calendar background access',
        'Publish this edition',
        'Sharing would give other apps a view of the agenda.',
      ],
    ],
    success: ['Your test edition is ready.', '07:30 weekdays · Calendar only · Private'],
  },
  {
    title: 'Check the source',
    short: 'Find an invoice',
    tag: 'Documents',
    desc: 'Use local search and compare two versions of a bill.',
    steps: [
      [
        'Bring in a file',
        'In Document Intelligence choose Import file and use a test invoice with selectable text. Review access. A scanned image may have no text layer.',
      ],
      [
        'Index on this PC',
        'Check that Local only is shown. Under Processing keep external options off and use the offline English model. Choose Index for meaning on the invoice.',
      ],
      [
        'Ask a precise question',
        'Change Keywords to Meaning. Search for “How much do we owe?” and inspect the closest matching passages. A match can be wrong. Check the original before relying on it.',
      ],
      [
        'Verify the revision',
        'Open the match and check the source paragraph and currency. Import another version and select Compare to see which lines changed. Keep dates, totals and deposits distinct.',
      ],
    ],
    q: 'The invoice says “outstanding balance”. Which search can find it for “How much do we owe?”',
    answers: [
      [
        'Meaning, after indexing',
        'Yes. The local English model can find related text even with different words.',
      ],
      ['Search the file name', 'The question is about the contents.'],
      ['Search only for “owe”', 'That word might be missing from the invoice.'],
    ],
    correct: 0,
    trial: [
      [
        'Open the passage that answers “How much do we owe?”',
        'Press invoice.pdf · Two matches',
        '¶ 2 · Outstanding balance',
        '¶ 4 · Delivery address',
        'Which paragraph mentions the balance?',
      ],
      [
        'Verify the remaining amount.',
        '¶ 2 · Balance EUR 4,680 after a 20% deposit.',
        'EUR 4,680',
        'EUR 936',
        'The deposit has already been counted.',
      ],
    ],
    success: ['You checked the original paragraph.', 'Press invoice.pdf · ¶ 2 · EUR 4,680'],
  },
  {
    title: 'Share one view',
    short: 'Personal Dashboard',
    tag: 'Sharing',
    desc: 'See your agenda while keeping the inbox private.',
    steps: [
      [
        'Choose the boundary',
        'Make a calendar-only edition in Morning Brief. In this example the dashboard needs appointment titles and start times. Leave summaries and mail out.',
      ],
      [
        'Publish an edition',
        'Select Publish and check every field. This replaces the agenda and latest briefing. If an AI summary contains a private detail, make a local edition without it first.',
      ],
      [
        'Connect the reader',
        'In Personal Dashboard open Sources. Choose the agenda from Morning Brief, then Connect. Grant read access for this dashboard. Open another app to see how each reader needs permission.',
      ],
      [
        'Check and withdraw',
        'Close Morning Brief and refresh the dashboard. The latest published view still works. Use Connections → Sharing to withdraw it for everyone. Removing one widget or hiding it has a different effect.',
      ],
    ],
    q: 'Your dashboard needs meeting times. What should you connect?',
    answers: [
      ['Every mail folder', 'Mail contains more information than this view needs.'],
      ['The published agenda', 'That view includes titles and times. Check for task titles too.'],
      ['The entire private database', 'Lab only exposes the published views that you authorize.'],
    ],
    correct: 1,
    trial: [
      [
        'Connect only the agenda.',
        'Personal Dashboard · Sources',
        'Agenda · Morning Brief',
        'Document search',
        'Document search grants access to a different publication.',
      ],
      [
        'Stop all readers from getting the next edition.',
        'Connections · Sharing · Agenda',
        'Withdraw',
        'Hide widget',
        'A hidden widget can still have access.',
      ],
    ],
    success: ['The agenda is private again.', 'Future reads blocked · Original edition retained'],
  },
  {
    title: 'Who pays for AI?',
    short: 'Runtime AI',
    tag: 'Billing',
    desc: 'Check the route and decide what can leave this PC.',
    steps: [
      [
        'Start inside the installed app',
        'Open Lab → Settings and look for Runtime AI. A profile default may apply. This setting controls the route used for model requests in this app.',
      ],
      [
        'Separate building from running',
        'Studio’s agent edits source. An app that asks for an answer can use a separate runtime account. Check Connections for its authorization, model and usage.',
      ],
      [
        'Read the billing label',
        'A subscription can have limits. A separately metered key uses its own bill. A missing cost estimate means the final price is unknown. A local search may be sufficient.',
      ],
      [
        'Review the data',
        'In Document Intelligence compare local search with an optional external answer. Check which passages will leave your computer. Deny an unexpected request. If a quota runs out, review your choices before changing anything.',
      ],
    ],
    q: 'You built this app with a subscription. It asks for a separately metered API call. Who pays?',
    answers: [
      ['The authoring subscription', 'The agent that edited the source does not determine this charge.'],
      ['Nobody if the estimate is missing', 'Unknown does not mean free.'],
      [
        'The account behind the selected key',
        'Yes. Check the billing source and decide whether to proceed.',
      ],
    ],
    correct: 2,
    trial: [
      [
        'The document must stay on this PC. Choose the processing mode.',
        'Press invoice.pdf · Private',
        'Local only',
        'Enable external models',
        'External models require sharing some content.',
      ],
      [
        'A different app requests a paid summary. Stop the request.',
        'Separate API billing · Price unknown',
        'Deny',
        'Always allow',
        'Remembering the action could authorize future charges.',
      ],
    ],
    success: ['You kept the document local.', 'No upload · No paid request'],
  },
  {
    title: 'Upgrade an older app',
    short: 'Move to SDK v2',
    tag: 'Studio',
    desc: 'Check the backup and test a converted reading journal.',
    steps: [
      [
        'Open the report',
        'Choose the older journal in your library. Lab pauses the incompatible version and opens the upgrade report in Studio. Keep the whole profile backup private.',
      ],
      [
        'Check the conversion',
        'Confirm Original backed up. For a saved page, the old storage lookup becomes lab.data.get with the same key. If you see Needs your review, edit the conversion or prepare a prompt. Nothing is sent until you choose to send.',
      ],
      [
        'Test a separate preview',
        'Choose Create 2.0 preview when available. Use a test book and reopen it at page 42. A blank preview is expected. Review declarations, diagnostics and data compatibility before installation.',
      ],
      [
        'Keep a way back',
        'Review the new permissions and schedules. Original and recovery lets you inspect or export the previous source and restore the old values. Restoring returns the app to review. It cannot run v1 code in Lab 2.0.',
      ],
    ],
    q: 'The new preview is empty. What should you do before replacing the old app?',
    answers: [
      ['Check the backup and test a new entry', 'Yes. The isolated preview starts with its own data.'],
      ['Delete the original project', 'That risks destroying your recovery point.'],
      [
        'Give every permission again',
        'A conversion needs its own review. Start with the narrowest access.',
      ],
    ],
    correct: 0,
    trial: [
      [
        'Keep the reading position stored at “page”.',
        'Original · lab.storage.get("page")',
        'lab.data.get("page")',
        'lab.data.get("newPage")',
        'Changing the key would leave old entries behind.',
      ],
      [
        'Verify the change before installation.',
        'Original backed up · Separate preview',
        'Reopen the test book',
        'Delete the backup',
        'Your backup is the path to the old source and values.',
      ],
    ],
    success: ['The journal found the same page.', 'Page 42 · Original retained · Permissions reset'],
  },
  {
    title: 'Follow a test in Developer Pulse',
    short: 'Developer Pulse',
    tag: 'Gateway',
    desc: 'Connect one checkout and see a real test result as it arrives.',
    steps: [
      ['Open Pulse', 'In Library, open Examples and install Developer Pulse. Open it and choose Connect repository. You can also explore practice data without connecting anything.'],
      ['Review the scope', 'Keep file names off. Choose one Git checkout you trust. Check the profile, folder and event list. The local helper sends tool names, time and outcomes when available. It leaves prompts, source and raw output behind.'],
      ['Review the hooks', 'In that checkout, open /hooks in Codex. Check the Lab helper and approve only the entries you recognize. Start a new session. Test in Pulse checks the connection without making up activity.'],
      ['Verify a real event', 'Ask Codex to run a test. In Live activity, select its session and inspect the operation. Unknown means the hook gave no conclusive result. Close Pulse and leave Lab running to collect in the background.'],
    ],
    q: 'The connection test passed. What confirms that Codex is sending events?',
    answers: [
      ['The helper is installed', 'That checks the route. Codex may still need you to review the hooks.'],
      ['A new test appears in Live activity', 'Yes. Check the repository and session to confirm the source.'],
      ['The practice chart has a new bar', 'Practice stays separate from your observations.'],
    ],
    correct: 1,
    trial: [
      ['Let an assistant read just a test summary.', 'Developer Pulse · Requested access', 'Allow the summary query', 'Allow every action', 'Only the summary query is needed.'],
      ['Stop collection and keep the timeline.', 'Integrations · Example checkout', 'Remove and keep history', 'Delete the history', 'Deleting activity would remove the record you want to keep.'],
    ],
    success: ['The integration is disconnected.', 'One checkout · History retained · Practice only'],
  },
]
export const handbook = [
  [
    'Using apps',
    'Can I see what will work before building an app?',
    'Open Explorer and search by job, such as allowance, calendar or file. Choose an operation, inspect the required input, then Simulate → Run example. Try a failure and read the recovery guidance.',
    'Where available, Review live read uses the selected account for a single real request. It cannot change account data. Check what will be read and where the result will appear.',
    'capability explorer discover run example trial simulation quota allowance',
    3,
  ],
  [
    'Using apps',
    'Why does Quota show a single reset?',
    'Providers decide which windows they report. The session, weekly limit, history and remaining credits are independent. Watch the source, last read and reset time. Missing values are unknown.',
    'Quota can also show Lab activity. Its count covers successful requests observed here. Connect approves the selected reading. Review separate prompts for activity and any scheduled refresh.',
    'codex copilot claude antigravity quota spending limit usage tokens history',
    3,
  ],
  [
    'Using apps',
    'How do I schedule a Morning Brief?',
    'Choose a calendar in Sources. Read one edition, check the times and choose Schedule. Try a weekday run with just the calendar. Leave AI and publication off for the first test.',
    'Open Automations to review the run. Approve only the required steps. The app can close while the profile runs in the tray. Check the first result before adding more services.',
    'automation workflow run delivery task education',
    4,
  ],
  [
    'Using apps',
    'How can I search a document privately?',
    'Import a file into Document Intelligence. With Local only and the offline English model selected, choose Index for meaning. Then use Meaning to look for related passages or Keywords for exact words.',
    'Open a match to check the source. Extraction can miss tables, images or handwritten content. Compare is useful for checking two versions side by side. External answers send selected text after review.',
    'document intelligence pdf word excel csv invoice local embeddings citation semantic search compare',
    5,
  ],
  [
    'Using apps',
    'How can one app read part of another?',
    'In Morning Brief choose Publish. Review every field in both views, including any summary. In Personal Dashboard open Sources, choose the agenda and approve the read. The dashboard can read that publication with Morning Brief closed.',
    'To stop a single reader, revoke access. To stop sharing the view entirely, withdraw it in Connections → Sharing. Previous readers may already have copied values they received.',
    'composition shared data publish dataset action authorization dashboard consumer',
    6,
  ],
  [
    'Using apps',
    'Can I search shared documents with the source app closed?',
    'Open Publish in Document Intelligence and check the files carefully. Sharing the list exposes metadata. Sharing search results also exposes matching text and source references.',
    'Use Sources in the dashboard and choose Add query. A published action can run a limited query against the saved rows without opening the provider or borrowing its other permissions.',
    'composition actions query publication provider closed app',
    6,
  ],
  [
    'Connections',
    'When does an AI request leave my computer?',
    'Search with the offline model and Windows speech synthesis can stay on this PC. External text, vision, image, audio and embedding requests use their selected route. Check the account, model, input and payment before approving.',
    'Managed tasks have a limited number of steps. Review the selected sources, then check Activity. Cancelling stops further work where possible. Already sent text cannot be recalled and completed work can still count.',
    'runtime AI pricing external API key subscription task embeddings model cost privacy',
    7,
  ],
  [
    'Studio',
    'What should I do with an app built for SDK v1?',
    'Open the upgrade report and check the protected original. Simple lookups can become lab.data.get. Calls that depended on an old connection, job or shared value need review. Work in a preview before installing.',
    'Original and recovery can restore the old source and values. The previous app remains paused in 2.0. Rebuild grants and schedules deliberately. Never open an upgraded profile with an older Lab.',
    'SDK v2 migration convert recovery restore backup 1.x legacy',
    8,
  ],
  [
    'Studio',
    'Where are the SDK examples and interface controls?',
    'In Explorer open a capability to see its signature, example, request and result. Choose the components view to try controls with sample content. Ask Studio to reuse those controls in your project.',
    'Describe how the app should behave when access is denied or a service is unavailable. Try more than the successful case. Review build diagnostics before installation.',
    'developer reference component gallery schema code examples contract simulation lab UI SDK v2',
  ],
  [
    'Connections',
    'How do I connect a calendar without entering a key?',
    'Choose Connections → Services in Personal. Use an offered account you recognize. If you have an exported ICS calendar instead, choose Import file and check the resulting calendar in your app.',
    'A file is a snapshot. Later changes require another import. A connected account can still require consent for each app. If an account changes, verify the identity and reconnect. Work may restrict services.',
    'mail calendar ICS services contacts vcard file accounts',
  ],
  [
    'Access & data',
    'What happens if I miss a run?',
    'Review the trigger and missed-run choice in Automations. A paused or blocked step may need a fresh approval. Unlock or restart the correct profile, then check history before requesting another run.',
    'Run now can perform real actions. A past request may have reached a service even if Lab did not receive confirmation. Check the destination before deliberately trying again.',
    'automation event resume history workflow background schedule',
  ],
  [
    'Access & data',
    'What does the major upgrade backup cover?',
    'When Lab finds an older profile it offers to back up the local library. Save open work and quit older copies first. Choose Later if you need to keep using older applications on that profile.',
    'Keep a full copy of the closed profile as well. A database backup alone cannot replace every file or OS-protected credential. Never send anyone your backup to diagnose a problem.',
    'major upgrade 1.2.2 2.0 restore profile recovery',
  ],
  [
    'Gateway',
    'How do I connect a repository?',
    'Install Developer Pulse from Library examples. Choose Connect repository, review collection, then select a Git checkout. Review the local hooks in Codex with /hooks and start a fresh session. Ask Codex to run a test and check Live activity.',
    'Use Integrations to test, pause, repair or remove the connection. Removal stops future collection. Choose whether to keep the existing history. Data controls can delete selected activity or shorten retention. Work can limit these options.',
    'developer pulse hooks codex checkout tools events tests privacy',
  ],
  [
    'Gateway',
    'How can another app read a summary?',
    'In Connections, open Gateway and review the app, client, repository and requested operations. Choose just the summary. Ask allows a single decision on each call. You can also remember that action. Subscriptions need standing access.',
    'Build Journal can request the summary and follow tool completions. You approve each operation independently. Review permissions or revoke the client when finished. External clients have their own setup in Connections.',
    'sharing client mcp cli powershell subscribe access authorization',
  ],
  [
    'Gateway',
    'Can I make an app programmable?',
    'Try this Studio prompt. “Make a dashboard that receives build events, saves notes and offers a read-only summary to scripts.” In Test Gateway, try sending a sample failure. Run the query, try a denied call and inspect the schema.',
    'Preview data stays separate. Install the app and enable only the access you need. Background availability requires a running Lab profile, an app that supports it and policy permission. HTTP starts off.',
    'query action incoming event publish topic resource automation preview api manifest',
  ],
]
