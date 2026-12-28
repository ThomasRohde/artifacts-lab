import { lookup } from 'node:dns/promises'
import { request, type RequestOptions } from 'node:https'
import { BlockList, isIPv4, isIP } from 'node:net'
import { rejectCredential } from '../agents/process'

// Only ordinary public IPv4 destinations. Reject the entire answer if it also
// includes an internal address. Do not follow redirects, forward credentials,
// reuse another app's socket or let the TLS connection resolve the host again.
// https://www.iana.org/assignments/iana-ipv4-special-registry/
const restricted = new BlockList()
for (const subnet of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.31.196.0/24',
  '192.52.193.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '192.175.48.0/24',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4',
]) {
  const [addr, bits] = subnet.split('/')
  restricted.addSubnet(addr, Number(bits), 'ipv4')
}
export function publicEndpoint(input: unknown) {
  const err = 'Choose a public HTTPS address without a sign-in, port or key.'
  if (
    typeof input !== 'string' ||
    input.length > 2048 ||
    !/^https:\/\/[a-z0-9.-]+(?=\/|\?|$)/i.test(input) ||
    /[\s\\#\p{Cc}]/u.test(input)
  )
    throw Error(err)
  let url: URL, decoded: string
  try {
    url = new URL(input)
    decoded = decodeURIComponent(url.href)
  } catch {
    throw Error(err)
  }
  const host = url.hostname
  if (
    url.href.length > 2048 ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    isIP(host) ||
    host.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
    /\.(local|localhost|internal|localdomain|lan|home|intranet|arpa|onion|test|invalid)$/.test(host) ||
    /[\p{Cc}\p{Cf}]/u.test(decoded) ||
    /(?:token|secret|signature|api[-_]?key|password|authorization|access[-_]?key|[?&]key)\s*[=:]|bearer\s|eyJ[\w.-]{25,}/i.test(
      decoded,
    )
  )
    throw Error(err)
  rejectCredential(decoded)
  return url
}
async function resolvePublic(host: string) {
  return (await lookup(host, { all: true, family: 4 })).map((row) => row.address)
}
const limit = 1_000_000
function receive(options: RequestOptions) {
  return new Promise<string>((resolve, reject) => {
    const req = request(options, (res) => {
      const mime = (res.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
      const status = res.statusCode ?? 0
      const fail = (message: string) => {
        reject(Error(message))
        res.destroy()
      }
      if (status >= 300 && status < 400)
        return fail('The site redirected the request. Use the final public address.')
      if (status < 200 || status > 299) return fail('This site returned HTTP ' + status + '.')
      if (
        !['application/json', 'text/plain', 'text/csv'].includes(mime) &&
        !/^application\/[\w.+-]+\+json$/.test(mime)
      )
        return fail('This site did not return JSON, plain text or CSV.')
      const chunks: Buffer[] = []
      let size = 0
      res.on('data', (part: Buffer) => {
        size += part.length
        if (size > limit) return fail('This response exceeds 1 MB.')
        chunks.push(part)
      })
      res.on('error', () => reject(Error('Reading from the site was interrupted.')))
      res.on('end', () => {
        if (res.complete) resolve(Buffer.concat(chunks).toString('utf8'))
        else reject(Error('The response was incomplete.'))
      })
    })
    req.on('error', () =>
      reject(Error('Could not reach this site securely. Check the address and try again.')),
    )
    req.end()
  })
}
export async function readPublic(
  url: URL,
  signal: AbortSignal,
  resolve = resolvePublic,
  fetchData = receive,
) {
  signal.throwIfAborted()
  const addresses = await resolve(url.hostname).catch(() => {
    throw Error('Could not find this site. Check your connection.')
  })
  signal.throwIfAborted()
  if (!addresses.length || addresses.some((ip) => !isIPv4(ip) || restricted.check(ip, 'ipv4')))
    throw Error('This address is unavailable for public data.')
  const text = await fetchData({
    protocol: 'https:',
    hostname: addresses[0],
    port: 443,
    servername: url.hostname,
    rejectUnauthorized: true,
    method: 'GET',
    path: url.pathname + url.search,
    agent: false,
    signal,
    headers: {
      Host: url.hostname,
      Accept: 'application/json, text/plain, text/csv, application/*+json',
      'Accept-Encoding': 'identity',
      'User-Agent': 'Artifacts-Lab/2.0',
    },
  })
  signal.throwIfAborted()
  rejectCredential(text)
  return text
}
