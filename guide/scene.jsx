import { useEffect, useRef } from 'react'
import { tourTimings, Illustration } from './walkthrough'
import { I } from './art'
export function Scene({ i, t, playing }) {
  const frame = useRef(null),
    pointer = useRef(null)
  const writing = (s, a, b) =>
    s.slice(0, Math.floor(s.length * Math.min(1, Math.max(0, (t - a) / (b - a)))))
  const timing = [
    [
      [0, 'library'],
      [2.3, 'prompt'],
      [10.6, 'agent'],
      [12.7, 'account'],
      [14.3, 'billing'],
      [15.4, 'send'],
      [16.4, 'page'],
      [18, 'save'],
      [19.3, 'book'],
      [21.2, 'page'],
    ],
    [
      [0, 'page'],
      [4.95, 'keys'],
      [7.7, 'page'],
      [10.3, 'chip'],
      [12, 'prompt'],
      [15.65, 'send'],
      [17.1, 'page'],
      [20.3, 'update'],
      [22.8, 'confirm'],
    ],
    [
      [0, 'quote'],
      [1.9, 'copy'],
      [3.6, 'app'],
      [5.9, 'action'],
      [8.6, 'detail'],
      [11.3, 'once'],
      [13.7, 'always'],
      [17.7, 'lab'],
      [19, 'permission'],
      [21, 'revoke'],
      [23.4, 'revoked'],
    ],
    ...tourTimings,
  ][i]
  const mark = timing.filter(([a]) => a <= t).at(-1)[1]
  useEffect(() => {
    const box = frame.current
    const place = () => {
      const p = pointer.current
      if (!p || !box) return
      const dest = box.querySelector('[data-at="' + mark + '"]')
      if (!dest) return
      const r = dest.getBoundingClientRect(),
        b = box.getBoundingClientRect()
      p.style.left = r.x - b.x + r.width * 0.76 + 'px'
      p.style.top = r.y - b.y + r.height * 0.77 + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(box)
    return () => observer.disconnect()
  }, [mark])
  const at = (key) => ({ 'data-at': key, 'data-hit': key === mark ? 'yes' : undefined })
  const quote = '“The tide turns at dawn.”'
  const journal = (big = false) => (
    <div className="journal">
      <div className="cover">
        <div>
          Far
          <br />
          Shore
        </div>
        <svg viewBox="0 0 100 52">
          <circle cx="65" cy="21" r="15" fill="#ffb951" />
          <path fill="#d0eedc" d="M0 24Q22 12 50 30T100 18V52H0Z" />
          <path fill="#16888a" d="M0 29Q22 47 50 34T100 38V52H0Z" />
        </svg>
      </div>
      <div className="jbody">
        <small>Reading journal</small>
        <strong>Far Shore</strong>
        {i === 2 ? (
          <>
            <span {...at('quote')}>{quote}</span>
            <b {...at('copy')} className="bluebtn">
              <I n="copy" /> Copy quote
            </b>
          </>
        ) : (
          <>
            <div className="pageRow">
              Page{' '}
              <b {...at('page')} className={big ? 'bigNum' : ''}>
                {i === 0 && t < 17.45 ? '4' : '42'}
              </b>
              <span> / 218</span>
            </div>
            {i === 0 && t < 19.3 ? (
              <b className="bluebtn" {...at('save')}>
                Save
              </b>
            ) : (
              <small>{i === 0 ? 'Saved on this device' : 'A lighthouse in the fog.'}</small>
            )}
          </>
        )}
      </div>
    </div>
  )
  const lib = i === 0 && t < 16.4,
    edit = i === 1 && t >= 10.3,
    grant = i === 2 && t >= 3.6
  const heading = lib ? 'Artifacts Lab' : edit || i === 0 ? 'Studio' : 'Reading journal'
  return (
    <div ref={frame} className={'scene ' + (playing ? 'moving' : '')} aria-hidden="true">
      {i > 2 ? (
        <Illustration i={i} mark={mark} at={at} t={t} />
      ) : (
        <div className="replica">
          <div className="wtop">
            <I n={heading === 'Reading journal' ? 'book' : 'layers'} />
            <b>{heading}</b>
            {lib ? (
              <small {...at('library')}>Library</small>
            ) : edit && t >= 17.1 ? (
              <b {...at('update')} className="bluebtn">
                Update app
              </b>
            ) : i === 0 || edit ? (
              <small>Live preview</small>
            ) : (
              <b {...at('lab')}>Lab</b>
            )}
          </div>
          {lib ? (
            <div className="compose">
              <strong>What would you like to build?</strong>
              <div className="draft" {...at('prompt')}>
                {writing(
                  'Build a reading journal. Save a book title, a page number and one short note.',
                  2.7,
                  10.1,
                )}
                <em />
              </div>
              <div className="meta">
                <b {...at('agent')}>{location.pathname==='/guide'?'Copilot':'Codex'} ⌄</b>
                <span {...at('account')}>Alex</span>
                <span {...at('billing')}>{location.pathname==='/guide'?'Organization':'Subscription'}</span>
                <b {...at('send')} className="bluebtn">
                  <I n="arrow" />
                </b>
              </div>
            </div>
          ) : i === 0 && t >= 19.3 && t < 21.2 ? (
            <div className="listdemo">
              <strong>My books</strong>
              <div {...at('book')}>
                <I n="book" /> Far Shore <I n="chev" />
              </div>
            </div>
          ) : i === 1 && t > 4.94 && t < 7.7 ? (
            <div className="keytour">
              <small>Select element to improve</small>
              <div {...at('keys')}>
                {['Ctrl', 'Shift', 'E'].map((x, j) => (
                  <kbd key={x} className={t >= 5.1 + j * 0.68 ? 'pressed' : ''}>
                    {x}
                  </kbd>
                ))}
              </div>
            </div>
          ) : edit && t < 17.1 ? (
            <div className="compose">
              <div>
                <b {...at('chip')} className="chipdemo">
                  Selected · 42
                </b>
              </div>
              <div className="draft" {...at('prompt')}>
                {writing('Enlarge the page number. Keep the rest of the layout.', 12, 15.7)}
                <em />
              </div>
              <div className="meta">
                <b>Codex</b>
                <b {...at('send')} className="bluebtn">
                  <I n="arrow" />
                </b>
              </div>
            </div>
          ) : edit && t >= 22.8 ? (
            <div className="listdemo">
              <strong>Update app</strong>
              <span>Reading journal</span>
              <b className="bluebtn" {...at('confirm')}>
                Update
              </b>
            </div>
          ) : grant && t < 17.7 ? (
            <div className="promptdemo">
              <small {...at('app')}>Reading journal · Personal · Installed</small>
              <strong {...at('action')}>Write to the clipboard?</strong>
              <span {...at('detail')}>{quote}</span>
              <div className="choices">
                <b>Deny</b>
                <b {...at('always')}>Always allow</b>
                <b {...at('once')} className="bluebtn">
                  Allow once
                </b>
              </div>
            </div>
          ) : grant && t >= 19 && t < 21 ? (
            <div className="listdemo">
              <span>Edit in Studio</span>
              <b {...at('permission')}>
                <I n="target" /> Permissions
              </b>
              <span>Settings</span>
            </div>
          ) : grant && t >= 21 ? (
            <div className="listdemo">
              <strong>Permissions</strong>
              <div>
                Copy text{' '}
                {t < 23.4 ? <b {...at('revoke')}>Revoke</b> : <b {...at('revoked')}>Ask first</b>}
              </div>
            </div>
          ) : (
            journal(edit)
          )}
        </div>
      )}
      <div className="cursor" ref={pointer}>
        <svg viewBox="0 0 32 34">
          <path
            fill="#19243d"
            stroke="white"
            strokeWidth="2"
            strokeLinejoin="round"
            d="M2 2l27 12-12 3 8 11-5 4-8-12-6 10z"
          />
        </svg>
      </div>
    </div>
  )
}
