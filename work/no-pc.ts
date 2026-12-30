import { pcContracts } from '../src/contracts/pc'
import { stop } from '../src/contracts/errors'
export const isExecution = (id: string) => id === 'pc.execute' || id === 'pc.run'
export const pcBlocked = (_: unknown, id: string) => id.startsWith('pc.')
export const pcScope = () => stop('DENIED')
export const pcAdapter = () => ({
  ids: pcContracts.map((x) => x.id),
  available: () => false,
  blocked: pcBlocked,
  execute: () => stop('DENIED'),
})
