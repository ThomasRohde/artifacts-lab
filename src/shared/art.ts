import type { Manifest } from './project'
const colors = {
  ocean: ['#8adfff', '#076196', '#00306c'],
  cobalt: ['#75adff', '#224edf', '#102779'],
  pine: ['#73d3ad', '#116b59', '#053733'],
  coral: ['#ffa173', '#eb493b', '#97202c'],
  plum: ['#c49bff', '#7043c7', '#34247a'],
  charcoal: ['#69718b', '#27293a', '#141521'],
  copper: ['#facc98', '#ba5928', '#70291b'],
  rose: ['#ffafce', '#c83679', '#7c135c'],
  gold: ['#ffe587', '#ee9406', '#8c4705'],
  sky: ['#8ae8ed', '#1789af', '#22529e'],
}
const strokes = (d: string, w = 5) =>
  `<path d="${d}" fill="none" stroke="white" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const bars = (hs: number[]) =>
  hs
    .map(
      (h, i) =>
        `<rect rx="3.5" x="${13 + i * 11}" y="${50 - h / 2}" width="7" height="${h}" fill="hsl(${161 + i * 13},95%,73%)"/>`,
    )
    .join('')
const shapes: Record<Manifest['icon'], string> = {
  wave: '<circle cx="69" cy="32" r="15" fill="#fff6bb"/><path fill="#d2fbff" d="M0 64Q28 25 58 47T105 40V100H0"/><path fill="#148fe5" d="M0 53Q25 37 52 54T105 41V100H0"/><path fill="#0447b6" d="M0 80Q43 48 68 64T110 58V100H0"/><path fill="#092877" d="M0 93Q34 73 66 79T110 61V100H0"/>',
  timer:
    '<circle cx="50" cy="53" r="30" fill="url(#shadow)" stroke="white" stroke-width="6" stroke-dasharray="165 24" transform="rotate(-67 50 53)"/>' +
    strokes('M50 34v20l15 8M44 11h12', 6),
  notebook:
    '<rect x="22" y="16" width="56" height="73" rx="6" fill="url(#shadow)"/><rect x="22" y="13" width="56" height="70" rx="6" fill="#fff7d9"/><path d="M32 13v70M67 13v70" stroke="#bb9e56" stroke-width="2"/><path d="M41 59Q36 39 61 33Q59 56 41 59" fill="#208362"/><path d="M39 64l15-22" stroke="#165941" stroke-width="2"/>',
  planet:
    '<circle cx="22" cy="21" r="2"/><circle cx="75" cy="78" r="2"/><circle cx="50" cy="50" r="27" fill="url(#planet)"/><ellipse cx="50" cy="50" rx="45" ry="12" transform="rotate(-30 50 50)" stroke="#ffdfbc" stroke-width="4" fill="none"/><path d="M23 50a27 27 0 0154 0z" fill="url(#planet)" transform="rotate(-30 50 50)"/>',
  palette:
    '<circle cx="50" cy="36" r="22" fill="#ffb5a2"/><circle cx="36" cy="60" r="22" fill="#fff3c8"/><circle cx="64" cy="60" r="22" fill="#bfacff"/>',
  audio: bars([20, 40, 67, 36, 53, 28, 12]),
  peak: '<circle cx="63" cy="32" r="17" fill="#fff5c3"/><path fill="url(#shadow)" d="M0 78 35 25 61 65 78 42 100 80V100H0"/><path d="M20 48 35 25 50 48 37 41 32 48 29 43Z"/><path fill="#17283c" opacity=".8" d="M0 60 50 79 100 48V100H0"/>',
  calendar:
    '<rect x="17" y="21" width="66" height="60" rx="8"/><path d="M17 37h66M31 49h4m12 0h5m12 0h4M31 64h4m12 0h5" stroke="url(#sky)" stroke-width="6"/><circle cx="67" cy="65" r="6" fill="#f69747"/>' +
    strokes('M32 16v9m36-9v9', 6),
  lens: '<circle cx="50" cy="50" r="37" fill="#191c22" stroke="#ccc" stroke-width="2"/><circle cx="50" cy="50" r="27" fill="#293150" stroke="#676875" stroke-width="3"/><circle cx="50" cy="50" r="18" fill="#0b1023"/><circle cx="42" cy="40" r="8" fill="#8deafa"/><circle cx="60" cy="60" r="6" fill="#9357dc"/>',
  bars: strokes('M23 70V55M41 70V43M59 70V49M77 70V24', 10),
  plane: '<path d="M13 44 87 15 62 85 45 60 74 28 37 54Z"/>',
  layers:
    '<path fill="url(#shadow)" d="M10 65 50 45 90 65 50 86Z"/><path fill="#fff" opacity=".68" d="M10 50 50 30 90 50 50 71Z"/><path d="M10 35 50 15 90 35 50 56Z"/>',
  compass:
    '<circle cx="50" cy="50" r="33" fill="url(#shadow)" stroke="#fef8df" stroke-width="4"/><path d="M75 26 58 58 42 42Z" fill="#ff866b"/><path d="M25 74 58 58 42 42Z"/><circle cx="50" cy="50" r="6"/>',
  leaf: '<path d="M28 75Q3 32 78 19Q86 82 28 75" fill="#eaffc6"/><path d="M18 86 65 36" stroke="url(#sky)" stroke-width="4"/>',
  spark:
    '<path d="M44 10Q44 48 9 52Q44 52 44 90Q49 52 81 52Q44 48 44 10M77 8Q77 24 61 25Q77 26 77 42Q79 25 94 25Q78 24 77 8"/>',
  sun:
    '<circle cx="50" cy="50" r="22" fill="#fff1b1"/>' +
    strokes('M50 10v8M50 82v8M10 50h8m64 0h8M23 23l5 5m44 44 5 5M23 77l5-5m44-44 5-5'),
  pencil:
    '<path fill="#ffe18b" d="M30 54 67 17Q73 11 80 20Q89 27 83 33L46 70 21 79Z"/><path d="M30 54 46 70 21 79ZM57 27 64 20 80 36 73 43Z"/>',
  pulse:
    '<path fill="url(#shadow)" d="M12 52h18l12-27 17 51 9-24h20v48H12Z"/>' +
    strokes('M12 52h18l12-27 17 51 9-24h20', 6),
  coffee:
    '<path d="M17 41h54v18a27 23 0 01-54 0z"/>' +
    strokes('M71 45Q96 44 79 65H67M31 28l-3-8m18 8-3-14m18 14-3-8', 5),
  book: '<path d="M15 22Q42 22 48 32V80Q35 72 15 72ZM85 22Q58 22 52 32V80Q65 72 85 72Z"/><path fill="#f6a33f" d="M66 22h10v32l-5-5-5 5Z"/>',
  bolt: '<path d="M56 10 20 57H46L40 91 82 39H54Z" fill="#fff6ad"/>',
  moon: '<path d="M62 15A36 36 0 1086 62Q43 64 62 15" fill="#ffedc5"/><circle cx="69" cy="41" r="4"/><circle cx="82" cy="20" r="3"/>',
  flame:
    '<path d="M47 8Q74 31 62 46L76 32C102 84 47 104 24 75Q7 56 30 36L35 48Q50 31 47 8Z" fill="#ffd47a"/><path d="M53 51Q81 85 48 87Q24 77 53 51Z"/>',
  cube: '<path d="M50 10 84 30 50 50 16 30Z"/><path opacity=".6" d="M16 35 48 54 48 90 16 71Z"/><path opacity=".35" d="M84 35 52 54 52 90 84 71Z"/>',
  clock:
    '<circle cx="50" cy="50" r="35"/><path d="M50 25v26l15 10" stroke="url(#sky)" stroke-width="6" fill="none" stroke-linecap="round"/>',
  list: strokes('M40 26h40M40 50h40M40 74h40M15 25l5 5 9-11M15 49l5 5 9-11M15 73l5 5 9-11'),
  star: '<path fill="#ffe797" d="M50 10 62 36 91 40 70 60 75 89 50 74 25 89 30 60 9 40 38 36Z"/>',
  cloud: '<path d="M29 70a18 18 0 01-3-36 24 24 0 0147 7 15 15 0 010 29z"/>',
  calculator:
    '<rect x="21" y="12" width="58" height="76" rx="10"/><path stroke="url(#sky)" d="M31 30h38m-38 21h8m7 0h8m7 0h8M31 68h8m7 0h8m7 0h8" stroke-width="8"/>',
  trace:
    '<path fill="#10232a" d="M0 0h100v100H0z"/><path d="M13 54h18l12-30 14 53 12-32 5 9h13" fill="none" stroke="#57ebba" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><circle fill="#fff" cx="87" cy="54" r="5"/>',
  flask:
    strokes('M36 15h28M42 16v23L17 78q-2 6 6 6h54q8 0 6-6L58 39V16') +
    '<path d="M32 63h36l9 15H23Z" fill="#96ffce"/><circle cx="48" cy="53" r="4"/>',
}
export function artwork(icon: Manifest['icon'], tone: Manifest['tone']) {
  const [a, b, c] = colors[tone]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 100 100"><defs><linearGradient id="sky" x2=".28" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="shadow" x2="0" y2="1"><stop stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient><clipPath id="crop"><rect width="100" height="100" rx="24"/></clipPath><linearGradient id="planet" x2=".6" y2="1"><stop stop-color="#ffe4c5"/><stop offset=".45" stop-color="#ff94ac"/><stop offset="1" stop-color="#7447da"/></linearGradient></defs><g clip-path="url(#crop)" fill="#fff"><rect width="100" height="100" fill="url(#sky)"/>${shapes[icon]}<rect x=".6" y=".6" width="98.8" height="98.8" rx="24" stroke="black" stroke-opacity=".06" fill="none"/></g></svg>`
}
export const logo =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="256" height="256"><path fill="#2456de" d="M20 1 39 12 20 23 1 12zM1 17l19 11 19-11v7L20 35 1 24z"/><path fill="#89adff" d="M20 28 39 17v7L20 35z"/></svg>'
