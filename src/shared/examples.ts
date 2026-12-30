export const exampleNames = [
  'pulse',
  'journal',
  'documents',
  'brief',
  'dashboard',
  'quota',
  'tune',
  'processes',
  'toolbox',
] as const
export type ExampleName = (typeof exampleNames)[number]
