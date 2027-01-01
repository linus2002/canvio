import { MORE_ART } from './moreArt'
import { PLUS_ART } from './plusArt'
import { shapePath } from './shapes'

/** CANVIO's own artwork. Each piece is code, so every colour stays editable on the canvas. */
export interface ArtDef {
  id: string
  name: string
  group: 'illustration' | 'sticker' | 'decor' | 'pattern' | 'solid' | 'organic' | 'border' | 'divider' | 'texture' | 'emoji' | 'character' | 'abstract' | 'badge' | 'ribbon' | 'banner' | 'label' | 'bubble' | 'callout' | 'overlay' | 'lineart' | 'doodle' | 'season'
  tags: string
  w: number
  h: number
  colors: string[]
  draw: (c: string[]) => string
}

const G = '#0B7A5B', INK = '#16211D', L = '#FFD84D', T = '#FF8A3D', LI = '#CDBBFF', SK = '#A9D8FF', RO = '#FFB9C6', W = '#FFFFFF', M = '#B5E3C8'

const n = (v: number) => Math.round(v * 10) / 10
const range = (k: number) => Array.from({ length: k }, (_, i) => i)
const polar = (cx: number, cy: number, r: number, deg: number) => {
  const a = (deg * Math.PI) / 180
  return `${n(cx + r * Math.cos(a))} ${n(cy + r * Math.sin(a))}`
}
/** Repeatable scatter, so a graphic looks the same every time it is drawn. */
const scatter = (seed: number) => {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}
const leaf = (x: number, y: number, len: number, wide: number, deg: number, fill: string) =>
  `<path transform="translate(${x} ${y}) rotate(${deg})" d="M0 0C${n(len * 0.25)} ${-wide} ${n(len * 0.75)} ${-wide} ${len} 0C${n(len * 0.75)} ${wide} ${n(len * 0.25)} ${wide} 0 0Z" fill="${fill}"/>`
const smile = (x: number, y: number, s: number, c: string) =>
  `<circle cx="${x - 16 * s}" cy="${y}" r="${4 * s}" fill="${c}"/><circle cx="${x + 16 * s}" cy="${y}" r="${4 * s}" fill="${c}"/><path d="M${x - 11 * s} ${y + 9 * s}Q${x} ${y + 22 * s} ${x + 11 * s} ${y + 9 * s}" fill="none" stroke="${c}" stroke-width="${4 * s}" stroke-linecap="round"/>`
/** Stickers carry a white die-cut edge. */
const cut = (d: string, fill: string) => `<path d="${d}" fill="${fill}" stroke="#ffffff" stroke-width="9" stroke-linejoin="round"/>`

