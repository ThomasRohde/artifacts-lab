// Never resolve the SDK's embedded native runtime in Work.
const unavailable = () => {
  throw Error('Work requires a policy-approved Copilot CLI connection.')
}
export const inspectCopilot = unavailable,
  copilot = unavailable,
  byok = unavailable,
  copilotEnv = unavailable,
  copilotQuota = unavailable
