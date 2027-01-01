/** The settings of an interactive design, checked here when they come from a file, the network or an older version. */
export const KINDS = ['presentation', 'infographic', 'quiz', 'form', 'lesson']
const within = (v, low, high, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : fallback)
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback)

export const PLAY_DEFAULTS = { kind: 'presentation', nav: 'free', progress: 'bar', menu: true, auto: false, pass: 0, minutes: 0, mix: false, gate: false, remember: true }

/** Settings that can be relied on, or null when there are none. */
export function cleanPlay(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const d = PLAY_DEFAULTS
  return {
    kind: pick(v.kind, KINDS, d.kind), nav: pick(v.nav, ['free', 'buttons'], d.nav), progress: pick(v.progress, ['none', 'bar', 'numbers'], d.progress),
    menu: v.menu !== false, auto: v.auto === true,
    pass: within(v.pass, 0, 100, 0), minutes: within(v.minutes, 0, 600, 0), mix: v.mix === true, gate: v.gate === true, remember: v.remember !== false,
  }
}
