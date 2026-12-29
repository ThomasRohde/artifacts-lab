export const exampleNames = ['pulse', 'journal', 'tune', 'processes', 'toolbox'] as const
export type ExampleName = (typeof exampleNames)[number]
