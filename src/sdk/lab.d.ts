/** Artifacts Lab SDK v2. Globals for app.tsx. All persistent values must be JSON. */
interface LabOptions {
  /** Only read if access is already granted. Decline instead of opening a picker or approval. */
  ifGranted?: boolean
  signal?: AbortSignal
  /** PC runtime output and structured progress. Output stays in the requesting app. */
  onProgress?: (event: {
    type: 'stdout' | 'stderr' | 'progress' | 'started'
    text?: string
    percent?: number
    data?: unknown
    pid?: number
  }) => void
  onDelta?: (text: string) => void
  timeoutMs?: number
}
interface LabError extends Error {
  code: LabErrorCode
  recovery: string
}
interface Lab_events {
  subscribe(callback: (event: string) => void): () => void
}
interface Lab_app {
  /** Navigate only. Treat the published name as a hint and never as an authorization. */
  onOpen(callback: (publication: string) => void): () => void
  on(event: 'closing' | 'focus' | 'blur' | 'theme', callback: () => void): () => void
}
interface Lab {
  readonly env: { name: string; version: number; preview: boolean; theme: 'dark' | 'light' }
}
interface Lab_data {
  watch(callback: (key: string) => void): () => void
}
interface Lab_connections {
  watchAccess(callback: () => void): () => void
}
declare const lab: Lab
declare function LabPage(props: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  children?: React.ReactNode
}): React.ReactElement
declare const useState: typeof React.useState,
  useEffect: typeof React.useEffect,
  useRef: typeof React.useRef,
  useMemo: typeof React.useMemo,
  useCallback: typeof React.useCallback,
  useId: typeof React.useId,
  useReducer: typeof React.useReducer,
  Fragment: typeof React.Fragment
