import { intentId, type Intent, type IntentManifest } from '../contracts/manifest'
type Availability = { id: string; blocked: boolean; available: boolean }
// A disconnected operation may be configured after install. A prohibited one cannot.
export function compatibility(m: IntentManifest, inventory: Availability[]) {
  const lookup = new Map(inventory.map((x) => [x.id, x]))
  function group(choices: Intent[], required: boolean) {
    const ids = choices.map(intentId)
    const enabled = ids.filter((id) => lookup.has(id) && !lookup.get(id)?.blocked)
    const ready = enabled.find((id) => lookup.get(id)?.available)
    return {
      ids,
      required,
      ready,
      status: ready ? 'available' : enabled.length ? 'connection' : 'unavailable',
    }
  }
  const c = m.capabilities
  const rows = [
    ...(c?.required || []).map((i) => group([i], true)),
    ...(c?.alternatives || []).map((g) => group(g, true)),
    ...(c?.optional || []).map((i) => group([i], false)),
  ]
  const missing = rows
    .filter((x) => x.required && x.status === 'unavailable')
    .map((x) => x.ids.join(' or '))
  return { rows, missing, installable: m.sdkVersion === 2 && !missing.length }
}
export function checkCompatibility(m: IntentManifest, inventory: Availability[]) {
  const { missing, installable } = compatibility(m, inventory)
  if (!installable)
    throw Error(
      m.sdkVersion !== 2
        ? 'Use an SDK 2 package.'
        : 'Required access unavailable here · ' +
            missing.join(', ') +
            '. Review the source in Studio before installing.',
    )
}
