// A small immutable query builder over the generated data contracts.
export function collectionAPI(api: any, collection: string) {
  function chain(query: Record<string, any>): any {
    const args = { collection, ...query }
    const aggregate = (operation: string, field?: string) =>
      api.aggregate({
        collection,
        operation,
        ...(query.where ? { where: query.where } : {}),
        ...(query.groupBy ? { groupBy: query.groupBy } : {}),
        ...(field ? { field } : {}),
      })
    return {
      where: (field: string, op: string, value: unknown) =>
        chain({ ...query, where: [...(query.where || []), { field, op, value }] }),
      orderBy: (field: string, descending = false) => chain({ ...query, orderBy: field, descending }),
      groupBy: (field: string) => chain({ ...query, groupBy: field }),
      sum: (field: string) => aggregate('sum', field),
      mean: (field: string) => aggregate('mean', field),
      min: (field: string) => aggregate('min', field),
      max: (field: string) => aggregate('max', field),
      count: () => aggregate('count'),
      page: (limit = 100, offset = 0) => api.query({ ...args, limit, offset }),
      all: async (limit = 500) => (await api.query({ ...args, limit })).rows.map((r: any) => r.value),
    }
  }
  const mutate = async (op: string, id?: string, value?: unknown, revision?: number) =>
    (
      await api.transaction([
        {
          op,
          collection,
          ...(id ? { id } : {}),
          ...(value !== undefined ? { value } : {}),
          ...(revision != null ? { revision } : {}),
        },
      ])
    )[0]
  return {
    ...chain({}),
    insert: async (value: unknown, id?: string) => (await mutate('insert', id, value)).id,
    put: (id: string, value: unknown, revision?: number) => mutate('put', id, value, revision),
    patch: (id: string, value: unknown, revision?: number) => mutate('patch', id, value, revision),
    remove: (id: string, revision?: number) => mutate('delete', id, undefined, revision),
    subscribe: (listener: () => void) =>
      api.watch((k: string) => {
        if (k === 'collection:' + collection || k === '*') listener()
      }),
  }
}
