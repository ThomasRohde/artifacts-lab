import { safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, unlinkSync, renameSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Policy } from '../shared/profile'
import type { ActionMap } from '../shared/types'
import type { KeyRecord } from '../shared/agent'
import { z } from 'zod'
const info = z.object({
  id: z.string().uuid(),
  label: z
    .string()
    .regex(/^[\w .-]{1,32}$/)
    .refine((v) => !/(?:sk-|github_pat_|gh[pousr]_)/i.test(v)),
  model: z
    .string()
    .regex(/^gpt-[a-zA-Z0-9._-]{1,75}$/)
    .refine((v) => !v.includes('sk-')),
})
const secret = z.string().regex(/^sk-[a-zA-Z0-9_-]{16,480}$/)
export class Vault {
  private file: string
  private used?: string
  constructor(private policy: Policy) {
    this.file = join(policy.storage, 'Keys', 'openai.dpapi')
  }
  private check() {
    if (this.policy.profile !== 'Personal' || !this.policy.providers.includes('copilot'))
      throw Error('Personal API credentials are unavailable here.')
  }
  record(): KeyRecord | undefined {
    if (this.policy.profile !== 'Personal' || !existsSync(this.file)) return
    try {
      const r = info.parse(JSON.parse(readFileSync(this.file, 'utf8')))
      return { ...r, verified: this.used === r.id }
    } catch {
      return
    }
  }
  mark(id: string) {
    this.used = id
  }
  async change(v: ActionMap['key'][0]) {
    this.check()
    if (v.command === 'remove') {
      if (existsSync(this.file)) unlinkSync(this.file)
      return
    }
    const r = info.safeParse({ id: randomUUID(), label: v.label?.trim(), model: v.model?.trim() })
    const value = secret.safeParse(v.value?.trim())
    if (!r.success || !value.success || v.command !== 'save')
      throw Error('Check the OpenAI key, label and exact GPT model ID.')
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      throw Error('Windows secure storage is unavailable. Nothing was saved.')
    const encrypted = await safeStorage.encryptStringAsync(
      JSON.stringify({ ...r.data, profile: this.policy.profile, value: value.data }),
    )
    mkdirSync(join(this.policy.storage, 'Keys'), { recursive: true })
    const temp = this.file + '.' + r.data.id
    writeFileSync(temp, JSON.stringify({ ...r.data, sealed: encrypted.toString('base64') }), {
      flag: 'wx',
    })
    renameSync(temp, this.file)
  }
  async token(id: string) {
    this.check()
    try {
      const data = JSON.parse(readFileSync(this.file, 'utf8'))
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(data.sealed, 'base64'))
      const decoded = JSON.parse(result)
      this.check()
      if (
        data.id !== id ||
        this.record()?.id !== id ||
        decoded.profile !== this.policy.profile ||
        decoded.id !== id ||
        decoded.model !== data.model ||
        decoded.label !== data.label ||
        !secret.safeParse(decoded.value).success
      )
        throw Error()
      return decoded.value as string
    } catch {
      throw Error('Key removed, changed or locked. Review the route in Connections.')
    }
  }
}
