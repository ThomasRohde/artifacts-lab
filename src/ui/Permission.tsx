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
  const [kind] = a.action.split('/')
  const title = a.summary
    ? (kind === 'refresh' ? 'Refresh in the background · ' : '') + a.summary
    : actionName(a.action)
  const privateData = a.action === 'paste'
  const billed = a.metered
  const details =
    kind === 'tool' ||
    kind === 'web' ||
    kind === 'ai' ||
    kind === 'refresh' ||
    a.job ||
    ['notify', 'copy', 'save'].includes(kind)
  if (confirm)
    return (
      <div className="permission">
        <div className="permissionMeta warn">
          <TriangleAlert size={18} />
          {confirm === 'metered' ? 'Metered requests' : 'Advanced · YOLO'}
        </div>
        <h3>{confirm === 'metered' ? 'Always allow paid requests?' : 'Skip prompts in this window?'}</h3>
        <p>
          {confirm === 'metered'
            ? 'This app can send text to this exact account and model again. Each request can cost money. Removing or replacing the key ends this permission.'
            : 'While this window is in front, the app can use clipboard data, use connected services including writes, send data to public sites and use your AI subscription. This also approves the current request.'}
        </p>
        {confirm === 'metered' ? (
          <strong>{a.service}</strong>
        ) : (
          <p>
            Closes with the window. Background tasks, paid requests and profile restrictions stay
            protected.
          </p>
        )}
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
      <div className="permissionMeta">
        <Art m={manifest} size={30} />
        <b>{manifest?.name || 'App'}</b>
        <span>
          · {profile} · {a.preview ? 'Preview' : a.job ? 'Background' : 'Installed'}
        </span>
      </div>
      <h3>{title}?</h3>
      {a.service && <b className="serviceName">{a.service}</b>}
      {privateData && <p>The clipboard may contain private text, including passwords.</p>}
      {a.mayWrite && (
        <p className="warn">
          This action may change data in the connected service. Check the details before allowing it.
        </p>
      )}
      {kind === 'web' && (
        <p>
          The site receives the address below, including anything after the question mark. No browser
          cookies or sign-in are sent.
        </p>
      )}
      {details && <pre className="permissionDetail">{a.detail}</pre>}
      {billed && <p className="warn">This request can incur a charge on the selected API key.</p>}
      <p className="permissionNote">
        {a.preview
          ? 'This preview can use real data once. Installed permissions stay separate.'
          : a.job
            ? 'Saving this permission resumes the job.'
            : kind === 'web'
              ? 'Always allow covers future requests from this app to this exact website. Revoke it from Lab → Permissions.'
              : kind === 'refresh'
                ? 'Allow once saves this schedule. Always allow covers new schedules for this same action.'
                : kind === 'tool'
                  ? 'Always allow lets this app repeat this action with different inputs. Revoke it from Lab → Permissions.'
                  : 'Always allow applies only to this app and action. Revoke it from Lab → Permissions.'}
      </p>
      <div className="actions">
        <button onClick={() => answer('deny')}>Deny</button>
        {!a.onceOnly && (
          <button onClick={() => (billed ? ask('metered') : answer('allow'))}>Always allow</button>
        )}
        {!a.job && (
          <button className="primary" onClick={() => answer('once')}>
            Allow once
          </button>
        )}
      </div>
      {a.yolo && (
        <details className="advancedAccess">
          <summary>Advanced</summary>
          <button className="link" onClick={() => ask('yolo')}>
            Enable YOLO for this window…
          </button>
        </details>
      )}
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
