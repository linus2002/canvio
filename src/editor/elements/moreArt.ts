import type { ArtDef } from './art'

/* More of CANVIO's own artwork: solids, organic shapes, borders, dividers, textures, faces, characters and abstract pieces. */

const P = '#7100D6', D = '#4B00A8', K = '#FF4FCB', Y = '#FFD84D', O = '#FF8A3D', B = '#8FCBFF', N = '#1B1226', G = '#2FA37C', C = '#FFF1DC', R = '#E8475F'
const n = (v: number) => Math.round(v * 10) / 10
const range = (k: number) => Array.from({ length: k }, (_, i) => i)
const at = (cx: number, cy: number, r: number, deg: number): [number, number] => { const a = (deg * Math.PI) / 180; return [n(cx + r * Math.cos(a)), n(cy + r * Math.sin(a))] }
const poly = (pts: [number, number][], fill: string) => `<path d="M${pts.map((p) => p.join(' ')).join('L')}Z" fill="${fill}"/>`
/** Where a ray from the middle of a 300 square meets its edge. */
const edge = (deg: number) => { const a = (deg * Math.PI) / 180; return at(150, 150, 150 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), deg) }
/** The same numbers every time, so a piece never changes. */
const dice = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

/** A closed soft outline through points around a middle. */
function soft(points: [number, number][]): string {
  const k = points.length, p = (i: number) => points[(i + k) % k]
  return `M${p(0).join(' ')}${range(k).map((i) => { const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]; return `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (d[0] - b[0]) / 6)} ${n(c[1] - (d[1] - b[1]) / 6)} ${c.join(' ')}` }).join('')}Z`
}
const blob = (seed: number, k: number, wild: number, r = 96) => { const t = dice(seed); return soft(range(k).map((i) => at(100, 100, r * (1 - wild * t()), (i / k) * 360 + 12 * t()))) }

const piece = (group: ArtDef['group'], id: string, name: string, tags: string, w: number, h: number, colors: string[], draw: ArtDef['draw']): ArtDef => ({ id, name, group, tags, w, h, colors, draw })

