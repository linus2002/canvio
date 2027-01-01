/**
 * The print settings of a design. Lengths are in millimetres; `ppi` says how many design pixels make an inch.
 * They are checked here when they come from a file, the network or an older version, so nothing else has to.
 */
export const PRINT_UNITS = ['mm', 'cm', 'in', 'px']
export const PROFILES = ['fogra39', 'fogra47', 'crpc6']
export const MAX_GUIDES = 60
export const MAX_FOLDS = 24
export const MAX_SPOTS = 12

const number = (v, low, high, fallback) => { const n = typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? Math.min(high, Math.max(low, Math.round(n * 10000) / 10000)) : fallback }
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback)
const words = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '')
const list = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).map(fn).filter(Boolean) : [])
const ID = /^[A-Za-z0-9_-]{1,64}$/

export const PRINT_DEFAULTS = {
  product: 'custom', unit: 'mm', ppi: 150, dpi: 300, bleed: 3, safe: 4, margin: 10, folds: [], spine: 0, guides: [], look: 'flat', box: null,
  color: { mode: 'cmyk', profile: 'fogra39', profileName: '', intent: 'relative', black: 'k', spots: [] },
  marks: { crop: true, registration: true, bars: false, info: true },
}

/** Settings that can be relied on, or null when there are none. */
export function cleanPrint(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const d = PRINT_DEFAULTS, c = v.color && typeof v.color === 'object' ? v.color : {}, m = v.marks && typeof v.marks === 'object' ? v.marks : {}
  const axis = (x) => (x === 'x' || x === 'y' ? x : null)
  const own = typeof c.profile === 'string' && /^asset:/.test(c.profile) && ID.test(c.profile.slice(6))
  return {
    product: typeof v.product === 'string' && ID.test(v.product) ? v.product : d.product,
    unit: pick(v.unit, PRINT_UNITS, d.unit), ppi: number(v.ppi, 1, 1200, d.ppi), dpi: number(v.dpi, 36, 1200, d.dpi),
    bleed: number(v.bleed, 0, 100, d.bleed), safe: number(v.safe, 0, 200, d.safe), margin: number(v.margin, 0, 500, d.margin),
    folds: list(v.folds, MAX_FOLDS, (f) => (axis(f?.axis) && Number.isFinite(f.at) ? { axis: f.axis, at: number(f.at, 0, 20000, 0) } : null)),
    spine: number(v.spine, 0, 300, 0),
    guides: list(v.guides, MAX_GUIDES, (g) => (axis(g?.axis) && Number.isFinite(g.at) ? { axis: g.axis, at: number(g.at, -1000, 20000, 0) } : null)),
    look: pick(v.look, ['flat', 'sides', 'folded', 'booklet', 'cover', 'box'], d.look),
    box: v.box && typeof v.box === 'object' ? { w: number(v.box.w, 5, 2000, 60), h: number(v.box.h, 5, 2000, 90), d: number(v.box.d, 5, 2000, 40) } : null,
    color: {
      mode: pick(c.mode, ['cmyk', 'rgb'], d.color.mode), profile: own ? c.profile : pick(c.profile, PROFILES, d.color.profile), profileName: own ? words(c.profileName, 120) : '',
      intent: pick(c.intent, ['relative', 'perceptual'], d.color.intent), black: pick(c.black, ['k', 'rich', 'profile'], d.color.black),
      spots: list(c.spots, MAX_SPOTS, (s) => { const name = words(s?.name, 60); return name && /^#[0-9a-f]{6}$/i.test(String(s?.color)) ? { name, color: String(s.color).toLowerCase() } : null }),
    },
    marks: { crop: m.crop !== false, registration: m.registration !== false, bars: m.bars === true, info: m.info !== false },
  }
}
