interface Lab {
  readonly events: Lab_events
}
type LabPublished<T> = {
  rows: T[]
  revision: number
  total: number
  next?: number
  updated: number
  provider: string
  app: string
  source: string
}
interface Lab_datasets {
  open<T extends object = Record<string, unknown>>(
    name: string,
    version?: number,
    provider?: string,
  ): {
    read(
      filter?: {
        where?: Array<{
          field: keyof T & string
          op: '=' | '!=' | '<' | '<=' | '>' | '>=' | 'contains' | 'prefix'
          value: unknown
        }>
        orderBy?: keyof T & string
        descending?: boolean
        offset?: number
        limit?: number
      },
      options?: LabOptions,
    ): Promise<LabPublished<T>>
    write(
      rows: T[],
      revision: number,
      mode?: 'append' | 'replace',
      options?: LabOptions,
    ): Promise<{ revision: number; updated: number }>
    subscribe(listener: () => void): () => void
  }
}
interface Lab_actions {
  bind<I extends object, O extends object>(
    name: string,
    version?: number,
    provider?: string,
  ): (input: I, options?: LabOptions) => Promise<LabPublished<O>>
}
