import { PcDetails } from './PcAccess'
import { useState } from 'react'
import { ShieldCheck, TriangleAlert } from 'lucide-react'
import type { Approval, Choice } from '../shared/types'
import type { Manifest } from '../shared/project'
import { Art, actionName } from './common'
export function Permission({
  a,
  manifest,
  profile,
  answer,
}: {
  a: Approval
  manifest?: Manifest
  profile: string
  answer: (v: Choice) => void
}) {
  const [confirm, ask] = useState<'metered' | 'yolo'>()
  const web = a.capability?.startsWith('web.')
  const title = a.summary || actionName(a.action)
  const privateData = a.capability?.startsWith('clipboard.read')
  const billed = a.metered
  if (confirm)
    return (
      <div className="permission">
        <div
          className="permissionBody"
          role="region"
          aria-label="Confirmation"
          tabIndex={0}
          key="confirm"
        >
          <div className="permissionMeta warn">
            <TriangleAlert size={18} />
            {confirm === 'metered' ? 'Metered requests' : 'Advanced · YOLO'}
          </div>
          <h3>
            {confirm === 'metered' ? 'Always allow paid requests?' : 'Skip prompts in this window?'}
          </h3>
          <p>
            {confirm === 'yolo' && a.pc
              ? 'This app can run native programs as your Windows user without asking again in this foreground window. They can read private data, use the network and change or delete files. Only trust code you have reviewed. Windows policy and UAC still apply.'
              : confirm === 'metered'
                ? 'This app can send data to this exact account and model again. Each request can cost money. Removing or replacing the key ends this permission.'
                : 'Allow this request and other eligible actions while the window is in front. The app can read your clipboard, contact public sites and use connected services, including writes.'}
          </p>
          {confirm === 'metered' ? (
            <strong>{a.service}</strong>
          ) : (
            <p>
              Ends when you close the window. AI requests, publishing, background access and policy
              checks keep their usual protections.
            </p>
          )}
        </div>
        <div className="actions">
          <button onClick={() => ask(undefined)}>Go back</button>
          <button
            className="danger"
            onClick={() => answer(confirm === 'metered' ? 'allowMetered' : 'yolo')}
          >
            {confirm === 'metered' ? 'Allow paid requests' : 'Enable YOLO for this window'}
          </button>
        </div>
      </div>
    )
  return (
    <div className="permission">
      <div
        className="permissionBody"
        role="region"
        tabIndex={0}
        aria-label="Request details"
        key="review"
      >
        <div className="permissionMeta">
          <Art m={manifest} size={30} />
          <b>{a.appId === 'inventory' ? 'Capability Explorer' : manifest?.name || 'App'}</b>
          <span>
            · {profile === 'Work' ? 'Browser' : profile} ·{' '}
            {a.preview ? 'Preview' : a.job || a.background ? 'Background' : 'Installed'}
          </span>
        </div>
        <h3>{title}?</h3>
        {a.pc && <PcDetails a={a} />}
        {!a.pc && a.service && <b className="serviceName">{a.service}</b>}
        {privateData && (
          <p>
            {a.capability === 'clipboard.readImage'
              ? 'The clipboard may contain a private image or screenshot.'
              : 'The clipboard may contain private text, including passwords.'}
          </p>
        )}
        {!a.pc && a.mayWrite && (
          <p className="warn">
            This action may change data in the connected service. Check the details before allowing it.
          </p>
        )}
        {web && (
          <p>
            The site receives the address below, including anything after the question mark. No browser
            cookies or sign-in are sent.
          </p>
        )}
        {!a.pc && a.detail && !privateData && <pre className="permissionDetail">{a.detail}</pre>}
        {billed && <p className="warn">This request can incur a charge on the selected API key.</p>}
        <p className="permissionNote">
          {a.preview
            ? 'This action can use real data once. Installed app permissions stay separate.'
            : a.onceOnly
              ? 'This request needs your confirmation each time.'
              : a.pc
                ? 'Always allow remembers this exact app build, program, working folder and input. Revoke in Permissions.'
                : a.job
                  ? 'Allow once continues this run. Always allow only applies to this action in this workflow.'
                  : a.capability === 'automations.schedule'
                    ? 'Allow once saves this schedule. Every sensitive step asks separately. Manage it in Automations.'
                    : web
                      ? 'Always allow covers future requests from this app to this exact website. Revoke in Connections → Permissions.'
                      : 'Review or revoke saved access in Connections → Permissions.'}
        </p>
        {a.yolo && (
          <details className="advancedAccess">
            <summary>Advanced</summary>
            <button className="link" onClick={() => ask('yolo')}>
              Enable YOLO for this window…
            </button>
          </details>
        )}
      </div>
      <div className="actions">
        <button onClick={() => answer('deny')}>Deny</button>
        {!a.onceOnly && (
          <button onClick={() => (billed ? ask('metered') : answer('allow'))}>
            {a.pc ? 'Always allow this operation' : 'Always allow'}
          </button>
        )}
        {
          <button className="primary" onClick={() => answer('once')}>
            Allow once
          </button>
        }
      </div>
    </div>
  )
}
export function ApprovalTitle() {
  return (
    <div className="permissionMeta">
      <ShieldCheck size={17} />
      Artifacts Lab · Review request
    </div>
  )
}
