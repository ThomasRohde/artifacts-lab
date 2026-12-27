import React from 'react'
import { createRoot } from 'react-dom/client'
function LabPage({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <main className="lab-page">
      <header className="lab-head">
        <div>
          <h1>{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {actions && <div className="row">{actions}</div>}
      </header>
      {children}
    </main>
  )
}
const root = document.querySelector('#root')!
document.documentElement.dataset.theme = lab.env.theme
document.title = lab.env.name
Object.assign(window, {
  React,
  LabPage,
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
          new CustomEvent('mount-error', { detail: error instanceof Error ? error.message : String(error) }),
        )
      },
    }).render(<App />),
})
