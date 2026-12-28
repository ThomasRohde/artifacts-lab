export const recovery = {
  UNAVAILABLE: 'Open Connections to add a supported service.',
  NO_ACCOUNT: 'Choose an account in Connections.',
  SIGN_IN: 'Sign in again and refresh Connections.',
  DENIED: 'Access denied. Review this app’s permissions and try again.',
  POLICY: 'Blocked by profile policy. Review access in Settings.',
  QUOTA: 'Wait for the allowance to reset or select a different route yourself.',
  APPROVAL: 'Review the pending request in Lab.',
  CHANGED: 'The connection changed. Review access and reconnect.',
  OFFLINE: 'Check your connection and try again.',
  CANCELLED: 'Resume when ready.',
  UNSUPPORTED: 'Choose a supported operation.',
  VERSION: 'Review the contract version in Studio.',
  BUDGET: 'Reduce the request or review the budget.',
  TIMEOUT: 'Check activity before trying again.',
  LIMIT: 'Reduce the size or frequency of requests.',
  NOT_FOUND: 'Check the selected item or refresh the list.',
  INVALID: 'Check the highlighted field.',
  BAD_RESPONSE: 'Check service health or try a different connection.',
  CONFLICT: 'Reload the latest version and review your changes.',
  INTERRUPTED: 'Open Activity to inspect the last completed step.',
  FAILED: 'Review activity for details.',
} as const
export type Code = keyof typeof recovery
export class CapabilityError extends Error {
  readonly recovery: string
  constructor(
    public code: Code,
    message?: string,
  ) {
    super(message || recovery[code])
    this.name = 'CapabilityError'
    this.recovery = recovery[code]
  }
}
export function stop(code: Code, message?: string): never {
  throw new CapabilityError(code, message)
}
export function errorOf(
  e: unknown,
  redacted = 'This operation could not be completed.',
): CapabilityError {
  if (e instanceof CapabilityError) return e
  if (e instanceof Error && e.name === 'AbortError') return new CapabilityError('CANCELLED')
  if (e instanceof Error && e.name === 'TimeoutError') return new CapabilityError('TIMEOUT')
  const rules: [RegExp, Code][] = [
    [/policy|blocked by/i, 'POLICY'],
    [/account changed|connection changed|identity changed/i, 'CHANGED'],
    [/quota|allowance|insufficient credits/i, 'QUOTA'],
    [/rate limit|429/i, 'LIMIT'],
    [/signed in|sign.in|authenticat|login|401/i, 'SIGN_IN'],
    [/permission denied|403/i, 'DENIED'],
    [/ECONN|ENOTFOUND|EAI_AGAIN|ENETUNREACH|offline|fetch failed/i, 'OFFLINE'],
    [/timed out|timeout/i, 'TIMEOUT'],
    [/cancel|abort/i, 'CANCELLED'],
  ]
  return new CapabilityError(
    rules.find(([pattern]) => pattern.test(redacted))?.[1] || 'FAILED',
    redacted,
  )
}
