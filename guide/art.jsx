const paths = {
  play: 'M6 4v16l14-8Z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M4 12h16m-7-7 7 7-7 7',
  book: 'M12 6Q6 2 2 5v14q4-3 10 1 6-4 10-1V5q-5-3-10 1v14',
  save: 'M6 3h12v18l-6-4-6 4z',
  tick: 'm4 12 5 5 11-11',
  x: 'M5 5l14 14M5 19 19 5',
  audio: 'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 5q6 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
  redo: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  chev: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  copy: 'M9 9h11v12H9zM5 15H4V3h11v2',
  expand: 'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6',
  target: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  layers: 'm2 8 10-5 10 5-10 5Z M2 12l10 5 10-5M2 16l10 5 10-5',
  arrow: 'M12 20V4m-7 7 7-7 7 7',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18M9 9a3 3 0 1 1 4 3l-1 1v1m0 3v.1',
}
export function I({ n, s = 19, fill = false }) {
  return (
    <svg
      aria-hidden="true"
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill={fill || ['play', 'pause'].includes(n) ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[n]} />
    </svg>
  )
}
export function Brand() {
  return (
    <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true">
      <path fill="#2750ed" d="M1 8Q10 6 17 12v21Q10 27 1 29zm34 0q-9-2-16 4v21q7-6 16-4z" />
      <path fill="#789dff" d="M6 3q7 1 11 7Q11 6 6 6zm24 0q-7 1-11 7 6-4 11-4z" />
      <path fill="#ffb629" d="M24 12l6-1v11l-3-2-3 3z" />
    </svg>
  )
}
export function Plate({ i, small = false }) {
  const ink = '#152640',
    paper = '#fffdf2',
    blue = '#3665fa',
    orange = '#ff723d',
    gold = '#ffbb32',
    green = '#38b797'
  const star = (x, y, k = 1) => (
    <path
      transform={'translate(' + x + ' ' + y + ') scale(' + k + ')'}
      fill={paper}
      d="M0-15Q2-2 13 0 2 2 0 15-2 2-13 0-2-2 0-15Z"
    />
  )
  const book = (x, y, col) => (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <path fill={col} d="M5 6 131-25l78 36v29l-133 34L1 39Q-13 32-9 17-7 9 5 6Z" />
      <path fill={paper} d="m76 48 129-33q-7 12 0 21L76 69Q65 60 76 48Z" />
      <path strokeWidth="1.4" d="m85 53 89-23m-55 22 75-19m-109 29 24-6" fill="none" />
      <path fill={col} d="M3 7l126-32 84 36-135 35Q69 61 79 74L0 39Q-17 26-4 11Z" />
      <path fill="none" d="M1 8l77 38M10 15Q0 24 8 37m8-18Q6 27 14 40m50 0q-9 10-2 22" />
      <path d="m22 28 26 12" stroke={paper} strokeWidth="5" />
    </g>
  )
  return (
    <svg
      viewBox={small ? '14 15 280 250' : '0 0 320 280'}
      aria-hidden="true"
      className="plate"
      stroke={ink}
      strokeWidth={small ? 5 : 3.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <ellipse cx="164" cy="241" rx="120" ry="15" fill={ink} stroke="none" opacity=".13" />
      {i === 0 ? (
        <g>
          <path
            d="M71 160Q40 108 54 46m3 55Q17 97 25 58q21 0 32 43Zm4 20Q72 74 94 78q9 31-33 43ZM54 75Q31 54 48 25q26 10 6 50Z"
            fill={green}
          />
          {book(59, 175, blue)}
          {book(43, 137, orange)}
          {book(55, 102, gold)}
          <path d="m155 150 26-7v56l-13-7-13 13z" fill={blue} />
          <path d="m76 101 105-26 60 26-106 28z" fill={paper} />
          <path d="m108 104 66-17m-53 22 66-17m-54 22 66-17" strokeWidth="2" />
          <g transform="rotate(32 204 75)">
            <path d="M191 13q0-12 12-12h5q12 0 12 12v106l-14 32-15-32Z" fill={orange} />
            <path d="M191 22h29v11h-29Z" fill={paper} />
            <path d="M191 33h29v85l-7-5-8 5-7-5-7 5Z" fill={blue} />
            <path d="m191 118 7-5 7 5 8-5 7 5-14 33Z" fill={paper} />
            <path d="m200 139 6 12 5-12Z" fill={ink} />
            <path d="M199 34v76m13-76v76" strokeWidth="2" />
          </g>
          {star(136, 47)}
          {star(284, 146, 0.8)}
          {star(38, 208, 0.64)}
        </g>
      ) : i === 1 ? (
        <g>
          <g transform="rotate(-9 156 130)">
            <rect x="45" y="46" width="207" height="157" rx="15" fill={ink} />
            <rect x="37" y="38" width="207" height="157" rx="15" fill={paper} />
            <path fill={green} d="M37 74V53q0-15 15-15h177q15 0 15 15v21Z" />
            {[54, 69, 84].map((x) => (
              <circle key={x} cx={x} cy="56" r="3" fill={ink} />
            ))}
            <rect x="68" y="97" width="112" height="74" strokeDasharray="5 6" stroke={blue} />
            <text
              x="84"
              y="154"
              fill={blue}
              stroke="none"
              fontFamily="Georgia"
              fontWeight="bold"
              fontSize="65"
            >
              42
            </text>
            {[68, 180].map((x) =>
              [97, 171].map((y) => (
                <rect
                  key={x + y}
                  x={x - 5}
                  y={y - 5}
                  width="10"
                  height="10"
                  fill={paper}
                  stroke={blue}
                />
              )),
            )}
          </g>
          <path d="m166 134 114 44-44 13 34 41-24 18-34-41-22 35Z" fill={ink} />
          <path d="m161 128 114 44-44 13 34 41-24 18-34-41-22 35Z" fill={gold} />
          {star(270, 78)}
          {star(60, 225, 0.8)}
        </g>
      ) : (
        <g>
          <path fill={ink} d="M165 33q-38 30-92 32 0 140 92 185 92-45 92-185-54-2-92-32Z" />
          <path fill={blue} d="M156 26Q118 56 64 58q0 140 92 185 92-45 92-185-54-2-92-32Z" />
          <path fill="#b9c9ff" d="M156 49q-41 24-71 26 3 101 71 145 68-44 71-145-30-2-71-26Z" />
          <circle cx="156" cy="128" r="49" fill={paper} />
          <path d="m128 129 19 18 38-42" stroke={green} strokeWidth="14" />
          {star(44, 154)}
          {star(263, 35)}
          {star(249, 202, 0.75)}
        </g>
      )}
    </svg>
  )
}
