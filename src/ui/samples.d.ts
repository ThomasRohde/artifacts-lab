declare module '*.samples.jsx' {
  export const snippets: Record<string, string>
  export function examples(ui: typeof UI, page: typeof LabPage): Record<string, React.ComponentType>
}
