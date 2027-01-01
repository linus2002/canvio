import { VOCABULARY, isWord, plain, related, stem, tokens } from '@shared/words.mjs'
import { categoryOf } from './categories'
import type { PastSearch } from './memory'
import { correct } from './rank'
import type { FoundType } from './types'

/* What to offer while somebody types. Nothing here is a fixed answer: it is put together from words, names and history. */

export interface Suggestion { text: string; kind: 'history' | 'word' | 'related' | 'category' | 'correction'; type?: FoundType }
export interface Known { history: PastSearch[]; /** Names of things in the library, or seen in results. */ names: string[]; /** Words from a library's own list. */ served: string[] }
const NOUN: Partial<Record<FoundType, string>> = { icon: 'icon', illustration: 'illustration', photo: 'photo', sticker: 'sticker', video: 'video' }
const ENDINGS = /^(s|es|er|ers|ing|ed|y)$/

export function suggest(typed: string, known: Known, most = 9): Suggestion[] {
  const q = plain(typed)
  if (!q) return []
  const out: Suggestion[] = [], have = new Set<string>([q])
  const add = (text: string, kind: Suggestion['kind'], type?: FoundType) => { const k = plain(text); if (!k || have.has(k) || out.length >= most) return; have.add(k); out.push({ text, kind, ...(type ? { type } : {}) }) }
  const parts = q.split(' '), last = parts.at(-1)!, before = parts.slice(0, -1).join(' ')
  const whole = (w: string) => (before ? `${before} ${w}` : w)

  for (const s of known.history.filter((h) => plain(h.q).startsWith(q)).slice(0, 2)) add(s.q, 'history')

  // Longer words that start with what is being typed: "train" becomes "training".
  const ahead = VOCABULARY.filter((w) => w.startsWith(last) && w !== last).sort((a, b) => a.length - b.length)
  const served = known.served.filter((w) => w.startsWith(last) && w !== last && stem(w) !== stem(last) && (isWord(w) || (isWord(last) && ENDINGS.test(w.slice(last.length)))))
  for (const w of [...ahead, ...served].slice(0, 3)) add(whole(w), 'word')

  // Names of real things that carry the word: "train track", "christmas train".
  const stems = tokens(q), last_ = stems.at(-1)!
  const named = known.names.map((n) => ({ n: plain(n), t: tokens(n) })).filter(({ t }) => t.length > 1 && t.length <= 3 && stems.slice(0, -1).every((s) => t.includes(s)) && t.some((w) => w === last_ || (last.length > 2 && w.startsWith(last))))
    .sort((a, b) => Number(b.n.startsWith(q)) - Number(a.n.startsWith(q)) || a.n.length - b.n.length)
  for (const { n } of named.slice(0, 3)) add(n, 'word')

  const all = related(last), close = all.filter((w) => !all.some((x) => x !== w && x.startsWith(w)))
  if (close.length) add(whole(close[0]), 'related')
  if (isWord(last)) for (const type of ['icon', 'illustration', 'photo'] as const) add(`${q} ${NOUN[type]}`, 'category', type)
  for (const w of close.slice(1, 5)) add(before ? w : `${q} ${w}`, 'related')

  if (!out.length || (out.length < 2 && !isWord(last))) { const fixed = correct(q, new Set(VOCABULARY)); if (fixed && !have.has(fixed)) out.unshift({ text: fixed, kind: 'correction' }) }
  return out.slice(0, most)
}
/** "train icon" as a suggestion means: look for "train" among the icons. */
export const intent = (s: Suggestion): { q: string; type?: FoundType } => (s.type ? { q: s.text.replace(new RegExp(` ${NOUN[s.type]}$`), ''), type: s.type } : { q: s.text })

/** Something to start with when there is no history. The choice changes from day to day. */
export function ideas(day = Math.floor(Date.now() / 86_400_000), many = 6): string[] {
  const all = (['photo', 'illustration', 'icon', 'sticker'] as const).flatMap((t) => categoryOf(t).topics.filter((x) => x.q && !x.set && !x.look && x.q !== 'object').map((x) => x.q!))
  const unique = [...new Set(all)]
  return Array.from({ length: many }, (_, i) => unique[(day * 7 + i * 11) % unique.length]).filter((v, i, a) => a.indexOf(v) === i)
}