const SOLIDS: ArtDef[] = [
  piece('solid', 's-cube', 'Cube', 'box block 3d', 200, 220, ['#B57BFF', P, D], (c) => poly([[100, 10], [190, 60], [100, 110], [10, 60]], c[0]) + poly([[10, 60], [100, 110], [100, 210], [10, 160]], c[1]) + poly([[190, 60], [100, 110], [100, 210], [190, 160]], c[2])),
  piece('solid', 's-tall', 'Tall block', 'cuboid tower column 3d', 160, 260, ['#FFC48A', O, '#C95A14'], (c) => poly([[80, 10], [150, 50], [80, 90], [10, 50]], c[0]) + poly([[10, 50], [80, 90], [80, 250], [10, 210]], c[1]) + poly([[150, 50], [80, 90], [80, 250], [150, 210]], c[2])),
  piece('solid', 's-flat', 'Flat block', 'slab platform podium 3d', 240, 160, ['#D8F3E7', '#7FD1B3', G], (c) => poly([[120, 8], [232, 66], [120, 124], [8, 66]], c[0]) + poly([[8, 66], [120, 124], [120, 154], [8, 96]], c[1]) + poly([[232, 66], [120, 124], [120, 154], [232, 96]], c[2])),
  piece('solid', 's-pyramid', 'Pyramid', 'triangle egypt 3d', 220, 200, ['#FFE79A', Y, '#D9A400'], (c) => poly([[110, 10], [10, 150], [90, 190]], c[1]) + poly([[110, 10], [90, 190], [210, 140]], c[2]) + poly([[110, 10], [104, 60], [84, 190], [90, 190]], c[0])),
  piece('solid', 's-sphere', 'Sphere', 'ball globe round 3d', 200, 200, ['#FFB3E8', K, '#B4128A'], (c) => `<circle cx="100" cy="100" r="92" fill="${c[1]}"/><path d="${soft([[176, 48], [192, 100], [165, 165], [100, 192], [40, 170], [96, 160], [146, 120]])}" fill="${c[2]}"/><ellipse cx="70" cy="58" rx="26" ry="17" transform="rotate(-36 70 58)" fill="${c[0]}"/>`),
  piece('solid', 's-cylinder', 'Cylinder', 'tube can column 3d', 180, 220, ['#CDE8FF', B, '#3D8FD6'], (c) => `<path d="M10 40V180A80 32 0 0 0 170 180V40Z" fill="${c[1]}"/><path d="M120 60V208A80 32 0 0 0 170 180V40Z" fill="${c[2]}"/><ellipse cx="90" cy="40" rx="80" ry="32" fill="${c[0]}"/>`),
  piece('solid', 's-cone', 'Cone', 'party hat traffic 3d', 200, 220, ['#FFA7B4', R, '#A91F38'], (c) => `<path d="M100 10L190 170A90 34 0 0 1 10 170Z" fill="${c[1]}"/><path d="M100 10L190 170A90 34 0 0 1 112 203Z" fill="${c[2]}"/><path d="M100 10L40 178L62 188Z" fill="${c[0]}"/>`),
  piece('solid', 's-gem', 'Gem', 'diamond jewel crystal 3d', 220, 190, ['#E4D4FF', '#B57BFF', P, D], (c) => poly([[50, 10], [170, 10], [212, 66], [8, 66]], c[0]) + poly([[50, 10], [76, 66], [8, 66]], c[1]) + poly([[170, 10], [212, 66], [144, 66]], c[1]) + poly([[8, 66], [76, 66], [110, 182]], c[2]) + poly([[76, 66], [144, 66], [110, 182]], c[1]) + poly([[144, 66], [212, 66], [110, 182]], c[3])),
  piece('solid', 's-prism', 'Prism', 'triangle tent roof 3d', 240, 180, ['#FFD0EF', K, '#C31C97'], (c) => poly([[70, 20], [10, 150], [130, 170]], c[0]) + poly([[70, 20], [180, 10], [232, 140], [130, 170]], c[2]) + poly([[70, 20], [78, 19], [140, 167], [130, 170]], c[1])),
  piece('solid', 's-steps', 'Steps', 'stairs growth podium levels 3d', 240, 220, ['#D7BDFF', P, D], (c) => range(3).map((i) => { const x = 8 + i * 74, y = 150 - i * 56; return poly([[x, y], [x + 74, y], [x + 86, y - 14], [x + 12, y - 14]], c[0]) + poly([[x, y], [x + 74, y], [x + 74, 212], [x, 212]], c[1]) + (i === 2 ? poly([[x + 74, y], [x + 86, y - 14], [x + 86, 198], [x + 74, 212]], c[2]) : '') }).join('')),
  piece('solid', 's-hex', 'Hexagonal block', 'honeycomb nut tile 3d', 220, 210, ['#FFE79A', Y, '#D9A400', '#B98700'], (c) => { const t = range(6).map((i) => at(110, 76, 98, i * 60)).map(([x, y]) => [x, n(76 + (y - 76) * 0.72)] as [number, number]), low = t.map(([x, y]) => [x, y + 60] as [number, number]); return poly([t[0], t[1], low[1], low[0]], c[3]) + poly([t[1], t[2], low[2], low[1]], c[2]) + poly([t[2], t[3], low[3], low[2]], c[1]) + poly(t, c[0]) }),
  piece('solid', 's-ring', 'Solid ring', 'donut torus tube 3d', 220, 170, ['#CDE8FF', B, '#3D8FD6'], (c) => `<path fill-rule="evenodd" d="M110 24A100 56 0 0 1 110 164A100 56 0 0 1 110 24ZM110 66A46 20 0 0 0 110 112A46 20 0 0 0 110 66Z" fill="${c[2]}"/><path fill-rule="evenodd" d="M110 6A100 62 0 0 1 110 140A100 62 0 0 1 110 6ZM110 50A46 22 0 0 0 110 98A46 22 0 0 0 110 50Z" fill="${c[1]}"/><path d="M34 52C52 26 84 18 108 18" stroke="${c[0]}" stroke-width="10" stroke-linecap="round" fill="none"/>`),
]

