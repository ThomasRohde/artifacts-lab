import { stop } from '../contracts/errors'
import { serviceData } from '../agents/process'
// Hosts construct the entire target from reviewed adapters. No cookies, proxying, redirects, retries or arbitrary origins.
const hosts = new Set([
  'api.openai.com',
  'api.github.com',
  'graph.microsoft.com',
  'www.googleapis.com',
  'gmail.googleapis.com',
  'people.googleapis.com',
  'tasks.googleapis.com',
])
export type Transport = (url: URL, options: RequestInit) => Promise<Response>
export async function exchange(
  url: URL,
  token: string,
  signal: AbortSignal,
  body?: Record<string, unknown> | FormData,
  send: Transport = fetch,
  method?: string,
) {
  if (
    url.protocol !== 'https:' ||
    !hosts.has(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    url.hash
  )
    stop('DENIED')
  const request = body instanceof FormData ? body : body ? JSON.stringify(body) : undefined
  const headers: Record<string, string> = {
    Authorization: 'Bearer ' + token,
    Accept: 'application/json',
    'User-Agent': 'Artifacts-Lab/2',
  }
  if (typeof request === 'string') headers['Content-Type'] = 'application/json'
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(110000)])
  timeout.throwIfAborted()
  let response
  try {
    response = await send(url, {
      method: method || (body ? 'POST' : 'GET'),
      headers,
      body: request,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: timeout,
    })
  } catch {
    timeout.throwIfAborted()
    stop('OFFLINE', 'Unable to confirm a reply. Check Activity before trying again.')
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    switch (response.status) {
      case 401:
        stop('SIGN_IN')
      case 403:
        stop('DENIED', 'This connection cannot use that operation. Check scopes and policy.')
      case 404:
        stop('NOT_FOUND')
      case 402:
        stop('QUOTA')
      case 409:
      case 412:
        stop('CONFLICT')
      case 429:
        stop('LIMIT', 'Rate or allowance limit reached. Check the service before retrying.')
      case 400:
      case 422:
        stop('INVALID', 'The service rejected this request. Check the fields and selected model.')
      default:
        stop('FAILED', 'No confirmation from the service. Check before repeating a change.')
    }
  }
  if (response.status === 204 || (response.status === 202 && !response.headers.get('content-type')))
    return null
  const reader = response.body?.getReader()
  if (!reader) stop('BAD_RESPONSE')
  const buffers: Buffer[] = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > 6500000) stop('LIMIT', 'Response too large. Request fewer results.')
      buffers.push(Buffer.from(value))
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const raw = Buffer.concat(buffers).toString('utf8')
  if (!raw && response.status === 202) return null
  if (raw.includes(token)) stop('BAD_RESPONSE')
  let result
  try {
    result = JSON.parse(raw)
  } catch {
    stop('BAD_RESPONSE')
  }
  return result
}
export const cleanResponse = (value: unknown) => {
  serviceData(value)
  return value
}
