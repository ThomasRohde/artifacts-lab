import { dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { processDocument } from './reader'
import { stop } from '../contracts/errors'
import type { ServiceChange } from '../shared/services'
import type { Broker } from '../core/broker'
export async function changeService(broker: Broker, command: ServiceChange) {
  const { services, db, files } = broker
  if (db.policy.profile !== 'Personal') stop('POLICY')
  switch (command.type) {
    case 'import': {
      if (!db.policy.serviceAccess || !db.policy.nativeFiles) stop('POLICY')
      const { canceled, filePaths } = await dialog.showOpenDialog({
        title: 'Add a private snapshot',
        buttonLabel: 'Import',
        properties: ['openFile', 'dontAddToRecent'],
        filters: [{ name: 'Calendar, contacts or organizer', extensions: ['ics', 'vcf', 'json'] }],
      })
      if (canceled || !filePaths.length) return
      const owner = 'snapshot-' + randomUUID()
      let data: { name: string; bytes: Buffer }
      try {
        const h = files.remember(owner, filePaths[0])
        data = files.read(owner, h.id, 1500000)
      } finally {
        files.forget(owner)
      }
      if (!/\.(ics|vcf|json)$/i.test(data.name)) stop('INVALID')
      const snapshot = await processDocument(
        { name: data.name, organizer: data.bytes.toString('utf8').replace(/^\uFEFF/, '') },
        AbortSignal.timeout(26000),
      )
      services.import(data.name, JSON.parse(JSON.stringify(snapshot)))
      break
    }
    case 'map':
      services.map(command.spec)
      break
    case 'remove':
      services.remove(command.id)
      break
    case 'github':
      await services.github(command.on, AbortSignal.timeout(18000))
      break
    case 'google':
      await services.google(command.on, AbortSignal.timeout(18000))
      break
    default:
      stop('INVALID')
  }
  if (command.type === 'remove' || ('on' in command && !command.on)) broker.reconcile()
  else {
    broker.hooks.accessChanged?.()
    broker.hooks.changed()
  }
}

export async function connectExisting(
  broker: Broker,
  id: string,
  capability: string,
  signal: AbortSignal,
) {
  const state = broker.services.state()
  const google =
    state.gog &&
    ['calendar.events.read', 'mail.messages.search', 'mail.messages.read'].includes(capability)
  const github = state.cli && capability === 'repositories.issues.read'
  const local =
    broker.db.policy.nativeFiles &&
    [
      'calendar.events.read',
      'contacts.search',
      'tasks.list',
      'mail.messages.search',
      'mail.messages.read',
    ].includes(capability)
  if (!google && !github && !local) return false
  const choices: Array<[string, ServiceChange]> = []
  if (google) choices.push(['Use Google sign-in', { type: 'google', on: true }])
  if (github) choices.push(['Use GitHub sign-in', { type: 'github', on: true }])
  if (local) choices.push(['Import a file', { type: 'import' }])
  const { response } = await dialog.showMessageBox({
    type: 'question',
    title: 'Connect to Artifacts Lab',
    message: 'Choose a source for ' + broker.db.require('project', id).installed?.manifest.name,
    detail:
      'Connect a read-only source to Personal. This app still needs your permission to read it. You can disconnect it later in Connections.',
    buttons: [...choices.map((x) => x[0]), 'Other accounts', 'Cancel'],
    defaultId: 0,
    cancelId: choices.length + 1,
    noLink: true,
  })
  signal.throwIfAborted()
  if (response === choices.length) return false
  if (!choices[response]) stop('CANCELLED')
  await changeService(broker, choices[response][1])
  return true
}
