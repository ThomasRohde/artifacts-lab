import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { I, Brand, Plate } from './art'
import { Scene } from './scene'
import { lessons, topics } from './content'
import cues from './lessons.json'
import start from './0.ogg'
import edit from './1.ogg'
import access from './2.ogg'
import quota from './3.ogg'
import morning from './4.ogg'
import searchDoc from './5.ogg'
import dashboard from './6.ogg'
import billing from './7.ogg'
import upgrade from './8.ogg'
import pulse from './9.ogg'
import pc from './10.ogg'
import './styles.css'
import './course.css'
const tracks = [start, edit, access, quota, morning, searchDoc, dashboard, billing, upgrade, pulse, pc]
const params = new URLSearchParams(location.search)
const profile = params.get('profile') === 'Work' ? 'Work' : 'Personal'
document.title = 'Lab Guide · ' + profile
document.documentElement.dataset.theme = params.get('theme') === 'dark' ? 'dark' : 'light'
const storageKey = 'guide.v1.' + profile
const fmt = (t) => '0:' + String(Math.floor(t)).padStart(2, '0')
const paths = ['Start', 'Use apps', 'Connect', 'PC tools']
const help = [0, 4, 15, 21, 23, 24, 25, 27, 28, topics.findIndex(t=>t[1]==='How do I connect a repository?'), topics.findIndex(t=>t[1]==='How do I review a Windows operation?')]
const match = (q, t) =>
  q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => t.toLowerCase().includes(word))
