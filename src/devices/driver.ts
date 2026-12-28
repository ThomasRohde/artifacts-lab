import type { Schema } from '../contracts/schema'
import type { Caller } from '../core/adapter'

/** A trusted driver exposes semantic actions. Device addresses and transport never enter a guest. */
export type DeviceOperation = {
  name: string
  description: string
  access: 'read' | 'command'
  input: Schema
  output?: Schema
  review?: (input: Record<string, unknown>) => string
}
export interface DeviceDriver {
  readonly feature: string
  readonly revision: string
  readonly operations: DeviceOperation[]
  identify(signal: AbortSignal): Promise<string>
  run(
    identity: string,
    operation: DeviceOperation,
    input: Record<string, unknown>,
    caller: Caller,
  ): Promise<unknown>
  stop(app?: string): void
}
