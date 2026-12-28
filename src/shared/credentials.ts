export const serviceTypes = ['media', 'graph', 'google', 'github'] as const
export type ServiceType = (typeof serviceTypes)[number]
export const serviceNames: Record<ServiceType, string> = {
  media: 'OpenAI media & embeddings',
  graph: 'Microsoft 365',
  google: 'Google Workspace',
  github: 'GitHub',
}
export type Credential = { kind: ServiceType; id: string; label: string; verified?: boolean }
export type CredentialChange =
  | { command: 'save'; kind: ServiceType; label: string; value: string }
  | { command: 'remove'; kind: ServiceType; id: string }
export type Credentials = {
  list: () => Credential[]
  read: (kind: ServiceType, id: string) => Promise<string>
  verified: (id: string) => void
}
export type RuntimeTask = {
  id: string
  appId: string
  at: number
  end?: number
  status: 'Running' | 'Waiting' | 'Complete' | 'Cancelled' | 'Interrupted' | 'Failed'
  route: string
  calls: number
  images: number
  timeline: Array<{ at: number; event: string }>
  issue?: string
}
