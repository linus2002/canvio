/**
 * Plays an interactive project. Used as it is by the preview, by published pages and by downloaded HTML files, so it
 * imports nothing. Everything from the project is shown as a picture or as plain text, and links are checked:
 * nothing a person typed is ever read as HTML or run as code.
 */
export const STYLE = `
:host,.play{display:block;position:relative;width:100%;height:100%}
.play{display:flex;flex-direction:column;overflow:hidden;background:#150a1c;color:#fff;font:500 14px/1.4 Poppins,system-ui,sans-serif;outline:none;-webkit-tap-highlight-color:transparent}
.play *{box-sizing:border-box}
.room{position:relative;flex:1;min-height:0;overflow:hidden}
.stage{position:absolute;overflow:hidden;background:#fff}
.page{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden}
.page>img.back{position:absolute;left:0;top:0;width:100%;height:100%}
.layer{position:absolute;pointer-events:none}
.layer .move,.layer img{display:block;width:100%;height:100%}
.layer img{user-select:none;-webkit-user-drag:none}
.layer.acts,.layer.block{pointer-events:auto}
.layer.acts{cursor:pointer;border-radius:8px}
.layer.acts:hover .move{filter:brightness(1.06)}
.off{visibility:hidden;pointer-events:none!important}
:focus-visible{outline:3px solid #fff;outline-offset:2px;box-shadow:0 0 0 6px #7100d6}
.bar{display:flex;align-items:center;gap:6px;height:48px;padding:0 10px;background:#1f1029}
.bar button,.tool{display:inline-grid;place-items:center;min-width:36px;height:36px;padding:0 9px;border:0;border-radius:9px;background:none;color:#fff;font:inherit;font-size:13px;cursor:pointer}
.bar button:hover:not(:disabled){background:#ffffff26}
.bar button:disabled{opacity:.4;cursor:default}
.bar svg{width:18px;height:18px}
.count{min-width:58px;text-align:center;font-size:13px;font-variant-numeric:tabular-nums}
.meter{flex:1;height:5px;border-radius:3px;background:#ffffff33;overflow:hidden}
.meter i{display:block;height:100%;border-radius:3px;background:#ff4fcb;transition:width .3s}
.gap{flex:1}
.menu{position:absolute;left:10px;bottom:54px;z-index:30;width:min(300px,calc(100% - 20px));max-height:min(420px,70%);overflow:auto;padding:6px;border-radius:12px;background:#fff;color:#2a1140;box-shadow:0 12px 40px #0007}
.menu h3{margin:10px 10px 4px;font-size:12px;font-weight:600;color:#6b5a7a}
.menu button{display:block;width:100%;padding:8px 10px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer}
.menu button:hover{background:#f6eefb}.menu button[aria-current]{background:#f0e2fa;color:#5a00b0;font-weight:600}
.over{position:absolute;inset:0;z-index:20;display:grid}
.over>.shade{position:absolute;inset:0;border:0;background:#000}
.sheet{position:absolute;overflow:hidden;background:#fff;box-shadow:0 20px 60px #0008}
.cross{position:absolute;right:10px;top:10px;z-index:5;display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:50%;background:#1f1029d9;color:#fff;cursor:pointer}
.cross svg{width:18px;height:18px}
.zoom{position:absolute;inset:24px;margin:auto;max-width:calc(100% - 48px);max-height:calc(100% - 48px);object-fit:contain;border-radius:8px}
.tip{position:absolute;z-index:40;max-width:280px;padding:8px 12px;border-radius:9px;background:#1f1029;color:#fff;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 6px 24px #0006;pointer-events:none}
.ask{position:relative;margin:auto;width:min(380px,calc(100% - 32px));padding:22px;border-radius:16px;background:#fff;color:#2a1140;box-shadow:0 20px 60px #0008}
.ask p{margin:0 0 18px;white-space:pre-wrap;overflow-wrap:anywhere}
.ask div{display:flex;justify-content:flex-end;gap:8px}
.ask button{height:38px;padding:0 16px;border:1px solid #cdbfd8;border-radius:10px;background:#fff;color:#2a1140;font:inherit;cursor:pointer}
.ask button.yes{border-color:#7100d6;background:#7100d6;color:#fff}
.media{position:relative;width:100%;height:100%;overflow:hidden}
.media video,.media iframe{display:block;width:100%;height:100%;border:0;object-fit:cover;background:#000}
.sound{display:flex;align-items:center;gap:4%;width:100%;height:100%;padding:0 4%}
.sound button{flex:none;display:grid;place-items:center;border:0;border-radius:50%;color:#fff;cursor:pointer}
.sound button svg{width:45%;height:45%}
.sound span{flex:1;min-width:0}
.sound b{display:block;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sound input{display:block;width:100%;margin:2% 0 0;cursor:pointer}
.deck{position:absolute;inset:0;overflow:hidden}
.deck.tall{overflow:hidden auto;background:#fff;color:#2a1140}
.below{position:absolute;left:0;right:0;padding:12px 12px 28px;display:grid;gap:12px}
.below:empty{display:none}
.not{display:none!important}
.q{--good:#14683c;--bad:#a3211b;width:100%;height:100%;overflow:hidden auto;padding:1em;font-weight:400;line-height:1.35;text-align:left;overflow-wrap:anywhere;scrollbar-width:thin}
.below .q{height:auto}
.q .hold{position:sticky;bottom:0;padding-bottom:.5em;background:inherit}
.q p{margin:0}
.q button,.q input,.q textarea,.q select{font:inherit;color:inherit}
.q button{cursor:pointer}
.q :focus-visible{outline:.14em solid var(--c);outline-offset:.1em;box-shadow:0 0 0 .28em #fff}
.qt{font-weight:600;font-size:1.12em;line-height:1.28}
.qh{font-size:.82em;opacity:.85;margin-top:.25em!important}
.qa{margin-top:.75em;display:grid;gap:.5em}
.qa.two{grid-template-columns:1fr 1fr}
.opt{position:relative;display:flex;align-items:center;gap:.65em;min-height:2.6em;padding:.5em .8em;border:.07em solid color-mix(in srgb,currentColor 45%,transparent);border-radius:.55em;cursor:pointer}
.opt:hover{background:color-mix(in srgb,var(--c) 8%,transparent)}
.opt input{flex:none;appearance:none;position:relative;width:1.15em;height:1.15em;margin:0;border:.09em solid #6d6478;border-radius:50%;background:#fff;cursor:pointer}
.opt input[type=checkbox]{border-radius:.22em}
.opt input:checked{border-color:var(--c);background:var(--c);box-shadow:inset 0 0 0 .2em #fff}
.opt input[type=checkbox]:checked{box-shadow:none}
.opt input[type=checkbox]:checked::after{content:'';position:absolute;left:.32em;top:.1em;width:.26em;height:.52em;border:solid var(--on);border-width:0 .14em .14em 0;transform:rotate(45deg)}
.q select.in{appearance:none;padding-right:2em;background-color:#fff;background-repeat:no-repeat;background-image:linear-gradient(45deg,transparent 50%,#1b1226 50%),linear-gradient(-45deg,transparent 50%,#1b1226 50%);background-position:calc(100% - 1.1em) 52%,calc(100% - .74em) 52%;background-size:.37em .37em}
.opt:has(:checked){border-color:var(--c);box-shadow:inset 0 0 0 .07em var(--c);background:color-mix(in srgb,var(--c) 11%,transparent)}
.opt.pic{flex-wrap:wrap;align-content:flex-start;padding:.5em}
.opt.pic img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:.35em;user-select:none}
.opt.pic span{flex:1}
.opt.yes{border-color:var(--good);box-shadow:inset 0 0 0 .07em var(--good)}
.opt.no{border-color:var(--bad);box-shadow:inset 0 0 0 .07em var(--bad)}
.opt .say{margin-left:auto;flex:none;font-weight:600;font-size:.8em;padding:.1em .5em;border-radius:.4em;background:#e6f5ec;color:var(--good)}
.opt.no .say{background:#fdeceb;color:var(--bad)}
.q .in{width:100%;min-height:2.6em;padding:.4em .7em;border:.07em solid color-mix(in srgb,currentColor 55%,transparent);border-radius:.5em;background:#fff;color:#1b1226}
.q textarea.in{min-height:5.6em;resize:vertical;display:block}
.gapt{line-height:2.5}
.gapt .in{display:inline-block;width:7em;min-height:0;height:2em;margin:0 .15em;vertical-align:middle}
.pair{display:grid;grid-template-columns:1fr 1.1fr;gap:.6em;align-items:center}
.row{display:flex;align-items:center;gap:.5em;min-height:2.6em;padding:.2em .3em .2em .8em;border:.07em solid color-mix(in srgb,currentColor 45%,transparent);border-radius:.55em}
.row span{flex:1}
.row button,.sq{flex:none;display:grid;place-items:center;width:2em;height:2em;padding:0;border:0;border-radius:.4em;background:color-mix(in srgb,var(--c) 12%,transparent)}
.row button:disabled,.sq:disabled{opacity:.35;cursor:default}
.row svg,.sq svg{width:1em;height:1em}
.q .go{min-height:2.5em;padding:.3em 1.2em;border:0;border-radius:.55em;background:var(--c);color:var(--on);font-weight:600}
.q .plain{min-height:2.5em;padding:.3em 1em;border:.07em solid currentColor;border-radius:.55em;background:none;font-weight:500}
.q .go:disabled,.q .plain:disabled{opacity:.5;cursor:default}
.qe{margin-top:.6em!important;padding:.45em .7em;border-radius:.45em;background:#fdeceb;color:var(--bad);font-size:.85em;font-weight:500}
.qf{display:flex;flex-wrap:wrap;gap:.6em;align-items:center;margin-top:.75em}
.qr{flex:1 1 100%;padding:.55em .8em;border-radius:.5em;background:#e6f5ec;color:#0f3d24;font-size:.88em}
.qr.no{background:#fdeceb;color:#651410}
.qr b{font-weight:600}
.qe:empty,.qr:empty,.qh:empty{display:none}
.big{font-size:2.3em;font-weight:600;line-height:1.1}
.track{height:.5em;border-radius:.25em;background:color-mix(in srgb,currentColor 18%,transparent);overflow:hidden;margin:.6em 0}
.track i{display:block;height:100%;border-radius:.25em;background:var(--c);transition:width .4s}
.rev{margin:.9em 0 0;padding:0;list-style:none;display:grid;gap:.6em;font-size:.86em}
.rev li{padding:.6em .8em;border-radius:.5em;background:color-mix(in srgb,currentColor 7%,transparent)}
.rev b{display:block;font-weight:600}
.card{display:grid;place-items:center;width:100%;min-height:6.5em;padding:1em;border:.07em solid color-mix(in srgb,currentColor 35%,transparent);border-radius:.8em;background:color-mix(in srgb,var(--c) 9%,transparent);font-size:1.15em!important;font-weight:500!important;text-align:center;white-space:pre-wrap}
.card.back{background:var(--c);color:var(--on)!important}
.card img{max-width:100%;max-height:7em;border-radius:.4em;object-fit:contain}
.card small{font-size:.62em;font-weight:400;opacity:.85}
.fc{display:flex;flex-direction:column;gap:.7em}
.fc .card{flex:1}
.fc .line{display:flex;align-items:center;gap:.5em;flex-wrap:wrap}
.fc .line .mid{flex:1;text-align:center;font-size:.85em}
details{border:.07em solid color-mix(in srgb,currentColor 40%,transparent);border-radius:.6em}
details+details{margin-top:.5em}
summary{padding:.65em .9em;font-weight:600;cursor:pointer;border-radius:.6em}
summary::marker{color:var(--c)}
details p{padding:0 .9em .8em;white-space:pre-wrap}
.num{display:grid;align-content:center;justify-items:center;text-align:center}
.num .n{font-size:3.4em;font-weight:600;line-height:1.05;color:var(--c);font-variant-numeric:tabular-nums}
.ch{display:flex;flex-direction:column}
.ch ul{flex:1;min-height:0;margin:.8em 0 0;padding:0;list-style:none;display:flex}
.ch li{position:relative;cursor:default;border-radius:.3em}
.ch .bar1{background:var(--c);transition:opacity .15s}
.ch ul:hover li:not(:hover) .bar1{opacity:.45}
.ch .v{font-weight:600;font-size:.8em;font-variant-numeric:tabular-nums}
.ch .t{font-size:.78em}
.ch ul.col{align-items:stretch;gap:3%}
.ch ul.col li{flex:1;min-width:0;display:flex;flex-direction:column;text-align:center}
.ch ul.col .room1{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;border-bottom:.07em solid color-mix(in srgb,currentColor 40%,transparent)}
.ch ul.col .bar1{width:70%;max-width:3.2em;border-radius:.2em .2em 0 0;min-height:.1em}
.ch ul.row1{flex-direction:column;justify-content:space-around;gap:.35em}
.ch ul.row1 li{display:grid;grid-template-columns:30% 1fr;gap:.6em;align-items:center}
.ch ul.row1 .room1{display:flex;align-items:center;gap:.4em;border-left:.07em solid color-mix(in srgb,currentColor 40%,transparent)}
.ch ul.row1 .bar1{height:1.15em;border-radius:0 .2em .2em 0;min-width:.1em}
.steps{margin:.3em 0 0;padding:0;list-style:none;display:grid;gap:.4em}
.steps button{display:flex;align-items:center;gap:.7em;width:100%;min-height:2.5em;padding:.3em .8em;border:0;border-radius:.5em;background:color-mix(in srgb,var(--c) 8%,transparent);text-align:left}
.steps button[aria-current]{box-shadow:inset 0 0 0 .1em var(--c)}
.steps .dot{flex:none;display:grid;place-items:center;width:1.5em;height:1.5em;border-radius:50%;border:.1em solid currentColor}
.steps .dot.on{border-color:var(--good);background:var(--good);color:#fff}
.steps .dot svg{width:.9em;height:.9em}
.clock{min-width:52px;padding:4px 8px;border-radius:8px;background:#ffffff22;text-align:center;font-size:13px;font-variant-numeric:tabular-nums}
.clock.low{background:#ffdf9e;color:#4a2b00}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (prefers-reduced-motion:reduce){.meter i,.track i{transition:none}}
`

