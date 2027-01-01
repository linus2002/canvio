import { isWord, nearness, plain, tokens } from './words.mjs'

/* How well something fits what was typed. Every word has to be answered in some way, or it is not a result. Used by the browser and the server alike. */

const memo = new WeakMap()
export function wordsOf(item) {
  let w = memo.get(item)
  if (!w) memo.set(item, (w = { name: tokens(item.name), tags: tokens(item.tags), group: tokens(`${item.type} ${item.group}`), full: plain(item.name) }))
  return w
}

/** Letters to add, drop, change or swap to get from one word to the other. Stops counting past `max`. */
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let two = [], one = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, two[j - 2] + 1)
      row.push(v)
    }
    if (Math.min(...row) > max) return max + 1
    two = one; one = row
  }
  return one[b.length]
}
/** Short words are not guessed at: "cat" and "car" are different wishes. */
export const slips = (word) => (word.length >= 8 ? 2 : word.length >= 5 ? 1 : 0)

/** "Trainer" starts with "train", but it is another thing. A word somebody is still typing is not affected. */
const other = (q, w) => /^(er|ers|ing|ed|y)$/.test(w.slice(q.length)) && isWord(q)

function wordScore(q, list, full, loose) {
  let best = 0
  for (const w of list) {
    if (w === q) return full
    if (w.startsWith(q) && other(q, w)) continue
    if (q.length >= 2 && w.startsWith(q)) best = Math.max(best, full * (0.55 + 0.3 * (q.length / w.length)))
    else if (q.length >= 4 && w.includes(q)) best = Math.max(best, full * 0.4)
    const near = nearness(q, w)
    if (near) best = Math.max(best, full * 0.34 * near)
    if (loose && !best && slips(q) && w[0] === q[0] && distance(q, w, slips(q)) <= slips(q)) best = full * 0.3
  }
  return best
}

/** 0 means that it does not belong in the results. `loose` also forgives typing mistakes. */
export function score(query, w, loose = false) {
  let sum = 0
  for (const q of query) {
    const s = Math.max(wordScore(q, w.name, 10, loose), wordScore(q, w.tags, 6, loose), wordScore(q, w.group, 4, loose))
    if (!s) return 0
    sum += s
  }
  const phrase = query.join(' ')
  return sum / Math.max(1, query.length) + (w.name.join(' ') === phrase ? 6 : w.name.join(' ').startsWith(phrase) ? 2 : 0) - Math.min(1, w.name.length * 0.1)
}

/**
 * Best first. Typing mistakes are only forgiven when nothing fits as it was written. When no item carries
 * every word of a longer search, those that carry at least half of them are `near`: close, but not it.
 */
export function rank(q, list) {
  const query = tokens(q)
  if (!query.length) return { items: list, guessed: false, near: false }
  const best = (l) => l.filter((r) => r.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).map((r) => r.item)
  const run = (loose) => best(list.map((item, i) => ({ item, i, s: score(query, wordsOf(item), loose) })))
  const exact = run(false)
  if (exact.length) return { items: exact, guessed: false, near: false }
  const guess = run(true)
  if (guess.length || query.length < 2) return { items: guess, guessed: true, near: false }
  const least = Math.ceil(query.length / 2)
  const some = best(list.map((item, i) => {
    const w = wordsOf(item), hit = query.map((x) => score([x], w)).filter((v) => v >= 3)
    return { item, i, s: hit.length >= least ? hit.length * 20 + Math.max(...hit) : 0 }
  }))
  return { items: some, guessed: true, near: some.length > 0 }
}

/** A known word close to one that was misspelt. */
export function correct(q, vocabulary) {
  const known = vocabulary instanceof Set ? vocabulary : new Set(vocabulary)
  let changed = false
  const out = plain(q).split(' ').map((raw) => {
    const [w] = tokens(raw)
    if (!w || known.has(w) || known.has(raw) || !slips(w)) return raw
    let best = '', far = slips(w) + 1
    for (const k of known) { if (k[0] !== w[0]) continue; const d = distance(w, k, slips(w)); if (d < far) { far = d; best = k } }
    if (!best) return raw
    changed = true
    return best
  })
  return changed ? out.join(' ') : null
}