const groups = ['All topics', ...new Set(topics.map((x) => x[0]))]
const example = { index: 0, done: [], stars: [], cc: true, rate: 1, mute: false, point: 0 }
function Btn({ name, icon, hit, active = false, size = 19, styleName = '' }) {
  return (
    <button
      title={name}
      aria-label={name}
      className={'tool ' + styleName + (active ? ' on' : '')}
      onClick={hit}
    >
      <I n={icon} s={size} fill={active && icon === 'save'} />
    </button>
  )
}
function Practice({ i, done, finish, next }) {
  const l = lessons[i]
  const [choice, choose] = useState(done ? l.correct : -1)
  const [step, advance] = useState(0),
    [tip, hint] = useState(''),
    [page, setPage] = useState('')
  const correct = choice === l.correct
  const trial = l.trial?.[step - 1]
  const exercise = trial && [trial[2], trial[3]]
  if (exercise && (i + step) % 2) exercise.reverse()
  const task = (s, msg = '') => {
    advance(s)
    hint(msg)
  }
  const win = () => {
    task(3)
    finish()
  }
  return (
    <div className="practice">
      {step === 0 ? (
        <>
          <h2>{l.q}</h2>
          <div className="answers">
            {l.answers.map(([a, b], k) => (
              <button
                key={k}
                className={choice === k ? (correct ? 'right' : 'wrong') : ''}
                onClick={() => choose(k)}
              >
                <i>{choice === k && correct ? <I n="tick" s={15} /> : String.fromCharCode(65 + k)}</i>
                {a}
              </button>
            ))}
          </div>
          {choice >= 0 && <p role="status">{l.answers[choice][1]}</p>}
          {correct && (
            <button className="act" onClick={() => task(1)}>
              Try it here <I n="next" />
            </button>
          )}
        </>
      ) : step === 3 ? (
        <div className="passed">
          <I n="tick" s={24} />
          <div>
            <h2>
              {[
                'Page 42 was waiting for you.',
                'The page number is easier to read.',
                'The journal will ask next time.',
              ][i] ?? l.success[0]}
            </h2>
            <div className="resultDemo">
              {l.success ? (
                l.success[1]
              ) : i === 2 ? (
                'Copy text · Ask first'
              ) : (
                <>
                  Far Shore · Page <b>{i === 0 ? page : 42}</b> of 218
                </>
              )}
            </div>
            <p>Practice complete. Your other apps haven’t changed.</p>
            <button className="act" onClick={next}>
              {i === lessons.length - 1 ? 'Explore the handbook' : 'Next lesson'} <I n="next" />
            </button>
            <button
              className="link"
              onClick={() => {
                choose(-1)
                task(0)
                setPage('')
              }}
            >
              Try again
            </button>
          </div>
        </div>
      ) : (
        <>
          <small>Practice in a simulation</small>
          {trial ? (
            <>
              <h2>{trial[0]}</h2>
              <div className="task example-task">
                <b>{trial[1]}</b>
                {exercise.map((item) => (
                  <button
                    key={item}
                    className="choice"
                    onClick={() => (item !== trial[2] ? hint(trial[4]) : step === 1 ? task(2) : win())}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </>
          ) : i === 0 ? (
            <>
              <h2>{step === 1 ? 'Save your place at page 42.' : 'Reopen your book to check it.'}</h2>
              {step === 1 ? (
                <div className="task">
                  <b>Far Shore</b>
                  <label>
                    Page{' '}
                    <input
                      type="number"
                      aria-label="Page number"
                      value={page}
                      onChange={(e) => setPage(e.target.value)}
                    />
                  </label>
                  <button
                    className="act"
                    onClick={() =>
                      Number(page) === 42 ? task(2) : hint('Enter 42 in the page field, then save.')
                    }
                  >
                    Save
                  </button>
                </div>
              ) : (
                <button className="act" onClick={win}>
                  <I n="book" /> Far Shore <I n="chev" />
                </button>
              )}
            </>
          ) : i === 1 ? (
            <>
              <h2>
                {step === 1
                  ? 'Select the page number in this example.'
                  : 'Choose an edit that preserves the layout.'}
              </h2>
              {step === 1 ? (
                <div className="task">
                  <b>Far Shore</b> Page{' '}
                  <button className="selectNum" onClick={() => task(2)}>
                    42
                  </button>{' '}
                  of 218
                </div>
              ) : (
                <div className="task">
                  <button className="act" onClick={win}>
                    Enlarge 42 only
                  </button>
                  <button
                    className="link"
                    onClick={() => hint('A redesign would affect the rest of the journal.')}
                  >
                    Redesign this screen
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <h2>
                {step === 1
                  ? 'Find the saved approval in the Lab menu.'
                  : 'Remove permission for future writes.'}
              </h2>
              <div className="task">
                {step === 1 ? (
                  <>
                    <button
                      className="link"
                      onClick={() => hint('Look in Permissions for saved decisions.')}
                    >
                      Settings
                    </button>
                    <button className="act" onClick={() => task(2)}>
                      Permissions
                    </button>
                  </>
                ) : (
                  <>
                    <span>Copy text</span>
                    <button className="act" onClick={win}>
                      Revoke
                    </button>
                  </>
                )}
              </div>
            </>
          )}
          <p role="status">{tip}</p>
        </>
      )}
    </div>
  )
}
function App() {
  const [s, set] = useState(example),
    [ready, loaded] = useState(false),
    [error, fail] = useState('')
  const [view, change] = useState('Lessons'),
    [tab, show] = useState('Practice'),
    [group, filter] = useState(groups[0]),
    [q, find] = useState(''),
    [opened, open] = useState(-1)
  const [t, time] = useState(0),
    [playing, run] = useState(false),
    [wide, expand] = useState(false),
    [soundError, bad] = useState(false)
  const a = useRef(null),
    state = useRef(example),
    search = useRef(null),
    wrap = useRef(null),
    last = useRef(0),
    queue = useRef(Promise.resolve())
  const i = s.index,
    l = lessons[i],
    lines = cues[i],
    end = t >= 24.47,
    segment = lines.filter((x) => t >= x[0] - 0.25).length - 1
  const persist = (data) => {
    const value = { ...state.current, ...data }
    state.current = value
    queue.current = queue.current
      .then(() => localStorage.setItem(storageKey, JSON.stringify(value)))
      .catch(() => fail('Progress could not be saved on this device.'))
  }
  const patch = (data) => {
    persist(data)
    set(state.current)
  }
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const v = JSON.parse(localStorage.getItem(storageKey) || 'null')
        if (
          alive &&
          v &&
          Number.isInteger(v.index) &&
          lessons[v.index] &&
          Array.isArray(v.done) &&
          Array.isArray(v.stars)
        ) {
          const value = {
            ...example,
            ...v,
            done: [...new Set(v.done.filter((n) => Number.isInteger(n) && lessons[n]))],
            stars: [...new Set(v.stars.filter((n) => Number.isInteger(n) && topics[n]))],
            point: Number(v.point) >= 0 && v.point < 24.47 ? Number(v.point) : 0,
            rate: [0.75, 1, 1.25, 1.5].includes(v.rate) ? v.rate : 1,
          }
          set(value)
          state.current = value
          time(value.point)
        }
      } catch {
        fail('This session is available without saved progress.')
      } finally {
        if (alive) loaded(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [])
  const stop = () => {
    if (a.current) {
      a.current.pause()
      persist({ point: a.current.ended ? 0 : a.current.currentTime })
    }
  }
  const scroll = () => {
    wrap.current?.scrollTo(0, 0)
  }
  const go = (name) => {
    stop()
    change(name)
    find('')
    open(-1)
    filter(groups[0])
    expand(false)
    scroll()
  }
  const select = (n) => {
    go('Lessons')
    show('Practice')
    bad(false)
    run(false)
    time(0)
    if (a.current) a.current.currentTime = 0
    last.current = 0
    patch({ index: n, point: 0 })
  }
  const star = (n) =>
    patch({ stars: s.stars.includes(n) ? s.stars.filter((k) => k !== n) : [...s.stars, n] })
  const play = (start = null) => {
    const audio = a.current
    if (!audio) return
    if (start !== null) audio.closest('.cinema')?.scrollIntoView({ block: 'nearest' })
    if (start !== null || audio.ended) {
      audio.currentTime = start ?? 0
      time(audio.currentTime)
    }
    audio.playbackRate = s.rate
    audio
      .play()
      .then(() => bad(false))
      .catch((e) => {
        if (e.name !== 'AbortError') bad(true)
      })
  }
  const toggle = () => (playing ? stop() : play(end ? 0 : null))
  const jump = (n) => {
    if (!a.current) return
    const pos = Math.max(0, Math.min(24.5, n))
    a.current.currentTime = pos
    time(pos)
    persist({ point: pos })
  }
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        expand(false)
        search.current?.focus()
        search.current?.select()
        return
      }
      if (e.key === 'Escape') {
        if (wide) expand(false)
        else if (q) {
          find('')
          search.current?.blur()
        } else open(-1)
        return
      }
      if (view !== 'Lessons' || q || e.target.closest('button,input,textarea,select')) return
      if (e.code === 'Space') {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') jump(t + (e.key === 'ArrowRight' ? 5 : -5))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const bookmark = (n) => (
    <Btn
      name={s.stars.includes(n) ? 'Remove bookmark' : 'Bookmark topic'}
      icon="save"
      active={s.stars.includes(n)}
      hit={() => star(n)}
    />
  )
  const filtered = topics
    .map((item, k) => ({ item, k }))
    .filter(({ item, k }) =>
      q.trim()
        ? q
            .toLowerCase()
            .trim()
            .split(/\s+/)
            .every((word) => item.join(' ').toLowerCase().includes(word))
        : view === 'Bookmarks'
          ? s.stars.includes(k)
          : group === groups[0] || group === item[0],
    )
  const matched = lessons.flatMap((lesson, n) =>
    q.trim() &&
    match(
      q,
      [
        lesson.title,
        lesson.tag,
        lesson.short,
        lesson.desc,
        ...lesson.steps.flat(),
        ...cues[n].map((line) => line[2]),
      ].join(' '),
    )
      ? [n]
      : [],
  )
  const reading = !!q.trim() || view !== 'Lessons'
  return (
    <div className={'guide' + (wide ? ' wide' : '')} ref={wrap}>
      <header className="mast">
        <div className="bar">
          <button className="brand" onClick={() => go('Lessons')}>
            <Brand />
            Lab Guide
          </button>
          <nav>
            {['Lessons', 'Handbook', 'Bookmarks'].map((name, k) => (
              <button
                key={k}
                className={view === name && !q.trim() ? 'active' : ''}
                onClick={() => go(name)}
              >
                <I n={['play', 'book', 'save'][k]} s={16} />
                {name}
                {k === 2 && !!s.stars.length && <small>{s.stars.length}</small>}
              </button>
            ))}
          </nav>
          <label className="finder">
            <I n="search" s={17} />
            <input
              ref={search}
              aria-label="Search help"
              placeholder="Search help"
              value={q}
              onChange={(e) => {
                stop()
                find(e.target.value)
                open(-1)
                scroll()
              }}
            />
            {q ? <Btn icon="x" name="Clear search" hit={() => find('')} /> : <kbd>Ctrl K</kbd>}
          </label>
        </div>
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {!ready ? (
          <h1>Lab Guide</h1>
        ) : reading ? (
          <div className="hand">
            <h1>{q.trim() ? 'Search results' : view}</h1>
            {!q && view === 'Handbook' && (
              <div className="filters">
                {groups.map((g) => (
                  <button
                    key={g}
                    className={g === group ? 'chosen' : ''}
                    onClick={() => {
                      filter(g)
                      open(-1)
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}
            {matched.map((n) => (
              <button className="lessonResult" key={n} onClick={() => select(n)}>
                <I n="play" s={14} />
                Lesson · {lessons[n].title}
              </button>
            ))}
            {filtered.map(({ item: [cat, name, p1, p2, words, lesson], k }) => (
              <article key={k}>
                <div className="topic">
                  <button aria-expanded={opened === k} onClick={() => open(opened === k ? -1 : k)}>
                    <I n={opened === k ? 'down' : 'chev'} />
                    <span>{name}</span>
                    <small>{cat}</small>
                  </button>
                  {bookmark(k)}
                </div>
                {opened === k && (
                  <div className="article">
                    <p>{p1}</p>
                    <p>{p2}</p>
                    {lesson != null && (
                      <button className="link" onClick={() => select(lesson)}>
                        <I n="play" s={13} /> Watch the lesson
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
            {!filtered.length && !matched.length && (
              <div className="empty">
                <I n={q ? 'search' : 'save'} s={30} />
                <h2>{q ? 'No matching topics' : 'Keep useful answers here'}</h2>
                <p>
                  {q
                    ? 'Try “preview”, “quota” or “backup”.'
                    : 'Use the bookmark beside any handbook question to save it here.'}
                </p>
                <button className="act" onClick={() => go('Handbook')}>
                  Open handbook
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className={'course tone' + i}>
              <section className="cinema">
                <div className="movie">
                  <audio
                    key={i}
                    ref={a}
                    preload="auto"
                    muted={s.mute}
                    src={tracks[i]}
                    onLoadedMetadata={(e) => {
                      e.currentTarget.currentTime = state.current.point
                      e.currentTarget.playbackRate = state.current.rate
                    }}
                    onTimeUpdate={(e) => {
                      const el = e.currentTarget,
                        n = el.currentTime
                      time(n)
                      if (!el.paused && Math.abs(n - last.current) > 1.5) {
                        persist({ point: n })
                        last.current = n
                      }
                    }}
                    onPlay={() => run(true)}
                    onPause={() => run(false)}
                    onEnded={() => {
                      time(24.5)
                      persist({ point: 0 })
                    }}
                    onError={() => bad(true)}
                  />
                  {!playing && (t === 0 || end) ? (
                    <div className="poster">
                      <div>
                        <div className="eyebrow">
                          <span />
                          Lesson {i + 1} of {lessons.length}
                        </div>
                        <h1>{l.title}</h1>
                        <p>{l.desc}</p>
                        <button className="watch" onClick={() => play(0)}>
                          <I n={end ? 'redo' : 'play'} s={17} />
                          {end ? 'Replay demo' : 'Play demo'}
                        </button>
                      </div>
                      <Plate i={i} />
                    </div>
                  ) : (
                    <div className="theater" onClick={toggle}>
                      <h1 className="sr">{l.title}</h1>
                      <Scene i={i} t={t} playing={playing} />
                      {s.cc && <div className="captions">{lines[Math.max(0, segment)][2]}</div>}
                    </div>
                  )}
                </div>
                <div className="transport">
                  {s.mute && (
                    <button className="unmute" onClick={() => patch({ mute: false })}>
                      Unmute
                    </button>
                  )}
                  <Btn
                    name={playing ? 'Pause' : end ? 'Replay' : 'Play'}
                    icon={playing ? 'pause' : end ? 'redo' : 'play'}
                    hit={toggle}
                  />
                  <span>{fmt(t)}</span>
                  <input
                    aria-label="Demo position"
                    type="range"
                    min="0"
                    max="24.5"
                    step=".05"
                    value={t}
                    onChange={(e) => jump(+e.target.value)}
                    style={{ '--pct': (t / 24.5) * 100 + '%' }}
                  />
                  <span>0:24</span>
                  <Btn
                    name={s.mute ? 'Unmute' : 'Mute'}
                    icon={s.mute ? 'mute' : 'audio'}
                    hit={() => patch({ mute: !s.mute })}
                  />
                  <button
                    className="tool speed"
                    title="Playback speed"
                    onClick={() => {
                      const rate = s.rate === 1.5 ? 0.75 : s.rate + 0.25
                      a.current.playbackRate = rate
                      patch({ rate })
                    }}
                  >
                    {s.rate}×
                  </button>
                  <button
                    title="Captions"
                    aria-label="Captions"
                    aria-pressed={s.cc}
                    className={'cc ' + (s.cc ? 'enabled' : '')}
                    onClick={() => patch({ cc: !s.cc })}
                  >
                    CC
                  </button>
                  <Btn
                    name={wide ? 'Exit focus view' : 'Focus view'}
                    icon={wide ? 'x' : 'expand'}
                    hit={() => expand(!wide)}
                  />
                </div>
              </section>
              <aside className="playlist">
                <div className="playlistTop">
                  <h2>Lessons</h2>
                  <span>
                    {s.done.length}/{lessons.length}
                  </span>
                </div>
                <div className="rail">
                  {lessons.map((l, n) => (
                    <span key={n} className={s.done.includes(n) ? 'finished' : ''} />
                  ))}
                </div>
                <div className="courseSections" role="group" aria-label="Lesson groups">
                  {paths.map((path, n) => (
                    <button
                      key={path}
                      aria-pressed={Math.floor(i / 3) === n}
                      onClick={() => {
                        if (Math.floor(i / 3) !== n)
                          select(
                            [0, 1, 2].map((j) => n * 3 + j).find((j) => j < lessons.length && !s.done.includes(j)) ?? n * 3,
                          )
                      }}
                    >
                      {path}
                    </button>
                  ))}
                </div>
                <div className="lessonList">
                  {lessons.map(
                    (v, n) =>
                      Math.floor(n / 3) === Math.floor(i / 3) && (
                        <button
                          key={n}
                          aria-current={n === i ? 'step' : undefined}
                          className={'lesson tone' + n}
                          onClick={() => (n === i ? toggle() : select(n))}
                        >
                          <div className="thumb">
                            <Plate i={n} small />
                          </div>
                          <div>
                            <b>{v.short}</b>
                            <small>
                              {s.done.includes(n)
                                ? 'Completed'
                                : n === i && playing
                                  ? 'Playing'
                                  : v.tag + ' · 0:24'}
                            </small>
                          </div>
                          {s.done.includes(n) ? (
                            <I n="tick" s={17} />
                          ) : n === i ? (
                            <I n={playing ? 'pause' : 'play'} s={14} />
                          ) : (
                            <I n="chev" s={16} />
                          )}
                        </button>
                      ),
                  )}
                </div>
                <button
                  className="reference"
                  onClick={() => {
                    go('Handbook')
                    filter(topics[help[i]][0])
                    open(help[i])
                  }}
                >
                  <I n="book" /> Related help <I n="next" s={16} />
                </button>
              </aside>
            </div>
            {soundError && (
              <p role="alert">Audio couldn’t play here. Open Transcript for the complete lesson.</p>
            )}
            <div className="lower">
              <div className="tabs">
                {['Practice', 'Steps', 'Transcript'].map((v, n) => (
                  <button key={v} className={tab === v ? 'active' : ''} onClick={() => show(v)}>
                    {v}
                    {!n && s.done.includes(i) && <I n="tick" s={16} />}
                  </button>
                ))}
                <small>{tab === 'Practice' ? 'Interactive simulation' : 'Lab Guide · Offline'}</small>
              </div>
              {tab === 'Practice' ? (
                <Practice
                  key={i}
                  i={i}
                  done={s.done.includes(i)}
                  finish={() => patch({ done: [...new Set([...s.done, i])] })}
                  next={() => (i === lessons.length - 1 ? go('Handbook') : select(i + 1))}
                />
              ) : tab === 'Steps' ? (
                <div className="steps">
                  {l.steps.map(([title, p], k) => (
                    <div key={k}>
                      <button title="Play from here" onClick={() => play(lines[k][0])}>
                        {k + 1}
                      </button>
                      <div>
                        <h2>{title}</h2>
                        <p>{p}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="script">
                  {lines.map(([at, , str], k) => (
                    <button key={k} className={segment === k ? 'now' : ''} onClick={() => play(at)}>
                      <b>{fmt(at)}</b>
                      {str}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
        <footer>
          Artifacts Lab {APP_VERSION} · {profile} <span>Offline guide · AI narration</span>
        </footer>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