const ICONS = {
  prev: 'M15 18l-6-6 6-6', next: 'M9 18l6-6-6-6', menu: 'M4 6h16M4 12h16M4 18h16', full: 'M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5', small: 'M3 8h5V3M21 8h-5V3M16 21v-5h5M8 21v-5H3',
  cross: 'M6 6l12 12M18 6L6 18', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', tick: 'M5 12l5 5L20 7', back: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3', play: 'M7 4l13 8-13 8z', pause: 'M7 5v14M17 5v14',
}

/** An address that may be opened, or null. Only the web, email and phone: never `javascript:` or `data:`. */
export function safeUrl(v) {
  const s = typeof v === 'string' ? v.trim() : ''
  if (!s) return null
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`); return ['http:', 'https:', 'mailto:', 'tel:'].includes(u.protocol) && (u.protocol.length < 6 || u.protocol === 'https:' ? u.hostname || !u.protocol.startsWith('http') : true) ? u.href : null } catch { return null }
}

/** The player address of a YouTube or Vimeo video, or null. No other site is ever put in a frame. */
export function videoFrame(v) {
  const s = safeUrl(v)
  if (!s) return null
  const u = new URL(s), host = u.hostname.replace(/^(www|m|music)\./, '')
  const tube = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' || host === 'youtube-nocookie.com' ? u.searchParams.get('v') ?? /^\/(?:embed|shorts|live)\/([^/]+)/.exec(u.pathname)?.[1] : null
  if (tube && /^[\w-]{6,20}$/.test(tube)) return `https://www.youtube-nocookie.com/embed/${tube}`
  const reel = host === 'vimeo.com' || host === 'player.vimeo.com' ? /^\/(?:video\/)?(\d{5,12})/.exec(u.pathname)?.[1] : null
  return reel ? `https://player.vimeo.com/video/${reel}` : null
}

/* Answers. Marking is written here once, and the server uses it too. */

const plain = (v) => String(v ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
const numeric = (v) => { const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.'); return s === '' ? NaN : Number(s) }
/** A text with gaps, written as `The sky is [blue|azure].`: the words around the gaps, and what fits in each. */
export function gapText(text) {
  const all = String(text ?? '').split(/\[([^\]]*)\]/)
  return { parts: all.filter((_, i) => i % 2 === 0), gaps: all.filter((_, i) => i % 2).map((g) => g.split('|').map((x) => x.trim()).filter(Boolean)) }
}
/** Whether there is an answer at all. */
export function filled(b, v) {
  if (v === undefined || v === null) return false
  if (b.type === 'blanks') return Array.isArray(v) && gapText(b.text).gaps.every((_, i) => plain(v[i]))
  if (b.type === 'match') return (b.pairs ?? []).every((p) => v[p.id])
  if (b.type === 'many' || b.type === 'file') return Array.isArray(v) && v.length > 0
  if (b.type === 'order') return Array.isArray(v) && v.length > 0
  return plain(v) !== ''
}
/** What is wrong with the form of an answer, in words, or null. */
export function oddity(b, v) {
  if (!filled(b, v)) return null
  if (b.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim())) return 'Write an email address, such as name@example.com.'
  if (b.type === 'number') {
    const n = numeric(v), min = b.min ?? null, max = b.max ?? null
    if (Number.isNaN(n)) return 'Write a number.'
    if (min !== null && n < min) return `Write ${min} or more.`
    if (max !== null && n > max) return `Write ${max} or less.`
  }
  return null
}
export const canGrade = (b) => b.kind === 'question' && !!b.graded && !['long', 'file', 'email', 'date'].includes(b.type)
/** Points for an answer. Gaps and pairs count one by one; anything else is right or not. */
export function grade(b, v) {
  const of = canGrade(b) ? Math.max(0, Number(b.points ?? 1) || 0) : 0
  if (!canGrade(b)) return { right: false, points: 0, of }
  const share = (list, ok) => (list.length ? list.filter(ok).length / list.length : 0), good = (b.options ?? []).filter((o) => o.right).map((o) => o.id)
  let s = 0
  if (b.type === 'one' || b.type === 'list') s = good.includes(v) ? 1 : 0
  else if (b.type === 'many') s = Array.isArray(v) && good.length > 0 && v.length === good.length && good.every((g) => v.includes(g)) ? 1 : 0
  else if (b.type === 'number') s = (b.answers ?? []).some((a) => numeric(a) === numeric(v)) ? 1 : 0
  else if (b.type === 'short') s = plain(v) && (b.answers ?? []).some((a) => plain(a) === plain(v)) ? 1 : 0
  else if (b.type === 'blanks') s = share(gapText(b.text).gaps, (() => { let i = -1; return (g) => { i++; return g.some((a) => plain(a) === plain(v?.[i])) } })())
  else if (b.type === 'match') s = share(b.pairs ?? [], (p) => !!v?.[p.id] && plain((b.pairs ?? []).find((x) => x.id === v[p.id])?.right) === plain(p.right))
  else if (b.type === 'order') s = Array.isArray(v) && (b.options ?? []).length > 0 && (b.options ?? []).every((o, i) => v[i] === o.id) ? 1 : 0
  return { right: s === 1, points: Math.round(of * s * 100) / 100, of }
}
/** Whether a question is asked, given the answers so far. One that depends on another needs that one's answer. */
export function isAsked(b, blocks, answers, deep = 0) {
  if (!b.when?.id) return true
  const on = blocks.get(b.when.id), v = answers.get(b.when.id)
  if (!on || deep > 20 || !isAsked(on, blocks, answers, deep + 1)) return !on
  return b.when.is ? (Array.isArray(v) ? v.includes(b.when.is) : v === b.when.is || plain(v) === plain(b.when.is)) : filled(on, v)
}
/** Everything that was asked, marked. `met` leaves out questions on paths that were not taken. */
export function tally(blocks, answers, met = () => true) {
  const rows = [...blocks].filter(([id, b]) => b.kind === 'question' && met(id) && isAsked(b, blocks, answers)).map(([id, b]) => ({ id, b, v: answers.get(id), ...grade(b, answers.get(id)) }))
  const of = rows.reduce((n, r) => n + r.of, 0), points = Math.round(rows.reduce((n, r) => n + r.points, 0) * 100) / 100
  return { rows, points, of, share: of ? points / of : null }
}
/** An answer in words, for a review or a table. */
export function inWords(b, v) {
  if (!filled(b, v) && b.type !== 'blanks' && b.type !== 'match') return ''
  const name = (id) => (b.options ?? []).find((o) => o.id === id)?.text ?? ''
  if (b.type === 'one' || b.type === 'list') return name(v)
  if (b.type === 'many') return v.map(name).join(', ')
  if (b.type === 'file') return v.map((f) => f.name).join(', ')
  if (b.type === 'order') return v.map((id, i) => `${i + 1}. ${name(id)}`).join('  ')
  if (b.type === 'blanks') return (v ?? []).map((x) => x || '-').join(', ')
  if (b.type === 'match') return (b.pairs ?? []).map((p) => `${p.left}: ${(b.pairs ?? []).find((x) => x.id === v?.[p.id])?.right ?? '-'}`).join('; ')
  return String(v)
}
export function rightWords(b) {
  const good = (b.options ?? []).filter((o) => o.right).map((o) => o.text)
  if (b.type === 'one' || b.type === 'list' || b.type === 'many') return good.join(', ')
  if (b.type === 'order') return (b.options ?? []).map((o, i) => `${i + 1}. ${o.text}`).join('  ')
  if (b.type === 'blanks') return gapText(b.text).gaps.map((g) => g[0] ?? '').join(', ')
  if (b.type === 'match') return (b.pairs ?? []).map((p) => `${p.left}: ${p.right}`).join('; ')
  return (b.answers ?? [])[0] ?? ''
}
const shuffled = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
/** Black or white, whichever reads better on a colour. */
const onColor = (c) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c ?? ''); if (!m) return '#fff'; const [r, g, b] = m.slice(1).map((h) => { const v = parseInt(h, 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#1b1226' : '#fff' }

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'text') n.textContent = v
    else if (k === 'style') Object.assign(n.style, v)
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else n.setAttribute(k, v === true ? '' : String(v))
  }
  n.append(...kids.filter(Boolean))
  return n
}
const icon = (name, solid) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: solid ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v)
  p.setAttribute('d', ICONS[name])
  s.append(p)
  return s
}
const px = (n) => `${n}px`
const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/**
 * Starts a project inside `host`. Returns a handle with `go(pageId)`, `state()` and `destroy()`.
 * `opts.files` turns a file's key into an address; `opts.on(kind, data)` hears what people do; `opts.wide` listens for
 * keys on the whole document; `opts.start` is the page to begin with.
 */
