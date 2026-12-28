import { safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import {
  serviceTypes,
  type Credentials,
  type CredentialChange,
  type ServiceType,
} from '../shared/credentials'
import { stop } from '../contracts/errors'
import { rejectCredential } from '../agents/process'
import type { Policy } from '../shared/profile'
const label = z
  .string()
  .trim()
  .min(1)
  .max(44)
  .regex(/^[\p{L}\d._ -]+$/u)
const header = z.object({ kind: z.enum(serviceTypes), id: z.string().uuid(), label })
const credential = z.object({
  kind: z.enum(serviceTypes),
  label,
  value: z
    .string()
    .trim()
    .regex(/^[\x21-\x7e]{16,8192}$/),
})
// Separate purpose-bound entries. Never read or duplicate credentials belonging to the agent CLI.
export class ServiceVault implements Credentials {
  private dir: string
  private used = new Set<string>()
  constructor(private policy: Policy) {
    this.dir = join(policy.storage, 'Keys', 'Services')
  }
  private check(kind: ServiceType) {
    if (
      this.policy.profile !== 'Personal' ||
      !serviceTypes.includes(kind) ||
      (kind === 'media' ? !this.policy.externalAI : !this.policy.serviceAccess)
    )
      stop('POLICY')
  }
  private path(id: string) {
    return join(this.dir, z.string().uuid().parse(id) + '.dpapi')
  }
  list() {
    if (this.policy.profile !== 'Personal' || !existsSync(this.dir)) return []
    return readdirSync(this.dir)
      .filter((f) => /^[a-f0-9-]{36}\.dpapi$/.test(f))
      .flatMap((f) => {
        try {
          const row = header.parse(JSON.parse(readFileSync(join(this.dir, f), 'utf8')))
          if (row.id + '.dpapi' !== f) return []
          rejectCredential(row.label)
          return [{ ...row, verified: this.used.has(row.id) }]
        } catch {
          return []
        }
      })
  }
  verified(id: string) {
    this.used.add(id)
  }
  async change(change: CredentialChange) {
    if (this.policy.profile !== 'Personal') stop('POLICY')
    if (change.command === 'remove') {
      if (!this.list().some((x) => x.id === change.id && x.kind === change.kind)) stop('NOT_FOUND')
      unlinkSync(this.path(change.id))
      this.used.delete(change.id)
      return
    }
    this.check(change.kind)
    const result = credential.safeParse(change)
    if (change.command !== 'save' || !result.success)
      stop('INVALID', 'Check your account label and credential.')
    const { kind, label: name, value } = result.data
    rejectCredential(name)
    if ((value.includes(name) && name.length > 8) || /^(sk-|github_pat_|gh[pousr]_)/i.test(name))
      stop('INVALID', 'Use a display name only.')
    if (kind === 'media' ? !/^sk-[\w-]{16,480}$/.test(value) : /^sk-/.test(value))
      stop('INVALID', 'Check the credential for this service.')
    if (this.list().some((x) => x.kind === kind && x.label.toLowerCase() === name.toLowerCase()))
      stop('CONFLICT', 'Choose a different label or remove the old connection first.')
    if (this.list().length >= 24) stop('LIMIT')
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      stop('UNAVAILABLE', 'Windows secure storage is locked.')
    const entry = { id: randomUUID(), label: name, kind }
    const sealed = await safeStorage.encryptStringAsync(
      JSON.stringify({ ...entry, profile: this.policy.profile, value }),
    )
    this.check(kind)
    mkdirSync(this.dir, { recursive: true })
    writeFileSync(this.path(entry.id), JSON.stringify({ ...entry, sealed: sealed.toString('base64') }), {
      flag: 'wx',
    })
  }
  async read(kind: ServiceType, id: string) {
    this.check(kind)
    try {
      const path = this.path(id)
      const raw = JSON.parse(readFileSync(path, 'utf8'))
      const decoded = JSON.parse(
        (await safeStorage.decryptStringAsync(Buffer.from(raw.sealed, 'base64'))).result,
      )
      if (
        !existsSync(path) ||
        raw.id !== id ||
        raw.kind !== kind ||
        decoded.profile !== this.policy.profile ||
        decoded.id !== id ||
        decoded.kind !== kind ||
        decoded.label !== raw.label
      )
        stop('CHANGED')
      this.check(kind)
      return credential.parse(decoded).value
    } catch {
      stop('SIGN_IN', 'This connection changed or is locked. Reconnect in Lab.')
    }
  }
}
