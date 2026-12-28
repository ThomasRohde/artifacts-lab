type LabAggregate = Promise<Array<{ group: unknown; value: number | null }>>
interface LabGroup<T> {
  sum(field: keyof T & string): LabAggregate
  mean(field: keyof T & string): LabAggregate
  min(field: keyof T & string): LabAggregate
  max(field: keyof T & string): LabAggregate
  count(): LabAggregate
}
interface LabQuery<T> extends LabGroup<T> {
  where<K extends keyof T & string>(
    field: K,
    op: '=' | '!=' | '<' | '<=' | '>' | '>=' | 'contains' | 'prefix',
    value: T[K],
  ): LabQuery<T>
  orderBy(field: keyof T & string, descending?: boolean): LabQuery<T>
  groupBy(field: keyof T & string): LabGroup<T>
  page(
    limit?: number,
    offset?: number,
  ): Promise<{ rows: Array<{ id: string; value: T; revision: number }>; next?: number; total: number }>
  /** First 500 at most. Use page for additional rows. */
  all(limit?: number): Promise<T[]>
}
interface LabCollection<T> extends LabQuery<T> {
  insert(value: T, id?: string): Promise<string>
  put(id: string, value: T, revision?: number): Promise<{ id: string; revision: number }>
  patch(id: string, changes: Partial<T>, revision?: number): Promise<{ id: string; revision: number }>
  remove(id: string, revision?: number): Promise<{ id: string; revision: number }>
  subscribe(listener: () => void): () => void
}
interface Lab_data {
  collection<T extends object = Record<string, unknown>>(name: string): LabCollection<T>
}
