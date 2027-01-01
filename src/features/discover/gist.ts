import { isWord, tokens } from '@shared/words.mjs'
import { rank } from './rank'
import type { Found } from './types'

const COLOR = /^(red|orange|yellow|green|teal|blue|purple|pink|brown|black|white|gray|grey|gold|silver|dark|light|bright|small|big|large|little|new|old)$/
/** The words that say what something is, best first: "Red kite" is about a kite, and a daisy is also a flower. */
export function gist(f: Pick<Found, 'name' | 'tags'>): string[] {
  const say = (text: string) => tokens(text).filter((w) => w.length > 2 && !/\d/.test(w)), name = say(f.name), plain = name.filter((w) => !COLOR.test(w)), from = plain.length ? plain : name
  return [...new Set([from.find(isWord) ?? from.at(-1), say(f.tags).find((w) => isWord(w) && !COLOR.test(w))].filter((w): w is string => !!w))]
}
/** Only what really carries the word. Libraries may guess at a spelling, which is no help for "more like this". */
export function truly(word: string, items: Found[]): Found[] { const r = rank(word, items); return r.guessed ? [] : r.items }
