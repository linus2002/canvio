import { cleanPlay, PLAY_DEFAULTS } from './play.mjs'
import { canGrade, gapText, safeUrl } from './player.mjs'

/* A project on its way to other people. It is built again from what is known, field by field: whatever else was in it
   stays behind. The server does this with everything that is published, whoever sends it. */

const KEY = /^[\w-]{1,140}$/, HEX = /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%/]{5,60}\)|transparent)$/i
const S = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : ''), N = (v, low, high, other = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : other)
const K = (v) => (typeof v === 'string' && KEY.test(v) ? v : undefined), P = (v, list) => (list.includes(v) ? v : list[0]), C = (v, other = '#ffffff') => (typeof v === 'string' && HEX.test(v) ? v : other)
const L = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).map(fn).filter(Boolean) : [])
const full = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== false))

export const TRIGGERS = ['click', 'hover', 'load', 'enter', 'done', 'right', 'wrong']
export const DEEDS = ['next', 'prev', 'first', 'back', 'page', 'section', 'url', 'show', 'hide', 'toggle', 'sound', 'video', 'play', 'stop', 'tip', 'popup', 'zoom', 'close', 'restart']
export const QUESTIONS = ['one', 'many', 'list', 'short', 'long', 'number', 'email', 'date', 'file', 'blanks', 'match', 'order']

export function cleanAct(a) {
  if (!a || !K(a.id) || !TRIGGERS.includes(a.on) || !DEEDS.includes(a.do)) return null
  const url = a.do === 'url' ? safeUrl(S(a.url, 2000)) : undefined
  if (a.do === 'url' && !url) return null
  return { id: a.id, on: a.on, do: a.do, ...full({ page: K(a.page), section: S(a.section, 120), url, text: S(a.text, 1000), assetId: K(a.assetId), ask: S(a.ask, 500) }), ...(Array.isArray(a.ids) ? { ids: L(a.ids, 200, K) } : {}) }
}

const words = (b) => ({ size: N(b.size, 1, 1000, 16) })
const option = (o) => (o && K(o.id) ? { id: o.id, text: S(o.text, 500), ...full({ right: o.right === true, assetId: K(o.assetId) }) } : null)
const limit = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const KINDS = {
  video: (b) => ({ ...full({ assetId: K(b.assetId), link: safeUrl(S(b.link, 2000)) ?? undefined, still: K(b.still) }), controls: b.controls !== false, auto: !!b.auto, loop: !!b.loop, muted: !!b.muted }),
  audio: (b) => ({ ...full({ assetId: K(b.assetId) }), auto: !!b.auto, loop: !!b.loop }),
  question: (b) => ({
    ...words(b), type: P(b.type, QUESTIONS), required: !!b.required, graded: !!b.graded, points: N(b.points, 0, 1000, 1), tell: !!b.tell, shuffle: !!b.shuffle,
    ...full({ hint: S(b.hint, 500), text: S(b.text, 5000), yes: S(b.yes, 1000), no: S(b.no, 1000), why: S(b.why, 2000), min: limit(b.min), max: limit(b.max) }),
    ...(b.options ? { options: L(b.options, 60, option) } : {}), ...(b.answers ? { answers: L(b.answers, 40, (a) => S(a, 500)) } : {}),
    ...(b.pairs ? { pairs: L(b.pairs, 40, (p) => (p && K(p.id) ? { id: p.id, left: S(p.left, 300), right: S(p.right, 300) } : null)) } : {}),
    ...(b.when && K(b.when.id) ? { when: { id: b.when.id, ...full({ is: S(b.when.is, 500) }) } } : {}),
  }),
  finish: (b) => ({ ...words(b), button: S(b.button, 80), thanks: S(b.thanks, 1000), ...full({ passed: S(b.passed, 1000), failed: S(b.failed, 1000) }), review: !!b.review, again: !!b.again }),
  flash: (b) => ({ ...words(b), shuffle: !!b.shuffle, cards: L(b.cards, 300, (c) => (c && K(c.id) ? { id: c.id, front: S(c.front, 1000), back: S(c.back, 1000), ...full({ assetId: K(c.assetId) }) } : null)) }),
  fold: (b) => ({ ...words(b), single: !!b.single, items: L(b.items, 100, (x) => (x && K(x.id) ? { id: x.id, title: S(x.title, 300), text: S(x.text, 5000) } : null)) }),
  stat: (b) => ({ ...words(b), value: N(b.value, -1e15, 1e15), from: N(b.from, -1e15, 1e15), before: S(b.before, 20), after: S(b.after, 20), decimals: Math.round(N(b.decimals, 0, 6)), seconds: N(b.seconds, 0, 20, 1.5) }),
  chart: (b) => ({ ...words(b), shape: P(b.shape, ['column', 'bar']), unit: S(b.unit, 20), rows: L(b.rows, 60, (r) => (r && K(r.id) ? { id: r.id, label: S(r.label, 100), value: N(r.value, -1e15, 1e15), ...full({ note: S(r.note, 500) }) } : null)) }),
  path: (b) => ({ ...words(b), by: P(b.by, ['section', 'page']) }),
}
/** A block that can be relied on, or null when it is none of ours. */
export function cleanBlock(b) {
  const more = b && typeof b === 'object' && Object.hasOwn(KINDS, b.kind) ? KINDS[b.kind](b) : null
  return more && { kind: b.kind, w: N(b.w, 1, 40000, 100), h: N(b.h, 1, 40000, 100), title: S(b.title, 1000), color: C(b.color, '#7100d6'), fill: C(b.fill), ink: C(b.ink, '#2a1140'), radius: N(b.radius, 0, 20000), ...more }
}

