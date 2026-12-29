import { pcContracts } from './pc'
import { gatewayContracts } from './gateway'
import { listeningContracts } from './listening'
import { serviceContracts } from './services'
import { aiContracts } from './ai'
import { automationContracts } from './automation'
import { sharingContracts } from './sharing'
import { desktopContracts } from './desktop'
import { dataContracts } from './data'
import { basics } from './basics'
import { indexContracts, signature, exampleCode, type Contract } from './definition'
import { recovery } from './errors'
export const contracts: Contract[] = [
  ...basics,
  ...dataContracts,
  ...desktopContracts,
  ...listeningContracts,
  ...sharingContracts,
  ...gatewayContracts,
  ...pcContracts,
  ...automationContracts,
  ...aiContracts,
  ...serviceContracts,
]
export const catalogue = indexContracts(contracts)
export const registry = { sdkVersion: 2, version: 1, contracts, errors: recovery }
export function declaration(items = contracts) {
  const names = new Map<string, string[]>()
  for (const c of items) {
    const path = c.path.split('.'),
      member = path.pop()!
    for (let i = 0; i <= path.length; i++) {
      const name = path.slice(0, i).join('.')
      if (!names.has(name)) names.set(name, [])
      const list = names.get(name)!
      const field =
        i === path.length
          ? '/** ' + c.name + ' · ' + c.id + ' v' + c.version + ' */\n ' + member + signature(c)
          : 'readonly ' + path[i] + ': Lab_' + path.slice(0, i + 1).join('_')
      if (!list.includes(field)) list.push(field)
    }
  }
  return (
    [...names]
      .map(
        ([prefix, members]) =>
          'interface Lab' +
          (prefix ? '_' + prefix.replaceAll('.', '_') : '') +
          ' {\n ' +
          members.join('\n ') +
          '\n}',
      )
      .join('\n') + '\n'
  )
}
export function describeContract(c: Contract) {
  return [
    c.id + ' v' + c.version + ' · ' + c.description,
    'lab.' + c.path + signature(c),
    exampleCode(c),
    [
      c.access,
      c.effect,
      c.scope,
      c.billing === 'none' ? 'no charge' : c.billing + ' billing',
      c.background ? 'background eligible' : 'foreground only',
    ].join(' · '),
  ].join('\n')
}
