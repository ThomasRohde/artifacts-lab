import { kit } from './kit'
import { createAPI } from './api'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { LabPage } from './page'
Object.assign(window, { lab: createAPI((window as any).labChannel) })
const root = document.querySelector('#root')!
document.documentElement.dataset.theme = lab.env.theme
document.title = lab.env.name
Object.assign(window, {
  React,
  LabPage,
  UI: kit,
  useState: React.useState,
  useEffect: React.useEffect,
  useId: React.useId,
  useMemo: React.useMemo,
  useRef: React.useRef,
  useCallback: React.useCallback,
  useReducer: React.useReducer,
  Fragment: React.Fragment,
  __mount: (App: React.ComponentType) =>
    createRoot(root, {
      onUncaughtError: (error) => {
        window.dispatchEvent(
          new CustomEvent('mount-error', {
            detail: error instanceof Error ? error.message : String(error),
          }),
        )
      },
    }).render(<App />),
})