export function play(host, show, opts = {}) {
  const view = host.ownerDocument.defaultView, doc = host.ownerDocument
  const file = (key) => (typeof key === 'string' ? opts.files?.[key] : undefined), tell = (kind, data = {}) => { try { opts.on?.(kind, data) } catch { /* Counting must never stop the show. */ } }
  const calm = () => view.matchMedia('(prefers-reduced-motion: reduce)').matches
  const spec = show.play ?? {}, pages = new Map(show.pages.map((p) => [p.id, p])), run = show.pages.filter((p) => !p.popup && !p.hidden), paged = [...run]
  if (!run.length) run.push(...show.pages.filter((p) => !p.popup).slice(0, 1))
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  const off = [], listen = (target, type, fn, o) => { target.addEventListener(type, fn, o); off.push(() => target.removeEventListener(type, fn, o)) }

  const live = el('div', { class: 'sr', role: 'status', 'aria-live': 'polite' })
  const stage = el('div', { class: 'stage' }), below = el('div', { class: 'below' }), deck = el('div', { class: 'deck' }, stage, below), room = el('div', { class: 'room' }, deck)
  const root = el('div', { class: 'play', tabindex: -1, role: 'region', 'aria-label': show.title || 'Interactive project', 'aria-roledescription': 'interactive project' }, room, live)
  shadow.replaceChildren(el('style', { text: STYLE }), root)

  let at = -1, node = null, began = false, gone = false, hold = 0, sound = null, tip = null
  const trail = [], nodes = new Map(), overs = []

  /* What has been answered and seen. It is kept here and not in the pages, which may not have been opened yet. */
  const blocks = new Map(show.pages.flatMap((p) => p.layers.filter((l) => l.block).map((l) => [l.id, l.block]))), pageOf = new Map(show.pages.flatMap((p) => p.layers.map((l) => [l.id, p])))
  const answers = new Map(), checked = new Set(), seen = new Set(), known = new Map(), orders = new Map(), controls = new Map(), told = new Set()
  let result = null, closes = 0, ticking = 0
  const asked = (id) => isAsked(blocks.get(id), blocks, answers)
  const questions = (p) => p.layers.filter((l) => l.block?.kind === 'question' && asked(l.id))
  /** Questions this person meets: on pages they saw, and on pages everybody passes when people turn the pages themselves. */
  const met = (id) => { const p = pageOf.get(id); return seen.has(p.id) || (spec.nav !== 'buttons' && paged.includes(p)) }
  const asking = () => show.pages.flatMap((p) => questions(p)).filter((l) => met(l.id))
  const unfinished = () => asking().flatMap((l) => { const v = answers.get(l.id), why = filled(l.block, v) ? oddity(l.block, v) : l.block.required ? 'Please answer this one.' : null; return why ? [{ id: l.id, why }] : [] })
  const pageDone = (p) => seen.has(p.id) && questions(p).every((l) => (!l.block.required && !canGrade(l.block)) || (!l.block.tell || !canGrade(l.block) ? filled(l.block, answers.get(l.id)) : checked.has(l.id)))
  const saveUp = () => { if (spec.remember) try { opts.keep?.write({ v: 1, answers: result?.kept ? [] : [...answers], checked: [...checked], seen: [...seen], known: [...known].map(([k, x]) => [k, [...x]]) }) } catch { /* Kept in memory only. */ } }
  function recall() {
    try {
      const k = spec.remember ? opts.keep?.read() : null
      if (k?.v !== 1) return
      for (const [id, v] of k.answers ?? []) if (blocks.has(id)) answers.set(id, v)
      for (const id of k.checked ?? []) if (blocks.has(id)) checked.add(id)
      for (const id of k.seen ?? []) if (pages.has(id)) seen.add(id)
      for (const [id, x] of k.known ?? []) known.set(id, new Set(x))
    } catch { /* A new start. */ }
  }
  /** Shows and hides what depends on answers, and brings every list and count up to date. */
  function refresh() {
    for (const n of nodes.values()) for (const i of n.layers.values()) if (i.l.block?.when) { const on = asked(i.l.id); i.box.classList.toggle('not', !on); i.wrap?.classList.toggle('not', !on) }
    for (const c of controls.values()) c.look?.()
    saveUp()
  }
  const fresh = () => { if (spec.mix) { const at = paged.flatMap((p, i) => (p.layers.some((l) => l.block?.kind === 'question') ? [i] : [])), mixed = shuffled(at.map((i) => paged[i])), out = [...paged]; at.forEach((i, k) => { out[i] = mixed[k] }); run.splice(0, run.length, ...out) } }
  if (paged.length) fresh()
  recall()

  /* Pages */

  /** One page with its elements. It is kept, so answers and played videos are still there when people come back. */
  function build(p) {
    const made = nodes.get(p.id)
    if (made) return made
    const box = el('div', { class: 'page', 'data-page': p.id, style: { width: px(p.w), height: px(p.h), background: p.color || '#fff' } }), layers = new Map()
    if (file(p.back)) box.append(el('img', { class: 'back', src: file(p.back), alt: p.alt ?? '', draggable: 'false' }))
    const n = { page: p, box, layers, runs: [] }
    for (const l of p.layers) layers.set(l.id, layer(n, l))
    for (const l of layers.values()) { box.append(l.box); if (l.l.block?.when && !asked(l.l.id)) l.box.classList.add('not') }
    nodes.set(p.id, n)
    return n
  }

  function layer(n, l) {
    const acts = l.act ?? [], click = acts.filter((a) => a.on === 'click'), hover = acts.filter((a) => a.on === 'hover'), move = el('div', { class: 'move', style: { transformOrigin: `${px(l.cx)} ${px(l.cy)}` } }), loop = el('div', { class: 'move', style: { transformOrigin: `${px(l.cx)} ${px(l.cy)}` } })
    const box = el('div', { class: 'layer', 'data-id': l.id, style: { left: px(l.x), top: px(l.y), width: px(l.w), height: px(l.h), ...(l.blend ? { mixBlendMode: l.blend } : {}) } }, move)
    const item = { l, n, box, move, loop, media: null, shown: !l.hidden, anims: [] }
    move.append(loop)
    const make = l.block && CONTROLS[l.block.kind]
    if (make) { box.classList.add('block'); item.control = make(item, l.block); loop.append(item.control) } else if (file(l.pic)) loop.append(el('img', { src: file(l.pic), alt: click.length || hover.length ? '' : l.alt ?? '', draggable: 'false' }))
    if (!make && (click.length || hover.length)) {
      const link = click.length === 1 && click[0].do === 'url' && !click[0].ask
      box.classList.add('acts')
      for (const [k, v] of Object.entries({ tabindex: 0, role: link ? 'link' : 'button', 'aria-label': l.alt || l.name || LABELS[(click[0] ?? hover[0]).do] || 'Button' })) box.setAttribute(k, v)
      const press = () => { if (click.length) for (const a of click) act(a, item); else for (const a of hover) flip(a, item) }
      // What only answers to hovering does nothing more when a mouse clicks it; screen readers and keys have no other way.
      box.addEventListener('click', (e) => { e.stopPropagation(); if (!e.detail || click.length) press() })
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); press() } })
    }
    if (hover.length) {
      let over = false
      const enter = () => { if (!over) { over = true; for (const a of hover) act(a, item) } }, leave = () => { if (over) { over = false; for (const a of hover) undo(a, item) } }
      box.addEventListener('pointerenter', (e) => { touched = e.pointerType === 'touch'; if (!touched) enter() })
      box.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') leave() })
      // On a touch screen there is nothing to hover with, so a tap does it and a second tap takes it back.
      if (!click.length) box.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') { touched = true; if (over) leave(); else enter() } })
      box.addEventListener('focus', () => { if (box.matches(':focus-visible')) enter() })
      box.addEventListener('blur', leave)
    }
    return item
  }
  let touched = false
  const flip = (a, item) => { if (item.flipped) undo(a, item); else act(a, item); item.flipped = !item.flipped }

  /* Movement. Each list holds evenly spaced moments: across, down, size, turn, and how solid it is. */

  const frames = (m, back) => { const f = m.f.map(([x, y, s, r, o]) => ({ transform: `translate(${x}px,${y}px) scale(${s}) rotate(${r}deg)`, opacity: o })); return back ? f.reverse() : f }
  function move(item, which, done) {
    const m = item.l[which]
    if (calm() || !m) { done?.(); return }
    const a = item.move.animate(frames(m), { duration: m.ms, fill: 'both' })
    item.anims.push(a)
    a.onfinish = () => { if (which === 'out') a.cancel(); done?.() }
  }
  function loop(item) {
    const m = item.l.loop
    if (!m || calm()) return
    item.anims.push(item.loop.animate(frames(m), { duration: m.ms, delay: m.wait ?? 0, iterations: Infinity }))
  }
  function still(item) { for (const a of item.anims.splice(0)) a.cancel() }

  function set(item, on, quiet) {
    if (item.shown === on) return
    item.shown = on
    item.wrap?.classList.toggle('not', !on || !asked(item.l.id))
    still(item)
    if (on) {
      item.box.classList.remove('off')
      if (!quiet) { if (item.l.in) move(item, 'in', () => did(item)); else if (!calm()) item.move.animate([{ opacity: 0 }, { opacity: 1 }], 180); loop(item) }
      item.media?.show?.()
    } else {
      item.media?.pause?.()
      const end = () => { if (!item.shown) item.box.classList.add('off') }
      if (quiet || calm()) end(); else if (item.l.out) move(item, 'out', end); else item.move.animate([{ opacity: 1 }, { opacity: 0 }], 150).finished.then(end, end)
    }
  }

  /** Puts a page back to how it starts, and sets it going. */
  function start(n, wait = 0) {
    for (const item of n.layers.values()) {
      still(item)
      item.flipped = false
      item.move.style.opacity = ''
      item.shown = !item.l.hidden
      item.box.classList.toggle('off', !item.shown)
      if (!item.shown) continue
      if (item.l.in && !calm()) { item.move.style.opacity = '0'; n.runs.push(view.setTimeout(() => { item.move.style.opacity = ''; move(item, 'in', () => did(item)) }, wait)) }
      loop(item)
    }
    n.runs.push(view.setTimeout(() => {
      const acts = [...n.layers.values()].flatMap((i) => (i.l.act ?? []).filter((a) => a.on === 'enter' || (a.on === 'load' && !began)).map((a) => [a, i]))
      began = true
      for (const [a, i] of acts) act(a, i)
      for (const i of n.layers.values()) if (i.shown) i.media?.begin?.()
    }, wait))
  }
  function rest(n) {
    for (const t of n.runs.splice(0)) view.clearTimeout(t)
    for (const i of n.layers.values()) { still(i); i.media?.pause?.() }
  }

  /* What elements do */

  function did(item) { for (const a of item.l.act ?? []) if (a.on === 'done') act(a, item) }
  const about = (a, item) => (a.ids?.length ? a.ids.map((i) => item.n.layers.get(i)).filter(Boolean) : [item])

  function act(a, item, sure) {
    if (gone) return
    if (a.ask && !sure) return ask(a.ask, () => act(a, item, true))
    if (a.on === 'click') tell('click', { page: item.n.page.id, id: item.l.id, do: a.do })
    hush()
    switch (a.do) {
      case 'next': if (held()) return; closeAll(); return step(1)
      case 'prev': closeAll(); return step(-1)
      case 'first': closeAll(); return go(0)
      case 'back': closeAll(); return back()
      case 'restart': closeAll(); return restart()
      case 'page': { const i = run.findIndex((p) => p.id === a.page); if (i >= 0) { closeAll(); go(i) } else if (pages.get(a.page)?.popup) popup(a.page); else if (pages.has(a.page)) { closeAll(); aside(pages.get(a.page)) } return }
      case 'section': { const i = run.findIndex((p) => p.section && p.section === a.section); if (i >= 0) { closeAll(); go(i) } return }
      case 'url': { const u = safeUrl(a.url); if (u) view.open(u, /^https?:/.test(u) ? '_blank' : '_self', 'noopener,noreferrer'); return }
      case 'show': return about(a, item).forEach((i) => set(i, true))
      case 'hide': return about(a, item).forEach((i) => set(i, false))
      case 'toggle': return about(a, item).forEach((i) => set(i, !i.shown))
      case 'sound': return hear(a)
      case 'video': return about(a, item).forEach((i) => { if (i.media?.toggle) { set(i, true); i.media.toggle() } })
      case 'play': return about(a, item).forEach((i) => { set(i, true, true); still(i); move(i, 'in', () => { if (i !== item) did(i) }); loop(i) })
      case 'stop': return about(a, item).forEach(still)
      case 'tip': return hint(a.text, item.box)
      case 'popup': return popup(a.page)
      case 'zoom': return about(a, item).slice(0, 1).forEach((i) => enlarge(i))
      case 'close': return shut()
    }
  }
  /** Leaving an element takes back what hovering over it did. */
  function undo(a, item) {
    if (a.do === 'tip') hush()
    else if (a.do === 'show' || a.do === 'hide') about(a, item).forEach((i) => set(i, a.do === 'hide'))
    else if (a.do === 'toggle') act({ ...a, on: 'hover' }, item)
    else if (a.do === 'play') about(a, item).forEach((i) => { if (!i.l.loop) still(i) })
  }
  function hear(a) {
    const url = file(a.assetId), same = sound?.key === a.assetId && !sound?.el.paused
    sound?.el.pause()
    sound = null
    if (!url || same) return
    const s = new view.Audio(url)
    sound = { key: a.assetId, el: s }
    // A browser may refuse sound until the page has been clicked once.
    s.play().catch(() => undefined)
  }
  function hint(text, near) {
    if (!text) return
    tip = el('div', { class: 'tip', role: 'tooltip', text })
    root.append(tip)
    const r = near.getBoundingClientRect(), b = root.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight
    const top = r.top - b.top - h - 10
    Object.assign(tip.style, { left: px(Math.max(8, Math.min(b.width - w - 8, r.left - b.left + r.width / 2 - w / 2))), top: px(top < 8 ? Math.min(b.height - h - 8, r.bottom - b.top + 10) : top) })
    live.textContent = text
  }
  function hush() { tip?.remove(); tip = null }

  /* On top of the page */

  function raise(name, o = {}) {
    const from = shadow.activeElement, over = el('div', { class: 'over', role: o.alert ? 'alertdialog' : 'dialog', 'aria-modal': 'true', 'aria-label': name, tabindex: -1 }), shade = el('div', { class: 'shade', style: { opacity: o.shade ?? 0.6 } })
    const entry = { over, close: () => { const i = overs.indexOf(entry); if (i < 0) return; overs.splice(i, 1); o.onClose?.(); over.remove(); from?.focus?.({ preventScroll: true }) } }
    if (o.outside !== false) shade.addEventListener('click', entry.close)
    over.append(shade)
    over.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return
      const all = [...over.querySelectorAll('button,a[href],input,select,textarea,video,iframe,[tabindex="0"]')].filter((x) => !x.disabled && !x.closest('.off')), i = all.indexOf(shadow.activeElement)
      if (!all.length) e.preventDefault()
      else if (e.shiftKey && i <= 0) { e.preventDefault(); all.at(-1).focus() } else if (!e.shiftKey && i === all.length - 1) { e.preventDefault(); all[0].focus() }
    })
    overs.push(entry)
    room.append(over)
    return entry
  }
  const shut = () => overs.at(-1)?.close(), closeAll = () => { while (overs.length) shut() }
  const cross = (entry) => el('button', { class: 'cross', type: 'button', 'aria-label': 'Close', onclick: entry.close }, icon('cross'))

  function popup(id) {
    const p = pages.get(id)
    if (!p || overs.some((o) => o.id === id)) return
    seen.add(id)
    const s = p.popup ?? {}, n = build(p), entry = raise(p.name || 'Popup', { shade: s.shade, outside: s.outside, onClose: () => { rest(n); n.box.remove(); fits.delete(fit) } })
    entry.id = id
    const sheet = el('div', { class: 'sheet', style: { borderRadius: s.place === 'full' ? '0' : px(s.radius ?? 16) } }, n.box)
    entry.over.append(sheet)
    if (s.cross !== false) sheet.append(cross(entry))
    const fit = () => {
      const r = room.getBoundingClientRect(), full = s.place === 'full', pad = full ? 0 : Math.min(24, r.width * 0.04), base = size.k || 1
      const k = Math.min((r.width - pad * 2) / p.w, (r.height - pad * 2) / p.h, full ? Infinity : Math.max(base, Math.min(1, (r.width * 0.9) / p.w))), w = p.w * k, h = p.h * k, mid = (a, b) => (a - b) / 2
      const x = s.place === 'left' ? 0 : s.place === 'right' ? r.width - w : mid(r.width, w), y = s.place === 'top' ? 0 : s.place === 'bottom' ? r.height - h : mid(r.height, h)
      Object.assign(sheet.style, { left: px(x), top: px(y), width: px(w), height: px(h) })
      n.box.style.transform = `scale(${k})`
    }
    fits.add(fit)
    fit()
    refresh()
    if (!calm() && s.move !== 'none') {
      const far = { left: 'translateX(-100%)', right: 'translateX(100%)', top: 'translateY(-100%)' }[s.place] ?? 'translateY(60%)'
      sheet.animate([{ opacity: 0, transform: s.move === 'pop' ? 'scale(.85)' : s.move === 'slide' ? far : 'none' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' })
    }
    start(n)
    entry.over.focus({ preventScroll: true })
    tell('view', { page: id, popup: true })
  }
  function enlarge(item) {
    if (!file(item.l.pic)) return
    const entry = raise(item.l.alt || 'Picture', { shade: 0.85 }), img = el('img', { class: 'zoom', src: file(item.l.pic), alt: item.l.alt ?? '', onclick: entry.close })
    entry.over.append(img, cross(entry))
    if (!calm()) img.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], 200)
    entry.over.focus({ preventScroll: true })
  }
  function ask(text, yes) {
    const entry = raise('Please confirm', { alert: true }), ok = el('button', { class: 'yes', type: 'button', text: 'Continue', onclick: () => { entry.close(); yes() } })
    entry.over.append(el('div', { class: 'ask' }, el('p', { text }), el('div', {}, el('button', { type: 'button', text: 'Cancel', onclick: entry.close }), ok)))
    ok.focus()
  }

  /* Going from page to page */

  const size = { k: 1 }, fits = new Set()
  function fitStage() {
    if (!node) return
    const r = { width: room.clientWidth, height: room.clientHeight }, { w, h } = node.page
    let k = Math.min(r.width / w, r.height / h) || 1
    // Words in a control that would be too small to read move below the page, at a size of their own.
    const words = [...node.layers.values()].filter((i) => i.control && i.l.block.size), tall = words.length > 0 && Math.min(...words.map((i) => i.l.block.size)) * k < 11.5 && r.width < 760
    if (tall) k = r.width / w
    stack(node, tall ? words : [], h * k)
    size.k = k
    Object.assign(stage.style, { left: px((r.width - w * k) / 2), top: px(tall ? 0 : (r.height - h * k) / 2), width: px(w * k), height: px(h * k) })
    for (const n of nodes.values()) if (n.box.parentNode === stage) n.box.style.transform = `scale(${n === node ? k : Math.min((w * k) / n.page.w, (h * k) / n.page.h)})`
    for (const f of fits) f()
  }
  function stack(n, items, top) {
    const now = items.length > 0
    deck.classList.toggle('tall', now)
    below.style.top = px(top)
    for (const other of nodes.values()) for (const i of other.layers.values()) {
      if (!i.wrap || (other === n && now)) continue
      i.loop.append(i.control); i.control.style.fontSize = px(i.l.block.size); i.wrap.remove(); i.wrap = null
    }
    for (const i of items) {
      if (i.wrap) continue
      i.wrap = el('div', { class: i.shown && asked(i.l.id) ? '' : 'not' }, i.control)
      i.control.style.fontSize = '15px'
      below.append(i.wrap)
    }
  }
  const step = (d) => { if (at < 0) return d < 0 ? back() : go(0); const i = at + d; if (i >= 0 && i < run.length) go(i); else if (i >= run.length) finish() }
  function back() { const last = trail.pop(); if (last === undefined) return at > 0 ? go(at - 1, { keep: true }) : undefined; turn(pages.get(last), run.findIndex((p) => p.id === last), -1) }
  function go(i, o = {}) { const p = run[i]; if (!p || (i === at && node)) return; if (node && !o.keep) trail.push(node.page.id); turn(p, i, at < 0 || i >= at ? 1 : -1) }
  /** A hidden page that something leads to, as in a story with side paths. */
  function aside(p) { if (node) trail.push(node.page.id); turn(p, -1, 1) }
  function restart() {
    for (const n of nodes.values()) { rest(n); n.box.remove() }
    nodes.clear()
    for (const x of [answers, checked, seen, known, orders, controls, told]) x.clear()
    view.clearInterval(ticking)
    result = null
    closes = 0
    clock.hidden = true
    below.replaceChildren()
    fresh()
    saveUp()
    trail.length = 0
    began = ended = false
    at = -1
    node = null
    turn(run[0], 0, 1)
  }
  /** Goes to a page wherever it is: in the run, beside it or on top. */
  function openPage(p) {
    if (!p || p === node?.page || overs.some((o) => o.id === p.id)) return
    const i = run.indexOf(p)
    closeAll()
    if (i >= 0) go(i); else if (p.popup) popup(p.id); else aside(p)
  }
  /** With `gate`, the questions on a page have to be answered before going on. Says so, and is true while something is missing. */
  function held(p = node?.page) {
    if (!p || (!spec.gate && p === node?.page) || result) return false
    const open = questions(p).filter((l) => { const v = answers.get(l.id), why = filled(l.block, v) ? oddity(l.block, v) : l.block.required ? 'Please answer this one first.' : null; if (why) controls.get(l.id)?.wrong?.(why); return why })
    if (open.length) controls.get(open[0].id)?.focus?.()
    return open.length > 0
  }
  let agreed = false
  /** What an element does once it is clear how it went. */
  function outcome(item) { for (const a of item?.l.act ?? []) if (result.pass !== null && a.on === (result.pass ? 'right' : 'wrong')) act(a, item) }
  /** Marks everything and shows the result where there is a place for it. Some questions are only marked by the server. */
  function complete(timed) {
    if (result) return
    view.clearInterval(ticking)
    const t = tally(blocks, answers, met)
    result = { ...t, timed: !!timed, pass: t.share === null ? null : t.share * 100 >= (spec.pass ?? 0) - 1e-9, sent: null, wait: !!opts.send && t.rows.some((r) => r.b.blind) }
    const payload = { answers: Object.fromEntries(t.rows.filter((r) => filled(r.b, r.v) || Array.isArray(r.v)).map((r) => [r.id, r.v])), points: t.points, of: t.of, pass: result.pass, timed: !!timed, seen: [...seen] }
    tell('finish', { points: t.points, of: t.of, pass: result.pass, timed: !!timed })
    const places = [...blocks].filter(([, b]) => b.kind === 'finish').map(([id]) => id), here = places.find((id) => pageOf.get(id) === node?.page) ?? places[0]
    if (here) openPage(pageOf.get(here))
    const item = here && nodes.get(pageOf.get(here).id)?.layers.get(here)
    if (opts.send) deliver(payload, item)
    refresh()
    if (item) { done(item); if (!result.wait) outcome(item) }
    else if (timed && !result.wait) { const e = raise('Time is up', { alert: true }); e.over.append(el('div', { class: 'ask' }, el('p', { text: `Time is up. ${t.of ? `You have ${t.points} of ${t.of} points.` : ''}` }), el('div', {}, el('button', { class: 'yes', type: 'button', text: 'Close', onclick: e.close })))) }
  }
  /** Sends the answers and says how that went. What could not be sent can be tried again. */
  function deliver(payload, item) {
    const r = result, retry = () => { deliver(payload, item); refresh() }
    // When the time runs out, nobody has had the chance to agree yet.
    if (opts.collect?.agree && !agreed) { Object.assign(r, { sent: 'ask', again: retry }); return }
    r.sent = 'busy'
    Promise.resolve(opts.send({ ...payload, agree: agreed })).then((back) => {
      if (result !== r) return
      const waited = r.wait
      r.sent = 'ok'; r.wait = false
      if (back) { Object.assign(r, { kept: !!back.kept, code: back.code, marked: back.rows ?? null }); if (typeof back.of === 'number') Object.assign(r, { points: back.points, of: back.of, pass: back.pass, share: back.of ? back.points / back.of : null }) }
      refresh()
      if (waited && item) outcome(item)
    }, (e) => { if (result !== r) return; Object.assign(r, { sent: 'failed', why: e?.message, again: retry }); refresh() })
  }
  function clockOn() {
    if (!spec.minutes || closes || result || !run.some((p) => questions(p).length)) return
    if (!node || !questions(node.page).length) return
    closes = Date.now() + spec.minutes * 60000
    clock.hidden = false
    const tick = () => { const left = Math.max(0, Math.ceil((closes - Date.now()) / 1000)); clock.textContent = clockOf(left); clock.classList.toggle('low', left <= 30); if (left === 60) live.textContent = 'One minute left'; if (!left) { view.clearInterval(ticking); complete(true) } }
    tick()
    ticking = view.setInterval(tick, 500)
  }
  let ended = false
  function finish() { if (!ended) { ended = true; tell('end') } }

  function turn(p, i, way) {
    view.clearTimeout(hold)
    hush()
    seen.add(p.id)
    const from = node, n = build(p), ms = Math.round((p.seconds ?? 0.6) * 1000), kind = from && from !== n && !calm() ? p.transition : 'none'
    if (from) rest(from)
    node = n
    at = i
    for (const x of [...stage.children]) if (x !== from?.box) x.remove()
    stage.append(n.box)
    fitStage()
    deck.scrollTop = 0
    clockOn()
    refresh()
    const end = () => { if (node !== n) return; stage.style.background = p.color || '#fff'; for (const x of [...stage.children]) if (x !== n.box) x.remove() }
    if (!kind || kind === 'none') end()
    else {
      const o = { duration: ms, easing: 'cubic-bezier(.65,0,.35,1)' }, side = way < 0 ? '-100%' : '100%', other = way < 0 ? '100%' : '-100%'
      const run = (e, f) => e.animate(f, o)
      const into = {
        fade: () => run(n.box, [{ opacity: 0 }, { opacity: 1 }]),
        dip: () => { run(from.box, [{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }]); stage.style.background = '#000'; return run(n.box, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }]) },
        slide: () => run(n.box, [{ translate: `${side} 0` }, { translate: '0 0' }]),
        push: () => { run(from.box, [{ translate: '0 0' }, { translate: `${other} 0` }]); return run(n.box, [{ translate: `${side} 0` }, { translate: '0 0' }]) },
        wipe: () => run(n.box, way < 0 ? [{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0)' }] : [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }]),
        zoom: () => run(n.box, [{ opacity: 0, scale: 0.8, translate: '10% 10%' }, { opacity: 1, scale: 1, translate: '0 0' }]),
      }[kind]
      const a = into?.()
      if (a) a.finished.then(end, end); else end()
    }
    start(n, kind && kind !== 'none' ? ms * 0.6 : 0)
    drawBar()
    live.textContent = i < 0 ? p.name : `${p.name || 'Page'}, ${i + 1} of ${run.length}`
    tell('view', { page: p.id, at: i })
    if (i === run.length - 1) finish()
    for (const next of [run[i + 1], run[i - 1]]) if (next && file(next.back)) new view.Image().src = file(next.back)
    if (spec.auto && i >= 0 && i < run.length - 1) hold = view.setTimeout(() => { if (!overs.length && !held()) step(1) }, (p.stay ?? 5) * 1000)
  }

  /* The bar under the page */

  const bar = el('div', { class: 'bar', role: 'group', 'aria-label': 'Controls' })
  const tool = (name, label, fn) => el('button', { type: 'button', 'aria-label': label, title: label, onclick: fn }, icon(name))
  const free = spec.nav !== 'buttons', prev = tool('prev', 'Previous page', () => step(-1)), next = tool('next', 'Next page', () => { if (!held()) step(1) }), returns = tool('back', 'Back to where you were', back), full = tool('full', 'Full screen', () => toggleFull()), count = el('span', { class: 'count' }), fill = el('i'), meter = el('div', { class: 'meter', role: 'progressbar', 'aria-label': 'Progress', 'aria-valuemin': 1, 'aria-valuemax': run.length }, fill)
  const list = tool('menu', 'All pages', () => (menu ? closeMenu() : openMenu()))
  let menu = null
  const closeMenu = () => { menu?.remove(); menu = null; list.setAttribute('aria-expanded', 'false') }
  function openMenu() {
    menu = el('div', { class: 'menu', role: 'navigation', 'aria-label': 'All pages' })
    let section
    run.forEach((p, i) => {
      if (p.section && p.section !== section) menu.append(el('h3', { text: p.section }))
      section = p.section
      menu.append(el('button', { type: 'button', text: p.name || `Page ${i + 1}`, 'aria-current': i === at ? 'page' : null, onclick: () => { closeMenu(); closeAll(); go(i); root.focus({ preventScroll: true }) } }))
    })
    root.append(menu)
    list.setAttribute('aria-expanded', 'true')
    ;(menu.querySelector('[aria-current]') ?? menu.querySelector('button'))?.focus()
  }
  const several = run.length > 1, clock = el('span', { class: 'clock', role: 'timer', 'aria-label': 'Time left', hidden: true })
  bar.append(...[spec.menu && free && several && !spec.gate ? list : null, free && several ? prev : null, several && spec.progress !== 'none' ? count : null, free && several ? next : null, several && spec.progress === 'bar' ? meter : el('span', { class: 'gap' }), clock, several ? returns : null, full].filter(Boolean))
  function drawBar() {
    count.textContent = at < 0 ? '' : `${at + 1} / ${run.length}`
    fill.style.width = `${((at < 0 ? 0 : at + 1) / run.length) * 100}%`
    meter.setAttribute('aria-valuenow', at + 1)
    prev.disabled = at === 0
    next.disabled = at === run.length - 1
    returns.disabled = !trail.length
  }
  const canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen)
  function toggleFull() { const on = doc.fullscreenElement || doc.webkitFullscreenElement; if (on) (doc.exitFullscreen ?? doc.webkitExitFullscreen).call(doc); else { const p = (host.requestFullscreen ?? host.webkitRequestFullscreen)?.call(host); p?.catch?.(() => undefined) } }
  if (!canFull) full.remove()
  if (opts.bar !== false) root.append(bar)
  listen(doc, 'fullscreenchange', () => full.replaceChildren(icon(doc.fullscreenElement ? 'small' : 'full')))

  /* Keys and swiping */

  const typing = (e) => { const t = e.composedPath?.()[0]; return t?.closest?.('input,textarea,select,video,iframe,[contenteditable]') }
  listen(opts.wide ? doc : root, 'keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape') { if (tip) hush(); else if (menu) { closeMenu(); list.focus() } else if (overs.length) { e.preventDefault(); e.stopPropagation(); shut() } return }
    if (typing(e) || !free || overs.length) return
    const on = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key]
    if (on) { e.preventDefault(); if (on < 0 || !held()) step(on) } else if (spec.gate) return; else if (e.key === 'Home') { e.preventDefault(); go(0) } else if (e.key === 'End') { e.preventDefault(); go(run.length - 1) }
  })
  let down = null
  listen(stage, 'pointerdown', (e) => { down = e.pointerType === 'touch' && !typing(e) ? { x: e.clientX, y: e.clientY } : null })
  let swiped = 0
  listen(stage, 'pointerup', (e) => { if (!down || !free) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.6) { swiped = e.timeStamp; if (dx > 0 || !held()) step(dx < 0 ? 1 : -1) } })
  // The end of a swipe is not a press on what was under the finger.
  listen(stage, 'click', (e) => { if (swiped && e.timeStamp - swiped < 80) e.stopPropagation() }, true)
  stage.style.touchAction = 'pan-y pinch-zoom'
  listen(root, 'pointerdown', (e) => { const path = e.composedPath(); if (menu && !path.includes(menu) && !path.includes(list)) closeMenu(); if (tip && e.pointerType !== 'touch') hush() })

  const watch = new view.ResizeObserver(fitStage)
  watch.observe(room)
  off.push(() => watch.disconnect())

  /* Blocks: working controls in the place of their drawing */

  const frame = (b, cls) => { const n = el('div', { class: `q ${cls}`, style: { fontSize: px(b.size), background: b.fill, color: b.ink, borderRadius: `${(b.radius ?? 0) / (b.size || 16)}em` } }); n.style.setProperty('--c', b.color); n.style.setProperty('--on', onColor(b.color)); return n }
  /** A list in the order this person sees it, which stays the same while they are here. `never` leaves out the order it was written in. */
  function ordered(id, list, mix, never) {
    if (!mix || list.length < 2) return list
    if (!orders.has(id)) { let to = shuffled(list); for (let i = 0; never && i < 20 && to.every((o, k) => o === list[k]); i++) to = shuffled(list); if (never && to.every((o, k) => o === list[k])) to = [...list.slice(1), list[0]]; orders.set(id, to) }
    return orders.get(id)
  }
  /** Whether the right answers are shown at the end. */
  const reviewed = () => [...blocks.values()].some((b) => b.kind === 'finish' && b.review)

  const CONTROLS = {
    question(item, b) {
      const id = item.l.id, name = `q-${id}`, box = frame(b, ''), title = el('p', { class: 'qt', id: `${name}-t` }, b.title, b.required ? el('span', { 'aria-hidden': 'true', text: ' *' }) : null), hint = el('p', { class: 'qh', id: `${name}-h`, text: b.hint }), area = el('div', { class: 'qa' })
      const error = el('p', { class: 'qe', id: `${name}-e`, role: 'alert' }), foot = el('div', { class: 'qf' }), verdict = el('div', { class: 'qr' }), check = el('button', { class: 'go', type: 'button', text: 'Check' })
      const tests = canGrade(b) && !!b.tell, group = { 'aria-labelledby': `${name}-t`, 'aria-describedby': `${name}-h ${name}-e` }, field = { ...group, class: 'in', 'aria-required': b.required ? 'true' : null }
      const list = b.options ?? [], pairs = b.pairs ?? [], marks = []
      const shown = () => checked.has(id) || (!!result && canGrade(b) && !b.blind && reviewed()), locked = () => checked.has(id) || !!result
      let keys = false
      const put = (v) => { if (v === undefined) answers.delete(id); else answers.set(id, v); error.textContent = ''; refresh() }
      /** Something else can follow an answer, such as the next page. Going through choices with the arrow keys is not an answer yet. */
      const settled = () => { if (tests || keys || told.has(id) || !filled(b, answers.get(id)) || oddity(b, answers.get(id))) return; told.add(id); done(item) }
      box.addEventListener('pointerdown', () => { keys = false }, true)
      box.addEventListener('keydown', (e) => { keys = e.key !== 'Enter'; if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'file') { e.preventDefault(); if (tests && !locked()) test(); else settled() } }, true)

      let fit = () => undefined
      if (b.type === 'one' || b.type === 'many') {
        const pictures = list.some((o) => file(o.assetId)), many = b.type === 'many'
        for (const [k, v] of Object.entries({ role: many ? 'group' : 'radiogroup', ...group, 'aria-required': !many && b.required ? 'true' : null })) if (v) area.setAttribute(k, v)
        if (pictures) area.classList.add('two')
        for (const o of ordered(id, list, b.shuffle)) {
          const input = el('input', { type: many ? 'checkbox' : 'radio', name, value: o.id }), say = el('span', { class: 'say', hidden: true }), row = el('label', { class: pictures ? 'opt pic' : 'opt' }, pictures && file(o.assetId) ? el('img', { src: file(o.assetId), alt: o.text ? '' : `Picture ${list.indexOf(o) + 1}`, draggable: 'false' }) : null, input, el('span', { text: o.text }), say)
          input.addEventListener('change', () => { if (many) { const on = list.filter((x) => (x === o ? input.checked : (answers.get(id) ?? []).includes(x.id))).map((x) => x.id); put(on.length ? on : undefined) } else put(o.id); settled() })
          marks.push(() => {
            const v = answers.get(id), on = many ? !!v?.includes(o.id) : v === o.id, tell = shown() && (o.right || on)
            input.checked = on; input.disabled = locked()
            row.classList.toggle('yes', shown() && !!o.right); row.classList.toggle('no', shown() && on && !o.right)
            say.hidden = !tell; say.textContent = o.right ? 'Right' : 'Not this one'
          })
          area.append(row)
        }
        fit = () => area.querySelector('input:checked,input')
      } else if (b.type === 'blanks') {
        const { parts, gaps } = gapText(b.text), line = el('p', { class: 'gapt' }), now = () => gaps.map((_, i) => answers.get(id)?.[i] ?? '')
        area.setAttribute('role', 'group'); area.setAttribute('aria-labelledby', `${name}-t`)
        parts.forEach((p, i) => {
          line.append(p)
          if (i >= gaps.length) return
          const input = el('input', { class: 'in', type: 'text', maxlength: 200, autocomplete: 'off', 'aria-label': `Gap ${i + 1} of ${gaps.length}`, 'aria-describedby': `${name}-e` })
          input.style.width = `${Math.min(16, Math.max(5, Math.max(0, ...gaps[i].map((g) => g.length)) * 0.72 + 2.2))}em`
          input.addEventListener('input', () => { const v = now(); v[i] = input.value; put(v.some((x) => x.trim()) ? v : undefined) })
          input.addEventListener('change', () => { if (i === gaps.length - 1) settled() })
          marks.push(() => { const v = now()[i]; if (input.value !== v) input.value = v; input.disabled = locked(); const ok = gaps[i].some((g) => plain(g) === plain(v)); input.style.borderColor = shown() ? `var(--${ok ? 'good' : 'bad'})` : ''; input.style.borderWidth = shown() ? '.14em' : '' })
          line.append(input)
        })
        area.append(line)
        fit = () => area.querySelector('input')
      } else if (b.type === 'match') {
        const choices = ordered(id, b.sides ?? pairs, true).filter((p, i, all) => all.findIndex((x) => plain(x.right) === plain(p.right)) === i), same = (a, c) => plain(pairs.find((p) => p.id === a)?.right) === plain(pairs.find((p) => p.id === c)?.right)
        area.setAttribute('role', 'group'); area.setAttribute('aria-labelledby', `${name}-t`)
        for (const p of pairs) {
          const s = el('select', { class: 'in', 'aria-label': `What goes with ${p.left}`, 'aria-describedby': `${name}-e` }, el('option', { value: '', text: 'Choose' }), ...choices.map((c) => el('option', { value: c.id, text: c.right }))), row = el('div', { class: 'pair' }, el('span', { text: p.left }), s)
          s.addEventListener('change', () => { const v = { ...answers.get(id) }; if (s.value) v[p.id] = s.value; else delete v[p.id]; put(Object.keys(v).length ? v : undefined); settled() })
          marks.push(() => { s.value = answers.get(id)?.[p.id] ?? ''; s.disabled = locked(); s.style.borderColor = shown() ? `var(--${s.value && same(s.value, p.id) ? 'good' : 'bad'})` : ''; s.style.borderWidth = shown() ? '.14em' : '' })
          area.append(row)
        }
        fit = () => area.querySelector('select')
      } else if (b.type === 'order') {
        const rows = new Map(), now = () => answers.get(id) ?? ordered(id, list, true, true).map((o) => o.id)
        for (const [k, v] of Object.entries({ role: 'list', ...group })) area.setAttribute(k, v)
        const shift = (o, d) => { const v = [...now()], i = v.indexOf(o.id), j = i + d; if (j < 0 || j >= v.length) return; [v[i], v[j]] = [v[j], v[i]]; put(v); const r = rows.get(o.id); (r[d < 0 ? 'up' : 'down'].disabled ? r[d < 0 ? 'down' : 'up'] : r[d < 0 ? 'up' : 'down']).focus(); live.textContent = `${o.text}, now ${j + 1} of ${v.length}` }
        for (const o of list) { const up = el('button', { type: 'button', 'aria-label': `Move ${o.text} up`, onclick: () => shift(o, -1) }, icon('up')), down = el('button', { type: 'button', 'aria-label': `Move ${o.text} down`, onclick: () => shift(o, 1) }, icon('down')); rows.set(o.id, { row: el('div', { class: 'row', role: 'listitem' }, el('span', { text: o.text }), up, down), up, down }) }
        marks.push(() => {
          const v = now()
          // Moved only when it has to be, so a button that was pressed keeps the focus.
          v.forEach((x, i) => { const r = rows.get(x); if (!r) return; if (area.children[i] !== r.row) area.insertBefore(r.row, area.children[i] ?? null); r.up.disabled = locked() || i === 0; r.down.disabled = locked() || i === v.length - 1; r.row.style.borderColor = shown() ? `var(--${list[i]?.id === x ? 'good' : 'bad'})` : '' })
        })
        fit = () => area.querySelector('button:not(:disabled)')
      } else if (b.type === 'file') {
        const input = el('input', { ...field, type: 'file', multiple: true, accept: 'image/png,image/jpeg,image/webp,image/gif,application/pdf,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/wav,.docx,.pptx,.xlsx' }), rows = el('div', { class: 'qa' }), state = el('p', { class: 'qh', role: 'status' }), now = () => answers.get(id) ?? []
        let busy = 0
        input.addEventListener('change', async () => {
          const chosen = [...input.files]
          input.value = ''
          for (const f of chosen) {
            if (now().length + busy >= 5) { wrong('Five files is the most.'); break }
            if (f.size > 10 * 1024 * 1024) { wrong(`${f.name} is larger than 10 MB.`); continue }
            busy++
            look()
            try { const got = opts.upload ? await opts.upload(id, f) : { id: `here-${Date.now()}-${busy}`, name: f.name }; if (!result && !gone) put([...now(), { id: got.id, name: f.name }]) } catch (e) { wrong(`${f.name} was not sent. ${e?.message ?? ''}`) }
            busy--
            look()
          }
          settled()
        })
        marks.push(() => {
          input.disabled = locked() || busy > 0
          state.textContent = busy ? 'Sending the file' : opts.upload || opts.send ? 'Up to five files of 10 MB each' : 'Files are only sent from the published page'
          rows.replaceChildren(...now().map((f) => el('div', { class: 'row' }, el('span', { text: f.name }), locked() ? null : el('button', { type: 'button', 'aria-label': `Remove ${f.name}`, onclick: () => { const rest = now().filter((x) => x !== f); put(rest.length ? rest : undefined); input.focus() } }, icon('cross')))))
        })
        area.append(input, state, rows)
        fit = () => input
      } else {
        const long = b.type === 'long', pickOne = b.type === 'list'
        const input = pickOne ? el('select', field, el('option', { value: '', text: 'Choose' }), ...ordered(id, list, b.shuffle).map((o) => el('option', { value: o.id, text: o.text }))) : long ? el('textarea', { ...field, maxlength: 5000 }) : el('input', { ...field, type: b.type === 'email' ? 'email' : b.type === 'date' ? 'date' : 'text', inputmode: b.type === 'number' ? 'decimal' : null, autocomplete: b.type === 'email' ? 'email' : 'off', maxlength: b.type === 'date' ? null : 500 })
        input.addEventListener(pickOne ? 'change' : 'input', () => put(input.value.trim() ? input.value : undefined))
        input.addEventListener('change', () => { const why = oddity(b, answers.get(id)); if (why) wrong(why); else { keys = false; settled() } })
        marks.push(() => { const v = answers.get(id) ?? ''; if (input.value !== v) input.value = v; input.disabled = locked() })
        area.append(input)
        fit = () => input
      }

      const wrong = (why) => { error.textContent = why }
      function test() {
        const v = answers.get(id), why = filled(b, v) ? oddity(b, v) : b.type === 'order' ? 'Move at least one of them first.' : 'Give your answer first.'
        if (why) { wrong(why); fit()?.focus(); return }
        checked.add(id)
        const g = grade(b, v)
        tell('answer', { page: item.n.page.id, id, right: g.right, points: g.points, of: g.of })
        refresh()
        live.textContent = verdict.textContent
        verdict.scrollIntoView?.({ block: 'nearest' })
        tell('done', { page: item.n.page.id, id })
        for (const a of item.l.act ?? []) if (a.on === 'done' || a.on === (g.right ? 'right' : 'wrong')) act(a, item)
      }
      check.addEventListener('click', test)
      function look() {
        for (const m of marks) m()
        const on = shown(), g = on ? grade(b, answers.get(id)) : null
        check.hidden = !tests || locked()
        check.classList.toggle('not', check.hidden)
        foot.classList.toggle('not', check.hidden && !(on && b.tell))
        verdict.classList.toggle('no', on && !g.right)
        verdict.replaceChildren()
        // At the end, the words are in the list of results; here there is no room kept for them.
        if (on && b.tell) {
          const part = g.points > 0 && !g.right, words = g.right ? b.yes || 'That is right.' : b.no || (part ? `Partly right: ${g.points} of ${g.of} points.` : 'Not quite.')
          verdict.append(el('b', { text: words }))
          if (!g.right && !['one', 'many'].includes(b.type)) verdict.append(` Right answer: ${rightWords(b)}`)
          if (b.why) verdict.append(el('span', { text: ` ${b.why}` }))
        }
      }
      foot.append(check, verdict)
      box.append(title, hint, area, error, foot)
      controls.set(id, { look, wrong, focus: () => fit()?.focus() })
      look()
      return box
    },
    finish(item, b) {
      const box = frame(b, ''), say = el('div'), error = el('p', { class: 'qe', role: 'alert' }), press = el('button', { class: 'go', type: 'button', text: b.button || 'Finish' }), foot = el('div', { class: 'qf hold' }, press)
      const box1 = el('input', { type: 'checkbox' }), tick = el('label', { class: 'opt', style: { margin: '.6em 0' } }, box1, el('span', { text: 'I agree that my answers are kept and used for this.' })), c = opts.collect
      /** Said before anything is sent: where answers go, and for how long. */
      const terms = (all) => (!opts.send || !all.length ? [] : c ? [el('p', { class: 'qh', text: [c.notice, c.line].filter(Boolean).join(' '), style: { whiteSpace: 'pre-wrap' } }), c.agree ? tick : null] : [el('p', { class: 'qh', text: opts.closed ? 'This page does not take answers any more. You can still try it.' : 'Your answers are not kept.' })])
      box1.addEventListener('change', () => { agreed = box1.checked; error.replaceChildren() })
      let was = ''
      press.addEventListener('click', () => {
        const open = unfinished()
        if (!open.length && opts.send && c?.agree && !agreed && asking().length) { error.textContent = 'Tick the box first, so your answers may be sent.'; box1.focus(); return }
        if (!open.length) return complete(false)
        error.replaceChildren(`${open.length} ${open.length === 1 ? 'question still needs' : 'questions still need'} an answer.`, ' ', el('button', { class: 'plain', type: 'button', text: open.length === 1 ? 'Take me there' : 'Take me to the first', onclick: () => { error.replaceChildren(); openPage(pageOf.get(open[0].id)); const c = controls.get(open[0].id); c?.wrong?.(open[0].why); c?.focus?.() } }))
      })
      function look() {
        const all = asking(), got = all.filter((l) => filled(l.block, answers.get(l.id))).length, now = JSON.stringify([!!result, result?.sent, result?.wait, got, all.length])
        if (now === was) return
        was = now
        error.replaceChildren()
        say.replaceChildren(el('p', { class: 'qt', text: b.title }))
        foot.replaceChildren()
        if (!result) { if (all.length) say.append(el('p', { class: 'qh', text: `${got} of ${all.length} ${all.length === 1 ? 'question' : 'questions'} answered` })); say.append(...terms(all).filter(Boolean)); box1.checked = agreed; foot.append(press); return }
        const r = result
        if (r.wait) say.replaceChildren(el('p', { class: 'qt', text: r.timed ? 'Time is up' : 'Almost done' }))
        else if (r.of) {
          const share = Math.round(r.share * 100), words = r.pass ? b.passed : b.failed
          say.replaceChildren(el('p', { class: 'big', text: `${share}%` }), el('p', { text: `${r.points} of ${r.of} points${r.timed ? '. Time is up.' : ''}` }), el('div', { class: 'track' }, el('i', { style: { width: `${share}%` } })), el('p', { class: 'qt', text: words || (spec.pass ? (r.pass ? 'You passed' : `You need ${spec.pass}% to pass`) : b.thanks) }))
          if (words && !spec.pass) say.lastChild.textContent = b.thanks || words
        } else say.replaceChildren(el('p', { class: 'qt', text: b.thanks || 'Thank you' }))
        if (r.sent === 'busy') say.append(el('p', { class: 'qh', text: 'Sending your answers' }))
        else if (r.sent === 'ok' && r.kept) say.append(el('p', { class: 'qh', text: `Your answers were received.${r.code ? ` Your reference is ${r.code}. Give it to the maker of this page if you want your answers deleted.` : ''}` }))
        else if (r.sent === 'ok') say.append(el('p', { class: 'qh', text: 'Your answers were not kept.' }))
        else if (r.sent === 'ask') { say.append(...terms(all).filter(Boolean)); foot.append(el('button', { class: 'go', type: 'button', text: 'Send my answers', onclick: () => { if (agreed) r.again(); else { error.textContent = 'Tick the box first, so your answers may be sent.'; box1.focus() } } })) }
        else if (r.sent === 'failed') { say.append(el('p', { class: 'qe', role: 'alert', text: `Your answers could not be sent. ${r.why ?? ''}` })); foot.append(el('button', { class: 'go', type: 'button', text: 'Send again', onclick: r.again })) }
        else if (opts.note && all.length) say.append(el('p', { class: 'qh', text: opts.note }))
        if (b.again && r.sent !== 'busy' && !r.wait) foot.append(el('button', { class: 'plain', type: 'button', text: 'Try again', onclick: restart }))
        // The server's marks count when there are any: only it knows the answers to some questions.
        const rows = r.marked ?? r.rows.filter((x) => canGrade(x.b)).map((x) => ({ ...x, yours: inWords(x.b, x.v), good: rightWords(x.b), why: x.b.why }))
        if (b.review && r.of && !r.wait) say.append(el('ul', { class: 'rev' }, ...rows.map((x) => el('li', {}, el('b', { text: blocks.get(x.id)?.title }), el('span', { text: `${x.right ? 'Right' : x.points ? 'Partly right' : 'Wrong'}. Your answer: ${x.yours || 'none'}.${x.right ? '' : ` Right answer: ${x.good}.`}${x.why ? ` ${x.why}` : ''}` })))))
      }
      box.append(say, error, foot)
      controls.set(item.l.id, { look, focus: () => press.focus() })
      look()
      return box
    },
    flash(item, b) {
      const id = item.l.id, cards = ordered(id, b.cards ?? [], b.shuffle), box = frame(b, 'fc'), face = el('button', { class: 'card', type: 'button' }), where = el('span', { class: 'mid', role: 'status' })
      const mine = () => known.get(id) ?? known.set(id, new Set()).get(id)
      let i = 0, back = false
      const show = (n, side = false) => { i = (n + cards.length) % cards.length; back = side; look() }
      const further = () => { const open = (k) => !mine().has(cards[k].id); for (let d = 1; d <= cards.length; d++) { const k = (i + d) % cards.length; if (open(k)) return show(k) } look(); if (!told.has(id)) { told.add(id); done(item) } }
      const prevCard = el('button', { class: 'sq', type: 'button', 'aria-label': 'Previous card', onclick: () => show(i - 1) }, icon('prev')), nextCard = el('button', { class: 'sq', type: 'button', 'aria-label': 'Next card', onclick: () => show(i + 1) }, icon('next'))
      const again = el('button', { class: 'plain', type: 'button', text: 'Still learning', onclick: () => { mine().delete(cards[i].id); saveUp(); further() } }), got = el('button', { class: 'go', type: 'button', text: 'I know it', onclick: () => { mine().add(cards[i].id); saveUp(); further() } }), over = el('button', { class: 'plain', type: 'button', text: 'Start over', onclick: () => { mine().clear(); told.delete(id); saveUp(); show(0) } })
      face.addEventListener('click', () => { back = !back; look(); if (!calm()) face.animate([{ transform: 'rotateX(70deg)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], 180); live.textContent = back ? cards[i].back : cards[i].front })
      function look() {
        const c = cards[i], all = cards.length > 0 && cards.every((x) => mine().has(x.id))
        if (!c) { face.textContent = 'No cards yet'; face.disabled = true; return }
        where.textContent = all ? `You know all ${cards.length} cards` : `Card ${i + 1} of ${cards.length}${mine().size ? `, ${mine().size} known` : ''}`
        face.classList.toggle('back', back)
        face.replaceChildren(el('span', {}, !back && file(c.assetId) ? el('img', { src: file(c.assetId), alt: '' }) : null, el('span', { text: back ? c.back : c.front, style: { display: 'block' } }), el('small', { text: back ? 'Press to see the front' : 'Press to turn it over' })))
        over.classList.toggle('not', !mine().size)
      }
      box.append(el('p', { class: 'qt', text: b.title }), face, el('div', { class: 'line' }, prevCard, where, nextCard), el('div', { class: 'line' }, again, got, over))
      look()
      return box
    },
    fold(item, b) {
      const box = frame(b, ''), opened = new Set()
      if (b.title) box.append(el('p', { class: 'qt', text: b.title, style: { marginBottom: '.6em' } }))
      const all = (b.items ?? []).map((x) => el('details', {}, el('summary', { text: x.title }), el('p', { text: x.text })))
      all.forEach((d, i) => d.addEventListener('toggle', () => { if (!d.open) return; opened.add(i); if (b.single) for (const o of all) if (o !== d) o.open = false; if (opened.size === all.length && !told.has(item.l.id)) { told.add(item.l.id); done(item) } }))
      box.append(...all)
      return box
    },
    stat(item, b) {
      const words = (v) => `${b.before ?? ''}${Number(v).toLocaleString(undefined, { minimumFractionDigits: b.decimals ?? 0, maximumFractionDigits: b.decimals ?? 0 })}${b.after ?? ''}`, n = el('p', { class: 'n', 'aria-hidden': 'true', text: words(b.value) }), box = frame(b, 'num')
      let run = 0
      const stop = () => { view.cancelAnimationFrame(run); run = 0; n.textContent = words(b.value) }
      const count = () => {
        stop()
        const ms = (b.seconds ?? 1.5) * 1000, from = b.from ?? 0
        if (calm() || !ms) return done(item)
        const t0 = view.performance.now(), tick = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3; n.textContent = words(from + (b.value - from) * e); if (k < 1) run = view.requestAnimationFrame(tick); else { run = 0; done(item) } }
        run = view.requestAnimationFrame(tick)
      }
      item.media = { pause: stop, begin: count, show: count }
      box.append(n, el('p', { class: 'sr', text: words(b.value) }), el('p', { text: b.title }))
      return box
    },
    chart(item, b) {
      const rows = (b.rows ?? []).map((r) => ({ ...r, value: Math.max(0, Number(r.value) || 0) })), most = Math.max(1e-9, ...rows.map((r) => r.value)), across = b.shape === 'bar', list = el('ul', { class: across ? 'row1' : 'col' }), box = frame(b, 'ch'), bars = []
      for (const r of rows) {
        const words = `${r.value.toLocaleString()}${b.unit ?? ''}`, share = `${(r.value / most) * (across ? 78 : 86)}%`, bar1 = el('div', { class: 'bar1', style: across ? { width: share } : { height: share } }), v = el('span', { class: 'v', text: words }), t = el('span', { class: 't', text: r.label })
        const li = el('li', { tabindex: r.note ? 0 : null }, ...(across ? [t, el('div', { class: 'room1' }, bar1, v)] : [el('div', { class: 'room1' }, v, bar1), t]))
        if (r.note) {
          const on = () => hint(`${r.label}, ${words}: ${r.note}`, bar1)
          li.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') on() }); li.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') hush() })
          li.addEventListener('click', on); li.addEventListener('focus', () => { if (li.matches(':focus-visible')) on() }); li.addEventListener('blur', hush)
          bars.push(li)
        }
        bar1.dataset.grow = across ? 'x' : 'y'
        list.append(li)
      }
      const grow = () => { if (!calm()) list.querySelectorAll('.bar1').forEach((x, i) => { x.style.transformOrigin = across ? '0 50%' : '50% 100%'; x.animate([{ transform: across ? 'scaleX(0)' : 'scaleY(0)' }, { transform: 'none' }], { duration: 500, delay: i * 60, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }) }) }
      item.media = { begin: grow, show: grow }
      box.append(el('p', { class: 'qt', text: b.title }), bars.length ? el('p', { class: 'qh', text: 'Point at a bar, or tap it, to read more.' }) : '', list)
      return box
    },
    path(item, b) {
      const box = frame(b, ''), list = el('ul', { class: 'steps' }), bar1 = el('i'), words = el('p', { class: 'qh', role: 'status' }), byPage = b.by === 'page' || !paged.some((p) => p.section)
      const parts = byPage ? paged.map((p, i) => ({ name: p.name || `Page ${i + 1}`, pages: [p] })) : [...new Set(paged.map((p) => p.section).filter(Boolean))].map((s) => ({ name: s, pages: paged.filter((p) => p.section === s) }))
      const made = parts.map((x) => { const dot = el('span', { class: 'dot' }), sr = el('span', { class: 'sr' }), press = el('button', { type: 'button', onclick: () => { closeAll(); openPage(x.pages.find((p) => !pageDone(p)) ?? x.pages[0]) } }, dot, el('span', { text: x.name }), sr); list.append(el('li', {}, press)); return { ...x, dot, sr, press } })
      function look() {
        const ready = made.map((x) => x.pages.every(pageDone)), n = ready.filter(Boolean).length, next = ready.indexOf(false)
        made.forEach((x, i) => {
          x.dot.classList.toggle('on', ready[i]); x.dot.replaceChildren(ready[i] ? icon('tick') : '')
          x.sr.textContent = ready[i] ? ', done' : ''
          x.press.disabled = !!spec.gate && !ready[i] && i !== next && !x.pages.some((p) => seen.has(p.id))
          if (x.pages.includes(node?.page)) x.press.setAttribute('aria-current', 'step'); else x.press.removeAttribute('aria-current')
        })
        words.textContent = `${n} of ${made.length} done`
        bar1.style.width = `${made.length ? (n / made.length) * 100 : 0}%`
        if (made.length && n === made.length && !told.has(item.l.id)) { told.add(item.l.id); if (node) view.setTimeout(() => { if (!gone) done(item) }, 0) }
      }
      box.append(el('p', { class: 'qt', text: b.title }), words, el('div', { class: 'track' }, bar1), list)
      controls.set(item.l.id, { look })
      look()
      return box
    },
    video(item, b) {
      const box = el('div', { class: 'media', style: { borderRadius: px(b.radius ?? 0), background: '#000' } }), src = file(b.assetId), frame = src ? null : videoFrame(b.link)
      if (src) {
        const v = el('video', { src, poster: file(b.still), controls: b.controls !== false, loop: b.loop, playsinline: true, preload: 'metadata', 'aria-label': b.title || 'Video' })
        v.muted = !!b.muted
        v.addEventListener('ended', () => done(item))
        // Started by itself, a browser may only allow a film without its sound.
        item.media = { pause: () => v.pause(), toggle: () => (v.paused ? v.play().catch(() => undefined) : v.pause()), begin: () => { if (b.auto) v.play().catch(() => { v.muted = true; v.play().catch(() => undefined) }) } }
        box.append(v)
        return box
      }
      // Nothing is asked of the other site until somebody presses play.
      const start = () => {
        if (!frame) return
        box.replaceChildren(el('iframe', { src: `${frame}?autoplay=1`, title: b.title || 'Video', allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin', sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups' }))
      }
      const cover = () => {
        const r = Math.min(b.w, b.h) * 0.13
        box.replaceChildren(el('button', { type: 'button', 'aria-label': frame ? `Play ${b.title || 'video'}, from ${new URL(frame).hostname.includes('vimeo') ? 'Vimeo' : 'YouTube'}` : 'This video is not available', disabled: !frame, onclick: start, style: { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', padding: '0', color: b.ink, background: b.fill, font: 'inherit', fontSize: px(b.h * 0.065), cursor: 'pointer', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: px(b.h * 0.05) } },
          el('span', { style: { display: 'grid', placeItems: 'center', width: px(r * 2), height: px(r * 2), borderRadius: '50%', background: b.color, color: '#fff' } }, Object.assign(icon('play', true), {})), el('span', { text: b.title })))
        const s = box.querySelector('svg')
        s.style.width = s.style.height = px(r)
      }
      cover()
      item.media = { pause: cover, toggle: start, begin: () => undefined }
      return box
    },
    audio(item, b) {
      const a = new view.Audio(), src = file(b.assetId), d = b.h * 0.64, time = el('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': `Place in ${b.title || 'the sound'}`, style: { accentColor: b.color, height: px(b.h * 0.2) } })
      const knob = el('button', { type: 'button', 'aria-label': `Play ${b.title || 'sound'}`, disabled: !src, style: { width: px(d), height: px(d), background: b.color } }, icon('play', true))
      a.preload = 'metadata'
      if (src) a.src = src
      a.loop = !!b.loop
      const toggle = () => (a.paused ? a.play().catch(() => undefined) : a.pause()), look = () => { knob.replaceChildren(icon(a.paused ? 'play' : 'pause', a.paused)); knob.setAttribute('aria-label', `${a.paused ? 'Play' : 'Pause'} ${b.title || 'sound'}`) }
      for (const k of ['play', 'pause', 'ended']) a.addEventListener(k, look)
      a.addEventListener('ended', () => done(item))
      a.addEventListener('timeupdate', () => { if (a.duration > 0) { time.value = (a.currentTime / a.duration) * 1000; time.setAttribute('aria-valuetext', `${clockOf(a.currentTime)} of ${clockOf(a.duration)}`) } })
      time.addEventListener('input', () => { if (a.duration > 0) a.currentTime = (time.value / 1000) * a.duration })
      knob.addEventListener('click', toggle)
      item.media = { pause: () => a.pause(), toggle, begin: () => { if (b.auto) a.play().catch(() => undefined) } }
      return el('div', { class: 'sound', role: 'group', 'aria-label': b.title || 'Sound', style: { background: b.fill, color: b.ink, borderRadius: px(b.radius ?? 0), fontSize: px(b.h * 0.24) } }, knob, el('span', {}, el('b', { text: b.title }), time))
    },
  }
  /** A film or sound that ended, or a question that was answered. */
  function done(item) { tell('done', { page: item.n.page.id, id: item.l.id }); did(item) }

  const first = Math.max(0, run.findIndex((p) => p.id === opts.start))
  const handle = {
    go(id) { const i = run.findIndex((p) => p.id === id); if (i >= 0) go(i); else if (pages.get(id)?.popup) popup(id) },
    state: () => ({ page: node?.page.id, at, of: run.length, over: overs.at(-1)?.id ?? null, shown: node ? [...node.layers.values()].filter((i) => i.shown && (!i.l.block || asked(i.l.id))).map((i) => i.l.id) : [], answered: answers.size, result: result && { points: result.points, of: result.of, pass: result.pass, timed: result.timed, sent: result.sent } }),
    destroy() { gone = true; view.clearTimeout(hold); view.clearInterval(ticking); for (const n of nodes.values()) rest(n); sound?.el.pause(); closeAll(); for (const f of off.splice(0)) f(); shadow.replaceChildren() },
  }
  tell('start')
  turn(run[first], first, 1)
  if (opts.start && pages.get(opts.start)?.popup) popup(opts.start)
  return handle
}

const LABELS = { next: 'Next page', prev: 'Previous page', first: 'First page', back: 'Back', restart: 'Start again', url: 'Open link', popup: 'Open', close: 'Close', zoom: 'Enlarge', sound: 'Play sound', video: 'Play video', tip: 'More information' }