const ORGANIC: ArtDef[] = [
  ...([['Pebble', 7, 5, 0.22, P], ['Puddle', 23, 7, 0.38, K], ['Cloudy blob', 41, 9, 0.3, B], ['Bean', 77, 4, 0.45, O], ['Island', 101, 8, 0.45, G], ['Splash', 190, 12, 0.5, Y], ['Stone', 311, 6, 0.28, '#B7AFC4'], ['Drip', 58, 6, 0.55, D]] as [string, number, number, number, string][])
    .map(([name, seed, k, wild, color], i) => piece('organic', `o-${i}`, name, 'blob fluid organic soft shape', 200, 200, [color], (c) => `<path d="${blob(seed, k, wild)}" fill="${c[0]}"/>`)),
  piece('organic', 'o-layers', 'Layered blob', 'organic fluid topographic soft', 200, 200, ['#E9D8FF', '#C79BFF', P], (c) => [96, 70, 42].map((r, i) => `<path d="${blob(31, 8, 0.32, r)}" fill="${c[i]}"/>`).join('')),
  piece('organic', 'o-wave', 'Wave edge', 'organic water footer header fluid', 400, 120, [P, '#B57BFF'], (c) => `<path d="M0 60C60 10 120 10 190 46C260 82 330 70 400 24V120H0Z" fill="${c[1]}"/><path d="M0 84C70 40 130 46 200 74C270 102 340 92 400 60V120H0Z" fill="${c[0]}"/>`),
]

