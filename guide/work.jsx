import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Scene } from './scene'
import cues from './lessons.json'
import './styles.css'
import './course.css'
import './work.css'

const demos = [
  [
    0,
    'Create an app',
    'Library',
    'No agent yet? Open Examples and try Reading Journal. With an approved connection, ask Studio to save a book title, page number and note. Check the billing route before sending.',
  ],
  [
    5,
    'Search a document',
    'Library',
    'Install Document Intelligence from Examples. Select an individual file and choose local indexing. Browser apps can only use files you choose.',
  ],
  [
    9,
    'Connect Developer Pulse',
    'Connections',
    'This lesson shows Codex CLI. Work also needs a policy-approved checkout and a scoped session key. Review the Node hook and approve it in the external agent. Keep the terminal running while you work.',
  ],
]
const topics = [
  [
    'Use an app without an agent',
    'Open Examples in the Library. Choose a compatible app and Install. Allow the new tab if prompted. Bookmark the app tab to return. You can also import an SDK 2 source package when permitted.',
  ],
  [
    'Edit a draft',
    'Open an app’s menu and choose Studio. Select an element in the preview to attach it to a prompt, or edit the source directly. Preview records stay separate. Save a version before experimenting. Install to update the live app.',
  ],
  [
    'Bring an older app across',
    'Quit Work 3 first. In Settings choose Review old library. A selected import saves the original source in Recovery and opens a new draft. Private data, grants, schedules and accounts remain in the old library.',
  ],
  [
    'Understand Work access',
    'Work runs on your current PC. It does not import Desktop accounts. Review your Work policy and allowed tools in Settings and Connections. Windows shell scripts, PC Access and elevation require Desktop.',
  ],
  [
    'Stop and reconnect',
    'Closing a tab leaves your terminal and approved jobs running. Type revoke in the terminal to disconnect all browsers. Ctrl+C stops Work. Run npx artifacts-lab to reopen. Pair with the number in your browser.',
  ],
  [
    'Update from your registry',
    'Save changes and stop the server. Run npx artifacts-lab@latest. If your approved registry is offline and your npm cache is complete, use npx --offline artifacts-lab.',
  ],
]
function Course() {
  const [index, choose] = useState(0),
    [t, tick] = useState(0),
    [playing, play] = useState(false)
  const [i, title, where, detail] = demos[index],
    player = useRef(null)
  const [bookmarks, save] = useState(() =>
    JSON.parse(sessionStorage.getItem('work-guide-stars') || '[]'),
  )
  const cue = cues[i].find(([a, b]) => t >= a && t <= b)?.[2]
  useEffect(() => {
    sessionStorage.setItem('work-guide-stars', JSON.stringify(bookmarks))
  }, [bookmarks])
  return (
    <div className="workCourse">
      <div className="courseBar">
        <a href="/">Artifacts Lab · Work</a>
        <span>Guide</span>
      </div>
      <div className="courseGrid">
        <div className="courseList">
          <h2>Watch and try</h2>
          {demos.map(([id, label], k) => (
            <button
              key={id}
              aria-pressed={index === k}
              onClick={() => {
                choose(k)
                tick(0)
                play(false)
              }}
            >
              <strong>0{k + 1}</strong>
              {label}
            </button>
          ))}
          <h2>Saved in this tab</h2>
          {bookmarks.length === 0 ? (
            <p>Use Save lesson to keep a shortcut here.</p>
          ) : (
            bookmarks.map((k) => (
              <button
                key={k}
                onClick={() => {
                  choose(k)
                  tick(0)
                  play(false)
                }}
              >
                {demos[k][1]}
              </button>
            ))
          )}
        </div>
        <article>
          <h1>{title}</h1>
          <p>{detail}</p>
          <div className="workFilm" key={i}>
            <div
              className="theater"
              onClick={() => (playing ? player.current.pause() : player.current.play())}
            >
              <Scene i={i} t={t} playing={playing} />
              <div className="captions">{cue || (!t ? 'Press play to hear the walkthrough' : '')}</div>
            </div>
          </div>
          <audio
            key={i + 'audio'}
            ref={player}
            aria-label="Narrated lesson"
            src={'/' + i + '.ogg'}
            controls
            preload="metadata"
            onTimeUpdate={(e) => tick(e.currentTarget.currentTime)}
            onPlay={() => play(true)}
            onPause={() => play(false)}
          />
          <div className="courseBar">
            <button
              aria-pressed={bookmarks.includes(index)}
              onClick={() =>
                save(
                  bookmarks.includes(index)
                    ? bookmarks.filter((k) => k !== index)
                    : [...bookmarks, index],
                )
              }
            >
              {bookmarks.includes(index) ? 'Remove bookmark' : 'Save lesson'}
            </button>
            <a href={'/#' + where}>Open {where} →</a>
          </div>
          <details>
            <summary>Transcript</summary>
            <p>{cues[i].map((c) => c[2]).join(' ')}</p>
          </details>
          <h2>Working in the browser</h2>
          {topics.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </article>
      </div>
    </div>
  )
}
document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches
  ? 'dark'
  : 'light'
document.title = 'Lab Guide · Work'
createRoot(document.getElementById('app')).render(<Course />)