const move = (m) => (m && Array.isArray(m.f) && m.f.length ? { ms: N(m.ms, 0, 600000), ...full({ wait: N(m.wait, 0, 600000) || undefined }), f: L(m.f, 400, (r) => (Array.isArray(r) ? [0, 0, 1, 0, 1].map((d, i) => N(r[i], -1e6, 1e6, d)) : null)) } : undefined)
/** How a layer may mix with what is under it: the names a browser knows, and nothing else. */
const BLENDS = ['multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'darken', 'lighten', 'color-dodge', 'color-burn', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity']
const layer = (l) => {
  if (!l || !K(l.id)) return null
  const block = l.block ? cleanBlock(l.block) : undefined, place = Object.fromEntries(['x', 'y', 'w', 'h', 'cx', 'cy'].map((k) => [k, N(l[k], -1e5, 1e5)]))
  return { id: l.id, name: S(l.name, 200), ...place, alt: S(l.alt, 20000), ...full({ pic: K(l.pic), blend: BLENDS.includes(l.blend) ? l.blend : undefined, hidden: l.hidden === true, in: move(l.in), out: move(l.out), loop: move(l.loop), block: block ?? undefined }), ...(l.act ? { act: L(l.act, 30, cleanAct) } : {}) }
}
const popup = (p) => ({ place: P(p.place, ['center', 'top', 'bottom', 'left', 'right', 'full']), move: P(p.move, ['fade', 'none', 'pop', 'slide']), shade: N(p.shade, 0, 0.9, 0.5), cross: p.cross !== false, outside: p.outside !== false, radius: N(p.radius, 0, 2000) })
const page = (p) => (p && K(p.id) ? {
  id: p.id, name: S(p.name, 200), w: N(p.w, 1, 40000, 1080), h: N(p.h, 1, 40000, 1080), color: C(p.color), alt: S(p.alt, 50000), transition: P(p.transition, ['none', 'fade', 'dip', 'slide', 'push', 'wipe', 'zoom']), seconds: N(p.seconds, 0, 20, 0.6), stay: N(p.stay, 0, 3600, 5),
  ...full({ back: K(p.back), hidden: p.hidden === true, section: S(p.section, 120) }), ...(p.popup && typeof p.popup === 'object' ? { popup: popup(p.popup) } : {}), layers: L(p.layers, 600, layer),
} : null)

/** How far into a film people got. These are counted the way pages are. */
export const WATCHED = [{ id: 'start', name: 'Started it' }, { id: 'quarter', name: 'Saw a quarter' }, { id: 'half', name: 'Saw half' }, { id: 'most', name: 'Saw three quarters' }, { id: 'end', name: 'Saw the end' }]
/** A recording or another video on a page of its own, instead of pages to click through. */
function cleanFilm(v) {
  const f = v.film, seconds = N(f.seconds, 0, 86400)
  if (!K(f.video) || !seconds) return null
  const cue = (c) => { const start = N(c?.start, 0, seconds, -1), end = N(c?.end, 0, seconds), text = S(c?.text, 1000).trim(); return start >= 0 && end > start && text ? { start, end, text } : null }
  return {
    v: 1, title: S(v.title, 200), play: PLAY_DEFAULTS, pages: [],
    film: {
      video: f.video, w: N(f.w, 1, 10000, 1920), h: N(f.h, 1, 10000, 1080), seconds, still: N(f.still, 0, seconds), about: S(f.about, 5000), download: f.download === true, ...full({ poster: K(f.poster) }),
      words: L(f.words, 5000, cue), parts: L(f.parts, 300, (p) => (p && S(p.name).trim() ? { at: N(p.at, 0, seconds), name: S(p.name).trim() } : null)),
    },
  }
}