const BORDERS: ArtDef[] = [
  piece('border', 'b-double', 'Double line border', 'frame edge classic certificate', 300, 300, [N], (c) => `<path d="M8 8H292V292H8ZM20 20H280V280H20Z" fill="none" stroke="${c[0]}" stroke-width="3"/>`),
  piece('border', 'b-deco', 'Art deco border', 'frame edge vintage corner elegant', 300, 300, ['#B08D3E'], (c) => `<path d="M40 10H260L290 40V260L260 290H40L10 260V40Z" fill="none" stroke="${c[0]}" stroke-width="4"/><path d="M52 24H248L276 52V248L248 276H52L24 248V52Z" fill="none" stroke="${c[0]}" stroke-width="1.6"/>${[[52, 52], [248, 52], [52, 248], [248, 248]].map(([x, y]) => `<path d="M${x} ${y - 10}L${x + 10} ${y}L${x} ${y + 10}L${x - 10} ${y}Z" fill="${c[0]}"/>`).join('')}`),
  piece('border', 'b-dots', 'Dotted border', 'frame edge circles playful', 300, 300, [K], (c) => range(15).flatMap((i) => { const v = 10 + i * 20; return [[v, 10], [v, 290], [10, v], [290, v]] }).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="${c[0]}"/>`).join('')),
  piece('border', 'b-scallop', 'Scalloped border', 'frame edge lace stamp', 300, 300, [P], (c) => `<path d="M20 20${range(13).map(() => 'a10 10 0 0 1 20 0').join('')}${range(13).map(() => 'a10 10 0 0 1 0 20').join('')}${range(13).map(() => 'a10 10 0 0 1 -20 0').join('')}${range(13).map(() => 'a10 10 0 0 1 0 -20').join('')}Z" fill="none" stroke="${c[0]}" stroke-width="4" stroke-linejoin="round"/>`),
  piece('border', 'b-corners', 'Corner marks', 'frame edge focus crop minimal', 300, 300, [N], (c) => `<path d="M10 70V10H70M230 10H290V70M290 230V290H230M70 290H10V230" fill="none" stroke="${c[0]}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`),
  piece('border', 'b-leaves', 'Leafy border', 'frame edge botanical wedding invitation nature', 300, 300, [G, '#8FD0B4'], (c) => `<rect x="18" y="18" width="264" height="264" fill="none" stroke="${c[0]}" stroke-width="2"/>${range(11).flatMap((i) => { const v = 30 + i * 24; return [[v, 18, i % 2 ? -50 : -130], [v, 282, i % 2 ? 50 : 130], [18, v, i % 2 ? 40 : -40], [282, v, i % 2 ? 140 : -140]] }).map(([x, y, a], i) => `<path transform="translate(${x} ${y}) rotate(${a})" d="M0 0C6 -8 16 -8 22 0C16 8 6 8 0 0Z" fill="${c[i % 2]}"/>`).join('')}`),
  piece('border', 'b-ticket', 'Ticket border', 'frame edge coupon voucher', 360, 200, [O], (c) => `<path d="M10 10H350V78A22 22 0 0 0 350 122V190H10V122A22 22 0 0 0 10 78Z" fill="none" stroke="${c[0]}" stroke-width="6"/><path d="M250 26V174" stroke="${c[0]}" stroke-width="4" stroke-dasharray="8 10"/>`),
  piece('border', 'b-zigzag', 'Zigzag border', 'frame edge playful triangle', 300, 300, [Y], (c) => { const k = 15, t = (f: (i: number) => [number, number]) => range(k).map(f); return `<path d="M${[...t((i) => [10 + i * 20, i % 2 ? 22 : 10]), ...t((i) => [i % 2 ? 278 : 290, 10 + i * 20]), ...t((i) => [290 - i * 20, i % 2 ? 278 : 290]), ...t((i) => [i % 2 ? 22 : 10, 290 - i * 20])].map((p) => p.join(' ')).join('L')}Z" fill="none" stroke="${c[0]}" stroke-width="5" stroke-linejoin="round"/>` }),
]

const DIVIDERS: ArtDef[] = [
  piece('divider', 'd-diamond', 'Diamond divider', 'separator line rule elegant', 400, 24, [N], (c) => `<path d="M0 12H176M224 12H400" stroke="${c[0]}" stroke-width="2"/><path d="M200 2L210 12L200 22L190 12Z" fill="${c[0]}"/>`),
  piece('divider', 'd-wave', 'Wavy divider', 'separator line rule water', 400, 30, [P], (c) => `<path d="M4 15${range(14).map((i) => `Q${n(4 + 14 * (2 * i + 1))} ${i % 2 ? 29 : 1} ${4 + 28 * (i + 1)} 15`).join('')}" fill="none" stroke="${c[0]}" stroke-width="4" stroke-linecap="round"/>`),
  piece('divider', 'd-dots', 'Dots divider', 'separator line rule fading circles', 400, 24, [K], (c) => range(17).map((i) => `<circle cx="${8 + i * 24}" cy="12" r="${n(2 + 7 * (1 - Math.abs(i - 8) / 8))}" fill="${c[0]}"/>`).join('')),
  piece('divider', 'd-leaf', 'Leaf divider', 'separator botanical rule wedding nature', 400, 50, [G], (c) => `<path d="M0 25H150M250 25H400" stroke="${c[0]}" stroke-width="2"/>${[-150, -30, 0, 180, 210, 330].map((a) => `<path transform="translate(200 25) rotate(${a})" d="M4 0C14 -9 30 -9 40 0C30 9 14 9 4 0Z" fill="${c[0]}"/>`).join('')}`),
  piece('divider', 'd-taper', 'Tapered divider', 'separator line rule simple', 400, 12, [N], (c) => `<path d="M0 6Q200 -4 400 6Q200 16 0 6Z" fill="${c[0]}"/>`),
  piece('divider', 'd-star', 'Star divider', 'separator rule festive stars', 400, 40, [O], (c) => `<path d="M0 20H140M260 20H400" stroke="${c[0]}" stroke-width="3" stroke-linecap="round"/>${[[165, 9], [200, 17], [235, 9]].map(([x, r]) => poly(range(10).map((i) => at(x, 20, i % 2 ? r * 0.45 : r, i * 36 - 90)), c[0])).join('')}`),
  piece('divider', 'd-zigzag', 'Zigzag divider', 'separator line rule playful', 400, 26, [B], (c) => `<path d="M4 ${range(21).map((i) => `${i ? `L${4 + i * 19.6} ` : ''}${i % 2 ? 4 : 22}`).join('')}" fill="none" stroke="${c[0]}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`),
  piece('divider', 'd-brush', 'Brush divider', 'separator paint stroke rule', 400, 40, [R], (c) => `<path d="M6 22C60 8 140 12 210 14C280 16 340 8 394 16C388 26 340 24 300 27C230 32 150 26 90 32C60 34 20 34 6 22Z" fill="${c[0]}"/>`),
]

const speck = (seed: number, count: number, draw: (x: number, y: number, t: () => number) => string) => { const t = dice(seed); return range(count).map(() => draw(n(t() * 300), n(t() * 300), t)).join('') }
const TEXTURES: ArtDef[] = [
  piece('texture', 't-paper', 'Speckled paper', 'texture recycled craft background', 300, 300, ['#F4ECDD', '#CDBB9A', '#A48F69'], (c) => `<rect width="300" height="300" fill="${c[0]}"/><path d="${speck(5, 190, (x, y, t) => `M${x} ${y}l${n(t() * 5 - 2.5)} ${n(t() * 5 - 2.5)}`)}" stroke="${c[1]}" stroke-width="1.4" stroke-linecap="round" fill="none"/><path d="${speck(9, 70, (x, y, t) => `M${x} ${y}l${n(t() * 3)} ${n(t() * 3)}`)}" stroke="${c[2]}" stroke-width="1.2" stroke-linecap="round" fill="none"/>`),
  piece('texture', 't-linen', 'Linen', 'texture fabric weave cloth background', 300, 300, ['#EDE8F4', '#D4CBE2'], (c) => { const t = dice(17); return `<rect width="300" height="300" fill="${c[0]}"/><path d="${range(75).map((i) => `M0 ${n(i * 4 + t())}H300M${n(i * 4 + t())} 0V300`).join('')}" stroke="${c[1]}" stroke-width="0.8" fill="none"/>` }),
  piece('texture', 't-wood', 'Wood grain', 'texture timber plank table background', 300, 300, ['#D9A871', '#B98249'], (c) => { const t = dice(29); return `<rect width="300" height="300" fill="${c[0]}"/><path d="${range(24).map((i) => { const y = i * 13 + t() * 6, a = t() * 12; return `M0 ${n(y)}C80 ${n(y - a)} 180 ${n(y + a)} 300 ${n(y - a / 2)}` }).join('')}" stroke="${c[1]}" stroke-width="2.4" fill="none"/>` }),
  piece('texture', 't-terrazzo', 'Terrazzo', 'texture stone chips marble floor background', 300, 300, ['#FBF6F0', O, '#8FCBFF', P, '#2C2438'], (c) => `<rect width="300" height="300" fill="${c[0]}"/>${speck(47, 80, (x, y, t) => { const r = 4 + t() * 9; return `<path d="M${range(5).map((i) => at(x, y, r * (0.6 + 0.4 * t()), i * 72)).map((p) => p.join(' ')).join('L')}Z" fill="${c[1 + Math.floor(t() * 4)]}"/>` })}`),
  piece('texture', 't-chalk', 'Chalkboard', 'texture school blackboard dust background', 300, 300, ['#26352F', '#5C6F67'], (c) => `<rect width="300" height="300" fill="${c[0]}"/><path d="${speck(71, 120, (x, y, t) => `M${n(x * 0.86)} ${n(12 + y * 0.95)}l${n(10 + t() * 26)} ${n(-3 - t() * 7)}`)}" stroke="${c[1]}" stroke-width="1" stroke-opacity="0.45" stroke-linecap="round" fill="none"/>`),
  piece('texture', 't-marble', 'Marble', 'texture stone veins luxury background', 300, 300, ['#F7F5F9', '#CFC8DA'], (c) => { const t = dice(83); return `<rect width="300" height="300" fill="${c[0]}"/><path d="${range(7).map(() => { const y = t() * 300; return `M0 ${n(y)}C${n(60 + t() * 40)} ${n(y + t() * 90 - 45)} ${n(160 + t() * 40)} ${n(y + t() * 120 - 60)} 300 ${n(y + t() * 120 - 60)}` }).join('')}" stroke="${c[1]}" stroke-width="2" fill="none"/>` }),
]

const EYES: Record<string, (c: string) => string> = {
  open: (c) => `<circle cx="70" cy="84" r="9" fill="${c}"/><circle cx="130" cy="84" r="9" fill="${c}"/>`,
  closed: (c) => `<path d="M56 88Q70 72 84 88M116 88Q130 72 144 88" fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`,
  sleepy: (c) => `<path d="M56 84Q70 96 84 84M116 84Q130 96 144 84" fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`,
  wink: (c) => `<circle cx="70" cy="84" r="9" fill="${c}"/><path d="M116 86H146" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`,
  wide: (c) => [70, 130].map((x) => `<circle cx="${x}" cy="82" r="17" fill="#ffffff"/><circle cx="${x}" cy="82" r="8" fill="${c}"/>`).join(''),
  angry: (c) => `<path d="M54 66L86 80M146 66L114 80" stroke="${c}" stroke-width="8" stroke-linecap="round"/><circle cx="72" cy="94" r="8" fill="${c}"/><circle cx="128" cy="94" r="8" fill="${c}"/>`,
}
const heart = (x: number, y: number, s: number) => `M${x} ${y + 14 * s}C${x - 26 * s} ${y - 2 * s} ${x - 14 * s} ${y - 20 * s} ${x} ${y - 8 * s}C${x + 14 * s} ${y - 20 * s} ${x + 26 * s} ${y - 2 * s} ${x} ${y + 14 * s}Z`
const face = (eyes: string, rest: (c: string[]) => string) => (c: string[]) => `<circle cx="100" cy="100" r="92" fill="${c[0]}"/>${eyes ? EYES[eyes](c[1]) : ''}${rest(c)}`
const grin = (c: string[]) => `<path d="M58 112H142A42 42 0 0 1 58 112Z" fill="${c[1]}"/>`
const stroke = (d: string) => (c: string[]) => `<path d="${d}" fill="none" stroke="${c[1]}" stroke-width="8" stroke-linecap="round"/>`
const FACES: ArtDef[] = ([
  ['e-smile', 'Smiling face', 'happy smile', [Y, N], face('open', stroke('M62 118Q100 156 138 118'))],
  ['e-laugh', 'Laughing face', 'happy laugh joy', [Y, N], face('closed', grin)],
  ['e-love', 'Face with heart eyes', 'love heart happy', [Y, N, R], face('', (c) => `<path d="${heart(68, 84, 1)}${heart(132, 84, 1)}" fill="${c[2]}"/>${grin(c)}`)],
  ['e-wink', 'Winking face', 'wink fun', [Y, N], face('wink', stroke('M66 120Q100 150 134 116'))],
  ['e-sad', 'Sad face', 'sad unhappy', [B, N], face('open', stroke('M66 140Q100 108 134 140'))],
  ['e-cry', 'Crying face', 'sad cry tears', [Y, N, '#3D8FD6'], face('sleepy', (c) => `${stroke('M72 140Q100 118 128 140')(c)}<path d="M144 100C156 118 158 126 158 132A13 13 0 0 1 132 132C132 126 134 116 144 100Z" fill="${c[2]}"/>`)],
  ['e-wow', 'Surprised face', 'surprise wow shock', [Y, N], face('wide', (c) => `<ellipse cx="100" cy="138" rx="17" ry="22" fill="${c[1]}"/>`)],
  ['e-angry', 'Angry face', 'angry mad', [O, N], face('angry', stroke('M72 142Q100 122 128 142'))],
  ['e-cool', 'Face with sunglasses', 'cool sunglasses summer', [Y, N], face('', (c) => `<path d="M34 68H166V78C166 104 114 108 106 80H94C86 108 34 104 34 78Z" fill="${c[1]}"/>${stroke('M68 126Q100 148 132 126')(c)}`)],
  ['e-sleep', 'Sleeping face', 'sleep tired night', ['#CDBBFF', N], face('sleepy', (c) => `<ellipse cx="100" cy="132" rx="12" ry="9" fill="${c[1]}"/><path d="M140 26H164L140 52H164" fill="none" stroke="${c[1]}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`)],
  ['e-think', 'Thinking face', 'think question idea', [Y, N], face('open', (c) => `<path d="M54 60Q68 48 84 58" fill="none" stroke="${c[1]}" stroke-width="7" stroke-linecap="round"/>${stroke('M78 132H122')(c)}`)],
  ['e-party', 'Party face', 'party birthday celebrate', [Y, N, K, P], face('closed', (c) => `<path d="M100 -6L140 34Q100 14 62 32Z" fill="${c[3]}"/><circle cx="100" cy="2" r="10" fill="${c[2]}"/>${grin(c)}`)],
] as [string, string, string, string[], ArtDef['draw']][]).map(([id, name, tags, colors, draw]) => piece('emoji', id, name, `emoji face emoticon ${tags}`, 200, 200, colors, draw))

interface Look { skin: string; hair: string; top: string; cut: 'short' | 'long' | 'bun' | 'curly' | 'bald' | 'scarf'; extra?: 'glasses' | 'beard' | 'stethoscope' | 'helmet' | 'headphones' | 'cap' }
const CUTS: Record<Look['cut'], [string, string]> = {
  short: ['', 'M58 84C52 40 80 26 104 28C134 28 150 50 142 84C136 66 124 60 104 60C84 60 66 64 58 84Z'],
  long: ['M54 80C50 30 150 30 146 80V146H54Z', 'M60 82C62 52 96 58 112 46C122 60 138 60 140 82C146 40 128 26 100 26C72 26 54 42 60 82Z'],
  bun: ['', 'M58 84C54 44 76 32 100 32C124 32 146 44 142 84C134 62 120 56 100 56C80 56 66 62 58 84ZM100 34A20 20 0 1 1 100.1 34Z'],
  curly: ['M100 24C64 14 40 44 50 70C36 88 44 114 62 116H138C156 114 164 88 150 70C160 44 136 14 100 24Z', 'M60 80C64 58 80 62 88 54C98 62 110 60 116 54C124 62 136 60 140 80C148 44 128 30 100 30C72 30 52 44 60 80Z'],
  bald: ['', ''],
  scarf: ['M100 20C52 20 44 70 50 110C54 140 74 150 100 150C126 150 146 140 150 110C156 70 148 20 100 20Z', ''],
}
const character = (l: Look): ArtDef['draw'] => (c) => {
  const [skin, hair, top] = c, [back, front] = CUTS[l.cut], ink = '#2A1B33'
  const extra = { glasses: `<path d="M68 88A13 13 0 1 0 94 88A13 13 0 1 0 68 88M106 88A13 13 0 1 0 132 88A13 13 0 1 0 106 88M94 88H106" fill="none" stroke="${ink}" stroke-width="4"/>`, beard: `<path d="M60 96C60 142 84 150 100 150C116 150 140 142 140 96C132 112 122 110 100 110C78 110 68 112 60 96Z" fill="${hair}"/><path d="M88 120Q100 128 112 120" stroke="#ffffff" stroke-width="4" fill="none" stroke-linecap="round"/>`, stethoscope: `<path d="M74 168V190A26 22 0 0 0 126 190V168M126 190V202" fill="none" stroke="${ink}" stroke-width="5"/><circle cx="126" cy="208" r="8" fill="#B7AFC4"/>`, helmet: `<path d="M48 70C48 30 72 14 100 14C128 14 152 30 152 70Z" fill="${Y}"/><path d="M40 66H160V78H40Z" fill="#E0B200"/>`, headphones: `<path d="M52 88C52 30 148 30 148 88" fill="none" stroke="${ink}" stroke-width="8"/><path d="M42 78H60V112H42ZM140 78H158V112H140Z" fill="${K}"/>`, cap: `<path d="M54 68C54 34 76 22 100 22C124 22 146 34 146 68Z" fill="${top}"/><path d="M96 60H172C172 72 150 74 96 72Z" fill="${top}"/>` }[l.extra ?? 'none' as never] ?? ''
  return `${back && `<path d="${back}" fill="${hair}"/>`}<path d="M24 240C24 186 56 168 100 168C144 168 176 186 176 240Z" fill="${top}"/><path d="M84 136H116V166A16 14 0 0 1 84 166Z" fill="${skin}"/><path d="M60 80A40 44 0 0 1 140 80V100A40 44 0 0 1 60 100Z" fill="${skin}"/>${front && `<path d="${front}" fill="${hair}"/>`}<circle cx="82" cy="90" r="4.5" fill="${ink}"/><circle cx="118" cy="90" r="4.5" fill="${ink}"/>${l.extra === 'beard' ? '' : `<path d="M86 116Q100 128 114 116" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/>`}${extra}`
}
const CAST: ArtDef[] = ([
  ['Woman with long hair', 'woman person user portrait', { skin: '#F2C6A0', hair: '#5B2E1F', top: P, cut: 'long' }],
  ['Man with a beard', 'man person user portrait', { skin: '#D99A6C', hair: '#2A1B17', top: '#3D8FD6', cut: 'short', extra: 'beard' }],
  ['Teacher with glasses', 'teacher education school person woman', { skin: '#8D5A3B', hair: '#1E1420', top: O, cut: 'bun', extra: 'glasses' }],
  ['Doctor', 'doctor medical health hospital person', { skin: '#F0BE96', hair: '#3A2A22', top: '#DDEFFF', cut: 'short', extra: 'stethoscope' }],
  ['Nurse', 'nurse medical health hospital person woman', { skin: '#6F4429', hair: '#1B1216', top: '#7FD1B3', cut: 'curly', extra: 'stethoscope' }],
  ['Builder', 'builder construction worker helmet engineer person', { skin: '#E2AA7C', hair: '#3A2A22', top: '#FF8A3D', cut: 'bald', extra: 'helmet' }],
  ['Listener', 'music headphones podcast young person', { skin: '#A56B45', hair: '#1B1216', top: K, cut: 'curly', extra: 'headphones' }],
  ['Woman with a headscarf', 'woman hijab person portrait', { skin: '#E9B58C', hair: G, top: '#1F6E54', cut: 'scarf' }],
  ['Older man', 'senior grandfather elder man person', { skin: '#F2C6A0', hair: '#D5CFDC', top: '#5F5570', cut: 'short', extra: 'glasses' }],
  ['Courier', 'delivery courier driver cap person', { skin: '#C98A5E', hair: '#2A1B17', top: R, cut: 'bald', extra: 'cap' }],
] as [string, string, Look][]).map(([name, tags, l], i) => piece('character', `c-${i}`, name, `character people ${tags}`, 200, 240, [l.skin, l.hair, l.top], character(l)))

const ABSTRACT: ArtDef[] = [
  piece('abstract', 'a-arcs', 'Stacked arcs', 'geometric rainbow modern retro', 300, 160, [P, '#D000D9', K, '#FFD0EF'], (c) => [148, 112, 76, 40].map((r, i) => `<path d="M${150 - r} 155A${r} ${r} 0 0 1 ${150 + r} 155Z" fill="${c[i]}"/>`).join('')),
  piece('abstract', 'a-bauhaus', 'Geometric tiles', 'bauhaus modern grid poster circles', 300, 300, [P, O, Y, N, '#8FCBFF'], (c) => range(9).map((i) => { const x = (i % 3) * 100, y = Math.floor(i / 3) * 100, k = c[(i * 2) % 5], j = c[(i * 2 + 1) % 5]; return `<rect x="${x}" y="${y}" width="100" height="100" fill="${k}"/>${[`<circle cx="${x + 50}" cy="${y + 50}" r="34" fill="${j}"/>`, `<path d="M${x} ${y + 100}A100 100 0 0 1 ${x + 100} ${y}V${y + 100}Z" fill="${j}"/>`, `<path d="M${x} ${y}L${x + 100} ${y + 100}H${x}Z" fill="${j}"/>`][(i * 5) % 3]}` }).join('')),
  piece('abstract', 'a-rings', 'Overlapping rings', 'geometric circles network modern', 300, 200, [P, K, O], (c) => [[90, 100], [150, 100], [210, 100]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="70" fill="none" stroke="${c[i]}" stroke-width="16"/>`).join('')),
  piece('abstract', 'a-halftone', 'Halftone fade', 'dots geometric retro comic', 300, 300, [N], (c) => `<path d="${range(12).flatMap((y) => range(12).map((x) => { const r = n(10.5 * (1 - (x + y) / 24)); return `M${n(14 + x * 24.6 + r)} ${n(14 + y * 24.6)}a${r} ${r} 0 1 1 ${-2 * r} 0a${r} ${r} 0 1 1 ${2 * r} 0Z` })).join('')}" fill="${c[0]}"/>`),
  piece('abstract', 'a-contour', 'Contour lines', 'topographic map organic lines', 300, 300, [P], (c) => `<g transform="translate(50 50)">${range(7).map((i) => `<path d="${blob(131, 9, 0.36, 132 - i * 18)}" fill="none" stroke="${c[0]}" stroke-width="3"/>`).join('')}</g>`),
  piece('abstract', 'a-rays', 'Light rays', 'sunburst geometric retro background', 300, 300, [Y, O], (c) => `<rect width="300" height="300" fill="${c[0]}"/>${range(12).map((i) => poly([[150, 150], edge(i * 30), edge(i * 30 + 15)], c[1])).join('')}`),
  piece('abstract', 'a-bars', 'Rising bars', 'geometric business growth modern', 300, 220, [D, P, '#A000E8', '#D000D9', K], (c) => c.map((f, i) => `<rect x="${10 + i * 58}" y="${170 - i * 40}" width="44" height="${40 + i * 40}" rx="22" fill="${f}"/>`).join('')),
  piece('abstract', 'a-mesh', 'Soft layers', 'background organic hills fluid modern', 400, 260, [C, '#FFD0EF', '#D7BDFF', '#B57BFF', P], (c) => `<rect width="400" height="260" fill="${c[0]}"/>${[60, 110, 160, 206].map((y, i) => `<path d="M0 ${y + 30}C80 ${y - 30 + i * 8} 160 ${y + 50 - i * 6} 240 ${y + 14}C310 ${y - 14} 360 ${y + 30} 400 ${y}V260H0Z" fill="${c[i + 1]}"/>`).join('')}`),
]

export const MORE_ART: ArtDef[] = [...SOLIDS, ...ORGANIC, ...BORDERS, ...DIVIDERS, ...TEXTURES, ...FACES, ...CAST, ...ABSTRACT]