export const ART: ArtDef[] = [
  { id: 'plant', name: 'Potted plant', group: 'illustration', tags: 'leaf nature home green', w: 200, h: 260, colors: [G, M, T, '#D96A22'], draw: (c) =>
    `<path d="M100 185V70" stroke="${c[0]}" stroke-width="6" stroke-linecap="round"/>${leaf(100, 100, 80, 26, -62, c[0])}${leaf(100, 100, 78, 25, -122, c[1])}${leaf(100, 135, 84, 26, -28, c[1])}${leaf(100, 135, 84, 26, -152, c[0])}${leaf(100, 168, 70, 20, -8, c[0])}${leaf(100, 168, 70, 20, -172, c[1])}<path d="M52 182H148L136 250H64Z" fill="${c[2]}"/><path d="M46 174H154V194H46Z" fill="${c[3]}"/>` },
  { id: 'coffee', name: 'Coffee cup', group: 'illustration', tags: 'drink cafe morning tea', w: 220, h: 200, colors: [T, W, INK, L], draw: (c) =>
    `<ellipse cx="105" cy="178" rx="98" ry="14" fill="${c[3]}"/><path d="M160 88H176A24 24 0 0 1 176 140H150" fill="none" stroke="${c[0]}" stroke-width="13"/><path d="M40 70H168V120A54 54 0 0 1 114 174H94A54 54 0 0 1 40 120Z" fill="${c[0]}"/><ellipse cx="104" cy="70" rx="64" ry="15" fill="${c[1]}"/><ellipse cx="104" cy="71" rx="53" ry="10" fill="${c[2]}"/><path d="M84 46C74 34 94 28 84 12M116 46C106 34 126 28 116 12" fill="none" stroke="${c[2]}" stroke-width="5" stroke-linecap="round"/>` },
  { id: 'hills', name: 'Hills at sunrise', group: 'illustration', tags: 'landscape mountain nature travel sun', w: 320, h: 240, colors: ['#FFE9C9', T, '#5DB295', G, '#075F46'], draw: (c) =>
    `<rect width="320" height="240" fill="${c[0]}"/><circle cx="212" cy="104" r="46" fill="${c[1]}"/><path d="M0 150L70 84L128 142L186 100L320 178V240H0Z" fill="${c[2]}"/><path d="M0 186C60 146 120 172 178 178C236 184 270 152 320 160V240H0Z" fill="${c[3]}"/><path d="M0 214C80 190 150 222 220 210C262 203 292 200 320 206V240H0Z" fill="${c[4]}"/>` },
  { id: 'sea', name: 'Evening sea', group: 'illustration', tags: 'ocean water beach travel sun wave', w: 320, h: 240, colors: ['#FFD9C2', '#FF6F59', '#2F6F9F', '#1F4E79', '#FFFFFF'], draw: (c) =>
    `<rect width="320" height="240" fill="${c[0]}"/><circle cx="160" cy="132" r="58" fill="${c[1]}"/><rect y="132" width="320" height="108" fill="${c[2]}"/><path d="M0 178Q40 164 80 178T160 178T240 178T320 178V240H0Z" fill="${c[3]}"/><path d="M118 146H202M134 158H186M146 170H174" stroke="${c[1]}" stroke-width="5" stroke-linecap="round"/><path d="M52 74Q62 64 72 74Q82 64 92 74M232 54Q240 46 248 54Q256 46 264 54" fill="none" stroke="${c[3]}" stroke-width="4" stroke-linecap="round"/>` },
  { id: 'city', name: 'City blocks', group: 'illustration', tags: 'building urban business skyline town', w: 320, h: 240, colors: [SK, INK, G, T, L], draw: (c) => {
    const tower = (x: number, y: number, w: number, fill: string, cols: number, win: string) =>
      `<rect x="${x}" y="${y}" width="${w}" height="${240 - y}" fill="${fill}"/>${range(Math.floor((220 - y) / 26)).flatMap((r) => range(cols).filter((k) => (r * 3 + k * 5) % 4 !== 1).map((k) => `<rect x="${n(x + (w / (cols + 0.4)) * (k + 0.35))}" y="${y + 14 + r * 26}" width="${n(w / (cols + 0.4) / 2)}" height="12" fill="${win}"/>`)).join('')}`
    return `<rect width="320" height="240" fill="${c[0]}"/>${tower(20, 96, 62, c[2], 3, c[4])}${tower(90, 40, 56, c[1], 3, c[4])}${tower(154, 120, 74, c[3], 3, '#ffffff')}${tower(236, 70, 60, c[2], 3, c[4])}` } },
  { id: 'laptop', name: 'Laptop', group: 'illustration', tags: 'computer work office technology', w: 300, h: 200, colors: [INK, M, G, L, '#CBD5D0'], draw: (c) =>
    `<rect x="42" y="10" width="216" height="146" rx="12" fill="${c[0]}"/><rect x="54" y="22" width="192" height="122" rx="4" fill="${c[1]}"/><rect x="68" y="38" width="72" height="50" rx="6" fill="${c[2]}"/><rect x="152" y="38" width="80" height="10" rx="5" fill="${c[0]}"/><rect x="152" y="58" width="56" height="10" rx="5" fill="${c[2]}"/><path d="M68 126V108M88 126V98M108 126V112M128 126V102M148 126V92" stroke="${c[3]}" stroke-width="11"/><path d="M14 158H286L274 180H26Z" fill="${c[4]}"/><path d="M122 158H178L172 167H128Z" fill="${c[0]}"/>` },
  { id: 'books', name: 'Stack of books', group: 'illustration', tags: 'reading education school study library', w: 240, h: 200, colors: [G, T, L, INK, W], draw: (c) => {
    const book = (x: number, y: number, w: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="38" rx="6" fill="${fill}"/><rect x="${x + 26}" y="${y + 8}" width="${w - 26}" height="22" fill="${c[4]}"/><path d="M${x + 36} ${y + 19}H${x + w - 8}" stroke="${c[3]}" stroke-width="1.5"/>`
    return `${book(20, 148, 200, c[0])}${book(38, 106, 178, c[1])}${book(14, 64, 190, c[2])}<path d="M120 60C96 62 88 44 94 30C100 18 112 22 120 26C128 22 140 18 146 30C152 44 144 62 120 60Z" fill="${c[1]}"/><path d="M120 26C120 16 126 10 134 8" fill="none" stroke="${c[3]}" stroke-width="4" stroke-linecap="round"/>` } },
  { id: 'citrus', name: 'Citrus slice', group: 'illustration', tags: 'fruit orange lemon food summer', w: 200, h: 200, colors: [T, '#FFF1DC', '#FFB066'], draw: (c) =>
    `<circle cx="100" cy="100" r="96" fill="${c[0]}"/><circle cx="100" cy="100" r="84" fill="${c[1]}"/>${range(8).map((i) => `<path d="M${polar(100, 100, 12, i * 45 + 22.5)}L${polar(100, 100, 74, i * 45 + 5)}A74 74 0 0 1 ${polar(100, 100, 74, i * 45 + 40)}Z" fill="${c[2]}" stroke="${c[2]}" stroke-width="4" stroke-linejoin="round"/>`).join('')}` },
  { id: 'branch', name: 'Leafy branch', group: 'illustration', tags: 'botanical leaf nature wedding floral', w: 140, h: 300, colors: [G, M], draw: (c) =>
    `<path d="M70 296C64 200 78 110 70 20" fill="none" stroke="${c[0]}" stroke-width="4" stroke-linecap="round"/>${range(6).map((i) => leaf(70, 256 - i * 40, 66 - i * 4, 18 - i, -32, i % 2 ? c[1] : c[0]) + leaf(70, 238 - i * 40, 66 - i * 4, 18 - i, -148, i % 2 ? c[0] : c[1])).join('')}${leaf(70, 28, 30, 10, -90, c[0])}` },
  { id: 'bloom', name: 'Bloom', group: 'illustration', tags: 'flower floral spring garden', w: 200, h: 200, colors: [RO, '#E9546B', L], draw: (c) =>
    `${range(8).map((i) => leaf(100, 100, 96, 34, i * 45, c[0])).join('')}${range(8).map((i) => leaf(100, 100, 62, 16, i * 45 + 22.5, c[1])).join('')}<circle cx="100" cy="100" r="22" fill="${c[2]}"/>` },
  { id: 'cake', name: 'Birthday cake', group: 'illustration', tags: 'party celebration dessert candle', w: 240, h: 240, colors: [RO, W, '#E9546B', L, SK], draw: (c) =>
    `<ellipse cx="120" cy="222" rx="112" ry="13" fill="${c[4]}"/><rect x="30" y="140" width="180" height="80" rx="10" fill="${c[2]}"/><path d="M30 150Q30 140 40 140H200Q210 140 210 150V166Q195 184 180 166Q165 184 150 166Q135 184 120 166Q105 184 90 166Q75 184 60 166Q45 184 30 166Z" fill="${c[1]}"/><rect x="62" y="80" width="116" height="60" rx="8" fill="${c[0]}"/><path d="M62 90Q62 80 72 80H168Q178 80 178 90V102Q163 118 149 102Q134 118 120 102Q105 118 91 102Q76 118 62 102Z" fill="${c[1]}"/>${[90, 120, 150].map((x) => `<rect x="${x - 4}" y="44" width="8" height="36" rx="2" fill="${c[4]}"/><path d="M${x} 16C${x + 10} 30 ${x + 7} 40 ${x} 40C${x - 7} 40 ${x - 10} 30 ${x} 16Z" fill="${c[3]}"/>`).join('')}` },
  { id: 'balloons', name: 'Balloons', group: 'illustration', tags: 'party birthday celebration event', w: 220, h: 300, colors: [T, LI, L, INK], draw: (c) => {
    const b = (x: number, y: number, r: number, fill: string) => `<path d="M${x} ${n(y + r * 1.2)}Q${x + 14} ${n(y + r * 1.7)} 110 292" fill="none" stroke="${c[3]}" stroke-width="2.5"/><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${n(r * 1.18)}" fill="${fill}"/><path d="M${x - 7} ${n(y + r * 1.28)}L${x} ${n(y + r * 1.14)}L${x + 7} ${n(y + r * 1.28)}Z" fill="${fill}"/><path d="M${n(x - r * 0.5)} ${n(y - r * 0.3)}Q${n(x - r * 0.42)} ${n(y - r * 0.75)} ${n(x - r * 0.05)} ${n(y - r * 0.82)}" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>`
    return b(62, 92, 46, c[1]) + b(160, 100, 48, c[2]) + b(110, 62, 50, c[0]) } },
  { id: 'camera', name: 'Camera', group: 'illustration', tags: 'photo photography picture studio', w: 240, h: 180, colors: [INK, T, SK, W], draw: (c) =>
    `<path d="M78 34L92 12H148L162 34Z" fill="${c[0]}"/><rect x="10" y="32" width="220" height="138" rx="18" fill="${c[0]}"/><rect x="10" y="66" width="220" height="62" fill="${c[1]}"/><circle cx="120" cy="100" r="54" fill="${c[3]}"/><circle cx="120" cy="100" r="42" fill="${c[0]}"/><circle cx="120" cy="100" r="27" fill="${c[2]}"/><circle cx="110" cy="90" r="8" fill="${c[3]}"/><rect x="184" y="44" width="28" height="13" rx="4" fill="${c[3]}"/>` },
  { id: 'megaphone', name: 'Megaphone', group: 'illustration', tags: 'announcement marketing news loud', w: 260, h: 200, colors: [T, INK, L, W], draw: (c) =>
    `<path d="M66 122H98L112 182H80Z" fill="${c[1]}"/><path d="M50 66H92V126H50A30 30 0 0 1 50 66Z" fill="${c[1]}"/><path d="M92 66L186 20V172L92 126Z" fill="${c[0]}"/><ellipse cx="186" cy="96" rx="15" ry="76" fill="${c[3]}" stroke="${c[0]}" stroke-width="6"/><path d="M216 62L246 46M220 96H254M216 130L246 146" stroke="${c[2]}" stroke-width="9" stroke-linecap="round"/>` },
  { id: 'record', name: 'Vinyl record', group: 'illustration', tags: 'music sound dj party disc', w: 220, h: 220, colors: [INK, T, L, '#33423C'], draw: (c) =>
    `<circle cx="110" cy="110" r="106" fill="${c[0]}"/>${[92, 78, 64].map((r) => `<circle cx="110" cy="110" r="${r}" fill="none" stroke="${c[3]}" stroke-width="2.5"/>`).join('')}<circle cx="110" cy="110" r="42" fill="${c[1]}"/><path d="M68 110A42 42 0 0 1 152 110Z" fill="${c[2]}"/><circle cx="110" cy="110" r="7" fill="${c[0]}"/>` },
  { id: 'noodles', name: 'Noodle bowl', group: 'illustration', tags: 'food restaurant ramen asian lunch', w: 260, h: 220, colors: ['#E9546B', L, W, G, INK], draw: (c) =>
    `<path d="M168 14L120 104M196 22L138 106" stroke="${c[4]}" stroke-width="8" stroke-linecap="round"/><ellipse cx="130" cy="106" rx="112" ry="28" fill="${c[1]}"/><path d="M46 104Q66 84 86 104T126 104T166 104T206 104" fill="none" stroke="${c[2]}" stroke-width="7" stroke-linecap="round"/><ellipse cx="86" cy="96" rx="27" ry="17" fill="${c[2]}"/><circle cx="86" cy="96" r="10" fill="${c[1]}"/><path d="M150 82L186 78L190 100L158 104Z" fill="${c[3]}"/><path d="M14 106H246A116 92 0 0 1 172 200H88A116 92 0 0 1 14 106Z" fill="${c[0]}"/><rect x="82" y="196" width="96" height="16" rx="6" fill="${c[4]}"/><path d="M40 142H220" stroke="${c[2]}" stroke-width="6" stroke-dasharray="14 12"/>` },
  { id: 'house', name: 'House', group: 'illustration', tags: 'home real estate property building', w: 240, h: 220, colors: [L, T, G, W, INK], draw: (c) =>
    `<rect x="164" y="34" width="26" height="54" fill="${c[4]}"/><path d="M120 12L226 104H14Z" fill="${c[1]}"/><path d="M40 98H200V208H40Z" fill="${c[0]}"/><path d="M100 208V146A20 20 0 0 1 140 146V208Z" fill="${c[2]}"/><rect x="56" y="122" width="30" height="34" fill="${c[3]}"/><rect x="154" y="122" width="30" height="34" fill="${c[3]}"/><path d="M71 122V156M56 139H86M169 122V156M154 139H184" stroke="${c[4]}" stroke-width="3"/><circle cx="131" cy="178" r="3.500" fill="${c[0]}"/><path d="M8 210H232" stroke="${c[2]}" stroke-width="10" stroke-linecap="round"/>` },
  { id: 'bulb', name: 'Bright idea', group: 'illustration', tags: 'lightbulb innovation think creative', w: 200, h: 240, colors: [L, INK, T], draw: (c) =>
    `<path d="M100 44A56 56 0 0 1 132 146C126 152 124 160 124 170H76C76 160 74 152 68 146A56 56 0 0 1 100 44Z" fill="${c[0]}"/><path d="M84 168V126L100 138L116 126V168" fill="none" stroke="${c[1]}" stroke-width="5" stroke-linejoin="round"/><rect x="76" y="176" width="48" height="12" rx="6" fill="${c[1]}"/><rect x="80" y="194" width="40" height="12" rx="6" fill="${c[1]}"/><path d="M100 26V8M38 50L24 38M162 50L176 38M24 104H8M176 104H192" stroke="${c[2]}" stroke-width="8" stroke-linecap="round"/>` },
  { id: 'palette', name: 'Paint palette', group: 'illustration', tags: 'art creative draw colour studio', w: 240, h: 200, colors: ['#F2D3AC', G, T, L, '#E9546B', INK], draw: (c) =>
    `<path d="M120 12C186 12 232 50 232 98C232 138 196 140 174 136C152 132 142 146 150 162C158 180 142 190 118 188C54 186 8 150 8 98C8 48 56 12 120 12Z" fill="${c[0]}"/><circle cx="60" cy="84" r="17" fill="${c[1]}"/><circle cx="102" cy="50" r="17" fill="${c[2]}"/><circle cx="154" cy="52" r="17" fill="${c[3]}"/><circle cx="192" cy="90" r="17" fill="${c[4]}"/><circle cx="72" cy="134" r="17" fill="${c[5]}"/>` },
  { id: 'runner', name: 'Trainer shoe', group: 'illustration', tags: 'sport fitness run shoe product fashion', w: 280, h: 160, colors: ['#E9546B', W, INK, L], draw: (c) =>
    `<path d="M22 36C40 48 66 46 84 26L100 18C118 58 156 82 206 88C248 93 262 108 262 126H20C12 98 14 62 22 36Z" fill="${c[0]}"/><path d="M18 84C40 104 74 104 100 126H20C16 110 16 96 18 84Z" fill="${c[3]}"/><path d="M112 46L136 32M126 60L150 46M142 72L166 60" stroke="${c[1]}" stroke-width="7" stroke-linecap="round"/><path d="M14 124H266V134A14 14 0 0 1 252 148H28A14 14 0 0 1 14 134Z" fill="${c[1]}"/><path d="M14 138H266" stroke="${c[2]}" stroke-width="7"/>` },

  { id: 'st-smile', name: 'Smiley', group: 'sticker', tags: 'happy face emoji', w: 120, h: 120, colors: [L, INK], draw: (c) => `<g transform="translate(10 10)">${cut(shapePath('circle'), c[0])}${smile(50, 44, 1, c[1])}</g>` },
  { id: 'st-heart', name: 'Heart', group: 'sticker', tags: 'love like valentine', w: 120, h: 120, colors: ['#E9546B', RO], draw: (c) => `<g transform="translate(10 10)">${cut(shapePath('heart'), c[0])}<path d="M16 32C16 22 22 18 29 18" fill="none" stroke="${c[1]}" stroke-width="7" stroke-linecap="round"/></g>` },
  { id: 'st-sun', name: 'Sunny', group: 'sticker', tags: 'sun weather happy summer', w: 120, h: 120, colors: [T, L, INK], draw: (c) => `<g transform="translate(10 10)">${cut(shapePath('burst'), c[0])}<circle cx="50" cy="50" r="32" fill="${c[1]}"/>${smile(50, 46, 0.7, c[2])}</g>` },
  { id: 'st-bolt', name: 'Lightning', group: 'sticker', tags: 'bolt energy fast power', w: 100, h: 130, colors: [L, T], draw: (c) => `<g transform="translate(10 10)">${cut('M46 0L4 62H34L26 110L76 42H44L58 0Z', c[0])}<path d="M44 12L18 54" stroke="${c[1]}" stroke-width="5" stroke-linecap="round"/></g>` },
  { id: 'st-new', name: 'Star badge', group: 'sticker', tags: 'new award best badge', w: 120, h: 120, colors: [G, L], draw: (c) => `<g transform="translate(10 10)">${cut(shapePath('seal'), c[0])}<path transform="translate(24 23) scale(.52)" d="${shapePath('star')}" fill="${c[1]}"/></g>` },
  { id: 'st-check', name: 'Check badge', group: 'sticker', tags: 'done verified approve yes', w: 120, h: 120, colors: [G, W], draw: (c) => `<g transform="translate(10 10)">${cut(shapePath('circle'), c[0])}<path d="M28 52L44 68L74 34" fill="none" stroke="${c[1]}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></g>` },
  { id: 'st-flame', name: 'Flame', group: 'sticker', tags: 'fire hot trending', w: 110, h: 130, colors: [T, L], draw: (c) => `<g transform="translate(10 10)">${cut('M44 0C48 26 88 40 88 72A43 40 0 0 1 2 72C2 52 14 44 18 28C26 34 30 40 30 46C40 34 44 18 44 0Z', c[0])}<path d="M46 52C50 66 64 70 64 86A19 18 0 0 1 26 86C26 72 40 68 46 52Z" fill="${c[1]}"/></g>` },
  { id: 'st-chat', name: 'Hello bubble', group: 'sticker', tags: 'speech chat talk message', w: 120, h: 120, colors: [LI, INK], draw: (c) => `<g transform="translate(10 10)">${cut(shapePath('speech'), c[0])}<circle cx="28" cy="40" r="7" fill="${c[1]}"/><circle cx="50" cy="40" r="7" fill="${c[1]}"/><circle cx="72" cy="40" r="7" fill="${c[1]}"/></g>` },
  { id: 'st-cloud', name: 'Rain cloud', group: 'sticker', tags: 'weather rain sky', w: 120, h: 130, colors: [SK, '#2F6F9F'], draw: (c) => `<g transform="translate(10 4)">${cut(shapePath('cloud'), c[0])}<path d="M32 96L26 110M54 96L48 110M76 96L70 110" stroke="${c[1]}" stroke-width="7" stroke-linecap="round"/></g>` },
  { id: 'st-flower', name: 'Daisy', group: 'sticker', tags: 'flower spring cute', w: 120, h: 120, colors: [RO, L, INK], draw: (c) => `<g transform="translate(10 10)">${cut(shapePath('flower'), c[0])}<circle cx="50" cy="50" r="19" fill="${c[1]}"/>${smile(50, 47, 0.45, c[2])}</g>` },
  { id: 'st-gift', name: 'Gift', group: 'sticker', tags: 'present birthday holiday', w: 120, h: 120, colors: ['#E9546B', L], draw: (c) => `<g transform="translate(10 10)">${cut('M4 30H96V52H90V100H10V52H4Z', c[0])}<path d="M43 30H57V100H43Z" fill="${c[1]}"/><path d="M50 30C20 26 24 0 42 8C50 12 50 22 50 30C50 22 50 12 58 8C76 0 80 26 50 30Z" fill="none" stroke="${c[1]}" stroke-width="7"/></g>` },
  { id: 'st-pin', name: 'Map pin', group: 'sticker', tags: 'location place travel', w: 110, h: 130, colors: [T, W], draw: (c) => `<g transform="translate(10 10)">${cut('M45 110C16 76 4 60 4 42A41 41 0 0 1 86 42C86 60 74 76 45 110Z', c[0])}<circle cx="45" cy="42" r="16" fill="${c[1]}"/></g>` },

  { id: 'rays', name: 'Sun rays', group: 'decor', tags: 'burst radial retro background', w: 300, h: 300, colors: [L], draw: (c) => `<path d="${range(16).map((i) => `M150 150L${polar(150, 150, 150, i * 22.5 - 5)}A150 150 0 0 1 ${polar(150, 150, 150, i * 22.5 + 5)}Z`).join('')}" fill="${c[0]}"/>` },
  { id: 'half-rays', name: 'Rising sun', group: 'decor', tags: 'burst radial retro sun', w: 300, h: 150, colors: [T, L], draw: (c) => `<path d="${range(11).map((i) => `M150 150L${polar(150, 150, 148, 180 + i * 18 - 4.5)}A148 148 0 0 1 ${polar(150, 150, 148, 180 + i * 18 + 4.5)}Z`).join('')}" fill="${c[0]}"/><path d="M82 150A68 68 0 0 1 218 150Z" fill="${c[1]}"/>` },
  { id: 'rainbow', name: 'Nested arches', group: 'decor', tags: 'rainbow arch retro', w: 260, h: 130, colors: [T, L, M, G], draw: (c) => c.map((k, i) => `<path d="M${n(14 + i * 27)} 130A${n(116 - i * 27)} ${n(116 - i * 27)} 0 0 1 ${n(246 - i * 27)} 130" fill="none" stroke="${k}" stroke-width="22"/>`).join('') },
  { id: 'rings', name: 'Ripple rings', group: 'decor', tags: 'circle concentric target', w: 200, h: 200, colors: [G], draw: (c) => range(5).map((i) => `<circle cx="100" cy="100" r="${18 + i * 19}" fill="none" stroke="${c[0]}" stroke-width="5"/>`).join('') },
  { id: 'squiggle', name: 'Squiggle', group: 'decor', tags: 'wave line hand drawn underline', w: 300, h: 50, colors: [T], draw: (c) => `<path d="M8 25Q28 0 48 25T88 25T128 25T168 25T208 25T248 25T292 25" fill="none" stroke="${c[0]}" stroke-width="9" stroke-linecap="round"/>` },
  { id: 'brush', name: 'Brush underline', group: 'decor', tags: 'stroke highlight underline marker', w: 300, h: 40, colors: [L], draw: (c) => `<path d="M6 24C70 8 180 4 294 12C286 18 262 20 246 21C262 22 276 24 284 28C200 24 92 28 30 38C22 36 20 33 28 30C16 30 8 28 6 24Z" fill="${c[0]}"/>` },
  { id: 'loop', name: 'Loop arrow', group: 'decor', tags: 'arrow curly hand drawn', w: 220, h: 120, colors: [INK], draw: (c) => `<path d="M8 96C60 104 108 92 112 56C114 32 88 26 82 46C74 74 128 92 202 40M176 34L206 37L198 66" fill="none" stroke="${c[0]}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` },
  { id: 'confetti', name: 'Confetti', group: 'decor', tags: 'party celebration dots', w: 300, h: 300, colors: [G, T, L, LI], draw: (c) => {
    const r = scatter(41)
    return range(46).map((i) => {
      const x = n(12 + r() * 276), y = n(12 + r() * 276), a = Math.round(r() * 180), k = c[i % c.length]
      return i % 3 === 0 ? `<circle cx="${x}" cy="${y}" r="5" fill="${k}"/>` : i % 3 === 1 ? `<rect x="-8" y="-3.500" width="16" height="7" transform="translate(${x} ${y}) rotate(${a})" fill="${k}"/>` : `<path transform="translate(${x} ${y}) rotate(${a})" d="M-10 0Q-5 -8 0 0T10 0" fill="none" stroke="${k}" stroke-width="4" stroke-linecap="round"/>`
    }).join('') } },
  { id: 'sparkles', name: 'Sparkles', group: 'decor', tags: 'shine star magic twinkle', w: 160, h: 160, colors: [L], draw: (c) => `<path transform="translate(8 40) scale(1)" d="${shapePath('sparkle')}" fill="${c[0]}"/><path transform="translate(98 6) scale(.54)" d="${shapePath('sparkle')}" fill="${c[0]}"/><path transform="translate(110 102) scale(.38)" d="${shapePath('sparkle')}" fill="${c[0]}"/>` },
  { id: 'corner', name: 'Corner bracket', group: 'decor', tags: 'frame border photo', w: 100, h: 100, colors: [INK], draw: (c) => `<path d="M6 94V6H94" fill="none" stroke="${c[0]}" stroke-width="9"/>` },
  { id: 'wreath', name: 'Leaf wreath', group: 'decor', tags: 'botanical frame wedding circle', w: 300, h: 300, colors: [G, M], draw: (c) => `<circle cx="150" cy="150" r="118" fill="none" stroke="${c[0]}" stroke-width="3"/>${range(24).map((i) => { const [x, y] = polar(150, 150, 118, i * 15).split(' ').map(Number); return leaf(x, y, 40, 11, i * 15 + (i % 2 ? 42 : 138), i % 2 ? c[0] : c[1]) }).join('')}` },
  { id: 'wave', name: 'Wave divider', group: 'decor', tags: 'footer section curve', w: 400, h: 80, colors: [G], draw: (c) => `<path d="M0 34C60 0 120 0 200 30C280 60 340 56 400 22V80H0Z" fill="${c[0]}"/>` },
  { id: 'steps', name: 'Stepped blocks', group: 'decor', tags: 'geometric pixel stairs', w: 200, h: 200, colors: [G, L, T], draw: (c) => `<path d="M0 0H50V50H100V100H150V150H200V200H0Z" fill="${c[0]}"/><rect x="50" width="50" height="50" fill="${c[1]}"/><rect x="100" y="50" width="50" height="50" fill="${c[2]}"/>` },
  { id: 'bauhaus', name: 'Geometric tiles', group: 'decor', tags: 'geometric abstract modern pattern', w: 300, h: 300, colors: [G, L, T, LI, INK], draw: (c) =>
    `<rect width="100" height="100" fill="${c[0]}"/><path d="M0 0A100 100 0 0 1 100 100H0Z" fill="${c[1]}"/><rect x="100" width="100" height="100" fill="${c[3]}"/><circle cx="150" cy="50" r="34" fill="${c[4]}"/><rect x="200" width="100" height="100" fill="${c[2]}"/><path d="M200 0H300L200 100Z" fill="${c[4]}"/><rect y="100" width="100" height="100" fill="${c[2]}"/><path d="M0 150A50 50 0 0 1 100 150Z" fill="${c[1]}"/><path d="M0 200A50 50 0 0 1 100 200Z" fill="${c[4]}"/><rect x="100" y="100" width="100" height="100" fill="${c[1]}"/><path d="M200 100A100 100 0 0 0 100 200H200Z" fill="${c[0]}"/><rect x="200" y="100" width="100" height="100" fill="${c[4]}"/><path d="M250 112L288 150L250 188L212 150Z" fill="${c[3]}"/><rect y="200" width="100" height="100" fill="${c[4]}"/><circle cx="50" cy="250" r="34" fill="${c[2]}"/><circle cx="50" cy="250" r="15" fill="${c[1]}"/><rect x="100" y="200" width="100" height="100" fill="${c[3]}"/><path d="M100 200L200 300H100Z" fill="${c[0]}"/><rect x="200" y="200" width="100" height="100" fill="${c[1]}"/><path d="M200 300A100 100 0 0 1 300 200V300Z" fill="${c[2]}"/>` },

  { id: 'p-dots', name: 'Dot grid', group: 'pattern', tags: 'dots grid', w: 300, h: 300, colors: [G], draw: (c) => `<path d="${range(10).flatMap((y) => range(10).map((x) => `M${x * 30 + 15} ${y * 30 + 10}a5 5 0 0 1 0 10a5 5 0 0 1 0 -10Z`)).join('')}" fill="${c[0]}"/>` },
  { id: 'p-stripes', name: 'Diagonal stripes', group: 'pattern', tags: 'lines', w: 300, h: 300, colors: [L], draw: (c) => `<path d="${range(10).map((i) => i * 60).filter((x) => x < 600).map((x) => { const a = Math.min(x, 300), b = Math.min(x + 30, 300); return x < 300 ? `M${a} 0H${b}L0 ${b}V${a}Z` : `M300 ${x - 300}V${x - 270}L${x - 270} 300H${x - 300}Z` }).join('')}" fill="${c[0]}"/>` },
  { id: 'p-check', name: 'Checkerboard', group: 'pattern', tags: 'squares retro', w: 300, h: 300, colors: [INK], draw: (c) => `<path d="${range(8).flatMap((y) => range(8).filter((x) => (x + y) % 2 === 0).map((x) => `M${x * 37.5} ${y * 37.5}h37.500v37.500h-37.500Z`)).join('')}" fill="${c[0]}"/>` },
  { id: 'p-waves', name: 'Waves', group: 'pattern', tags: 'water lines', w: 300, h: 300, colors: ['#2F6F9F'], draw: (c) => `<path d="${range(9).map((i) => `M0 ${20 + i * 32}Q25 ${i * 32} 50 ${20 + i * 32}T100 ${20 + i * 32}T150 ${20 + i * 32}T200 ${20 + i * 32}T250 ${20 + i * 32}T300 ${20 + i * 32}`).join('')}" fill="none" stroke="${c[0]}" stroke-width="6"/>` },
  { id: 'p-plus', name: 'Plus signs', group: 'pattern', tags: 'cross grid', w: 300, h: 300, colors: [T], draw: (c) => `<path d="${range(6).flatMap((y) => range(6).map((x) => `M${x * 50 + 25} ${y * 50 + 14}v22M${x * 50 + 14} ${y * 50 + 25}h22`)).join('')}" fill="none" stroke="${c[0]}" stroke-width="6" stroke-linecap="round"/>` },
  { id: 'p-scales', name: 'Scallops', group: 'pattern', tags: 'fish scale arches', w: 300, h: 300, colors: [M, G], draw: (c) => `<rect width="300" height="300" fill="${c[0]}"/><path d="${range(8).flatMap((y) => range(y % 2 ? 5 : 6).map((x) => `M${x * 60 + (y % 2 ? 0 : -30)} ${y * 37.5 + 34}a30 30 0 0 1 60 0`)).join('')}" fill="none" stroke="${c[1]}" stroke-width="5"/>` },
  { id: 'p-grid', name: 'Line grid', group: 'pattern', tags: 'graph paper squares', w: 300, h: 300, colors: ['#CBD5D0'], draw: (c) => `<path d="${range(11).map((i) => `M${i * 30} 0V300M0 ${i * 30}H300`).join('')}" fill="none" stroke="${c[0]}" stroke-width="2"/>` },
  { id: 'p-triangles', name: 'Triangles', group: 'pattern', tags: 'geometric', w: 300, h: 300, colors: [LI, INK], draw: (c) => range(2).map((k) => `<path d="${range(6).flatMap((y) => range(6).filter((x) => (x + y) % 2 === k).map((x) => (k ? `M${x * 50} ${y * 50}h50v50Z` : `M${x * 50} ${y * 50}v50h50Z`))).join('')}" fill="${c[k]}"/>`).join('') },
]

ART.push(...MORE_ART, ...PLUS_ART)

const byId = new Map(ART.map((a) => [a.id, a]))
export const getArt = (id: string): ArtDef => byId.get(id) ?? ART[0]

export function artSvg(id: string, colors?: string[]): string {
  const a = getArt(id)
  const c = a.colors.map((d, i) => colors?.[i] ?? d)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${a.w}" height="${a.h}" viewBox="0 0 ${a.w} ${a.h}">${a.draw(c)}</svg>`
}

export const artUrl = (id: string, colors?: string[]): string => `data:image/svg+xml,${encodeURIComponent(artSvg(id, colors))}`

/** The greens in the artwork, swapped for the logo's purples and pinks. */
const BRANDED: Record<string, string> = { '#0B7A5B': '#7100D6', '#075F46': '#4B00A8', '#5DB295': '#A000E8', '#B5E3C8': '#DCC8FF', '#16211D': '#1B1226' }
/** Artwork for the interface itself. What people insert keeps its own colours. */
export const brandArtUrl = (id: string): string => artUrl(id, getArt(id).colors.map((c) => BRANDED[c.toUpperCase()] ?? c))