/** A whole project that can be relied on, or null when it is not one. */
export function cleanShow(v) {
  if (v?.film && typeof v.film === 'object') return cleanFilm(v)
  if (!v || typeof v !== 'object' || !Array.isArray(v.pages)) return null
  const pages = L(v.pages, 400, page), seen = new Set()
  if (!pages.length || pages.every((p) => p.popup)) return null
  // Answers and counts go by these names, so each is there once.
  for (const p of pages) { if (seen.has(p.id)) return null; seen.add(p.id); p.layers = p.layers.filter((l) => !seen.has(l.id) && seen.add(l.id)) }
  return { v: 1, title: S(v.title, 200), play: cleanPlay(v.play) ?? PLAY_DEFAULTS, pages }
}

export const blocksOf = (show) => new Map(show.pages.flatMap((p) => p.layers.filter((l) => l.block).map((l) => [l.id, l.block])))
/** The names of all pictures, sounds and films it needs. */
export function filesOf(show) {
  const all = show.film ? [show.film.video, show.film.poster] : []
  for (const p of show.pages) {
    all.push(p.back)
    for (const l of p.layers) { all.push(l.pic, l.block?.assetId, l.block?.still); for (const a of l.act ?? []) all.push(a.assetId); for (const x of [...(l.block?.options ?? []), ...(l.block?.cards ?? [])]) all.push(x.assetId) }
  }
  return new Set(all.filter(Boolean))
}

/** Questions whose answers are marked, and only told about at the end. */
export const isBlind = (b) => canGrade(b) && !b.tell
const mixed = (list, chance) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(chance() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
/**
 * Gives the right-hand sides of pairs names of their own, kept with the project. Otherwise a pair would give itself
 * away, since both of its sides go by one name. `name` makes the new name from the old one.
 */
export function nameSides(show, name, chance = Math.random) {
  for (const b of blocksOf(show).values()) if (b.kind === 'question' && b.type === 'match' && isBlind(b)) b.sides = mixed(b.pairs ?? [], chance).map((p) => ({ id: name(p.id), pair: p.id, right: p.right }))
  return show
}
/** What goes to the browser of a visitor: without the answers to questions that are only marked at the end. */
export function withoutAnswers(show, chance = Math.random) {
  const hide = (b) => {
    if (b?.kind !== 'question' || !isBlind(b)) return b
    const { answers: _a, yes: _y, no: _n, why: _w, sides, ...rest } = b
    return {
      ...rest, blind: true,
      ...(b.options ? { options: (b.type === 'order' ? mixed(b.options, chance) : b.options).map(({ right: _r, ...o }) => o) } : {}),
      ...(b.type === 'blanks' ? { text: gapText(b.text).parts.map((p, i, all) => (i < all.length - 1 ? `${p}[ ]` : p)).join('') } : {}),
      ...(b.type === 'match' ? { pairs: (b.pairs ?? []).map((p) => ({ id: p.id, left: p.left, right: '' })), sides: (sides ?? []).map((s) => ({ id: s.id, right: s.right })) } : {}),
    }
  }
  return { ...show, pages: show.pages.map((p) => ({ ...p, layers: p.layers.map((l) => (l.block ? { ...l, block: hide(l.block) } : l)) })) }
}

/** An answer in the form its question expects, or undefined. Nothing else is stored. */
export function cleanAnswer(b, v) {
  const has = (id) => (b.options ?? []).some((o) => o.id === id)
  switch (b.type) {
    case 'one': case 'list': return has(v) ? v : undefined
    case 'many': { const on = (b.options ?? []).filter((o) => Array.isArray(v) && v.includes(o.id)).map((o) => o.id); return on.length ? on : undefined }
    case 'order': { const all = (b.options ?? []).map((o) => o.id); return Array.isArray(v) && v.length === all.length && all.every((x) => v.includes(x)) ? v.map(String) : undefined }
    case 'blanks': { const n = gapText(b.text).gaps.length, out = Array.from({ length: n }, (_, i) => S(Array.isArray(v) ? v[i] : '', 200)); return out.some((x) => x.trim()) ? out : undefined }
    case 'match': {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
      const pair = (x) => (b.sides ? b.sides.find((s) => s.id === x)?.pair : (b.pairs ?? []).find((p) => p.id === x)?.id), out = (b.pairs ?? []).flatMap((p) => { const to = Object.hasOwn(v, p.id) ? pair(v[p.id]) : undefined; return to ? [[p.id, to]] : [] })
      return out.length ? Object.fromEntries(out) : undefined
    }
    case 'file': { const out = L(v, 5, (f) => (f && typeof f.id === 'string' && f.id.length < 120 ? { id: f.id, name: S(f.name, 200) } : null)); return out.length ? out : undefined }
    default: { const s = S(v, 5000).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ''); return s.trim() ? s : undefined }
  }
}
