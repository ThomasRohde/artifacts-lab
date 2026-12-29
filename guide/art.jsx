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
      {i === 10 ? (
        <g transform="rotate(-6 158 130)">
          <path fill={gold} d="M37 200V64q0-14 14-14h68l27 21h111q16 0 16 16v113Z"/>
          <rect x="34" y="88" width="246" height="133" rx="18" fill={paper}/>
          <rect x="51" y="104" width="86" height="101" rx="9" fill={blue}/>
          <rect x="146" y="104" width="59" height="101" rx="9" fill={green}/>
          <rect x="214" y="104" width="49" height="45" rx="9" fill={gold}/>
          <rect x="214" y="159" width="49" height="46" rx="9" fill={orange}/>
          <path fill={ink} d="M222 143l39 13v31q-1 35-39 49-36-14-38-49v-31Z"/>
          <path d="m205 185 11 11 24-27" stroke={paper} strokeWidth="9"/>
          {star(30,52,.8)}{star(250,44,.95)}{star(66,240,.55)}
        </g>
      ) : i === 9 ? (
        <g transform="rotate(-7 158 130)">
          <rect x="56" y="55" width="228" height="158" rx="24" fill={orange}/>
          <rect x="44" y="42" width="228" height="158" rx="24" fill={ink}/>
          <path d="M63 122h38l22-52 35 103 29-78 15 27h50" fill="none" stroke="#61ebbe" strokeWidth="12"/>
          <path d="M98 231h113M156 202v28" stroke={ink} strokeWidth="11"/>
          <circle cx="238" cy="196" r="36" fill={gold}/>
          <path d="m219 196 14 14 24-28" strokeWidth="8"/>
          {star(43,51)}{star(279,71,0.7)}{star(53,211,0.65)}
        </g>
      ) : i === 3 ? (
        <g>
          <path d="M50 199a112 112 0 1 1 220 0Z" fill={ink} />
          <path d="M42 190a112 112 0 1 1 220 0Z" fill={paper} />
          <path d="M61 176a92 92 0 0 1 181-28" stroke={ink} strokeWidth="29" />
          <path d="M61 176a92 92 0 0 1 91-107" stroke={green} strokeWidth="22" />
          <path d="M152 69a92 92 0 0 1 75 40" stroke={gold} strokeWidth="22" />
          <path d="M227 109a92 92 0 0 1 15 39" stroke={orange} strokeWidth="22" />
          {[0, 1, 2, 3, 4, 5, 6].map((k) => (
            <path key={k} d="M152 86v12" transform={'rotate(' + (k - 3) * 30 + ' 152 160)'} />
          ))}
          <path d="M138 148 219 84 164 169Z" fill={blue} />
          <circle cx="151" cy="158" r="16" fill={ink} />
          <circle cx="151" cy="158" r="7" fill={paper} />
          <rect x="83" y="188" width="139" height="43" rx="8" fill={blue} />
          <path d="M105 209h33m16 0h17m15 0h14" stroke={paper} strokeWidth="6" />
          {star(44, 55)}
          {star(278, 84, 0.85)}
          {star(248, 227, 0.8)}
        </g>
      ) : i === 4 ? (
        <g>
          <g transform="rotate(-8,153,132)">
            <rect x="65" y="70" width="202" height="166" fill={ink} rx="12" />
            <rect x="54" y="59" width="202" height="166" fill={paper} rx="12" />
            <path d="M54 102V69q0-10 10-10h182q10 0 10 10v33Z" fill={orange} />
            {[82, 131, 180, 229].map((x) => (
              <rect key={x} x={x} y="41" width="12" height="36" rx="6" fill={blue} />
            ))}
            <circle cx="121" cy="162" r="28" fill={gold} />
            {Array.from({ length: 8 }, (_, k) => (
              <path key={k} d="M121 126v-6" transform={'rotate(' + k * 45 + ' 121 162)'} />
            ))}
            <path d="M174 139h60m-60 22h49m-49 22h56" strokeWidth="5" />
          </g>
          {star(44, 42)}
          {star(281, 106)}
          {star(127, 247, 0.7)}
        </g>
      ) : i === 5 ? (
        <g>
          <g transform="rotate(-10,138,130)">
            <path d="M78 40H200l38 40v156H78Z" fill={ink} />
            <path d="M68 29H190l38 40v156H68Z" fill={paper} />
            <path d="M190 29v40h38" fill={gold} />
            <path d="M89 69h72m-72 26h115m-115 20h82m-82 20h103" strokeWidth="5" />
            <path d="M86 162h107v21H86Z" fill={green} />
          </g>
          <g transform="rotate(-42 202 142)">
            <rect x="192" y="185" width="25" height="80" fill={orange} rx="11" />
            <circle cx="204" cy="141" r="61" fill={blue} />
            <circle cx="204" cy="141" r="47" fill="#dcfffc" />
            <path d="M178 130h50m-50 22h27" strokeWidth="6" transform="rotate(32 204 141)" />
          </g>
          {star(40, 102)}
          {star(259, 42)}
          {star(153, 240, 0.7)}
        </g>
      ) : i === 6 ? (
        <g>
          <g transform="rotate(-5 155 140)">
            <rect x="49" y="58" width="230" height="174" rx="18" fill={ink} />
            <rect x="40" y="49" width="230" height="174" rx="18" fill={paper} />
            <rect x="57" y="68" width="76" height="58" fill={gold} rx="10" />
            <rect x="148" y="68" width="106" height="58" fill={green} rx="10" />
            <rect x="57" y="140" width="197" height="63" rx="10" fill={blue} />
            <path d="M76 171h22l22-18 25 36 29-20 19 6 39-22" stroke={paper} strokeWidth="5" />
            <path d="M171 86h60m-60 20h32" strokeWidth="6" />
            <circle cx="95" cy="97" r="16" fill={orange} />
          </g>
          {star(93, 34)}
          {star(277, 60, 0.75)}
          {star(231, 233)}
        </g>
      ) : i === 7 ? (
        <g>
          <g transform="rotate(-12 158 130)">
            <rect x="66" y="75" width="186" height="156" rx="19" fill={ink} />
            <rect x="57" y="66" width="186" height="156" rx="19" fill={blue} />
            <path d="M57 94h186v27H57Z" fill={paper} />
            <path d="M81 148h82m-82 25h36" stroke={paper} strokeWidth="6" />
            <path d="M178 11q6 51 58 57-52 6-58 57-6-51-58-57 52-6 58-57Z" fill={gold} />
          </g>
          <circle cx="219" cy="186" r="57" fill={gold} />
          <circle cx="216" cy="183" r="45" fill={paper} />
          <path
            d="M217 147v72m15-58h-22q-24 0-13 17 4 5 19 5 29 0 19 18-3 6-15 6h-24"
            stroke={ink}
            strokeWidth="6"
          />
          {star(53, 42)}
          {star(274, 107)}
          {star(60, 225, 0.7)}
        </g>
      ) : i === 8 ? (
        <g>
          <g transform="translate(-13 39)">
            {book(68, 131, blue)}
            {book(53, 90, green)}
          </g>
          <path d="M135 152V95H99l68-69 69 69h-37v57Z" fill={ink} />
          <path d="M127 144V87H91l68-69 69 69h-37v57Z" fill={orange} />
          <path d="M142 90v34" stroke={paper} strokeWidth="6" />
          {star(43, 79)}
          {star(265, 57)}
          {star(251, 222, 0.8)}
        </g>
      ) : i === 0 ? (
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
