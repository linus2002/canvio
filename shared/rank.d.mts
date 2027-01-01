export interface Words { name: string[]; tags: string[]; group: string[]; full: string }
export interface Rankable { name: string; tags: string; type: string; group: string }
export function wordsOf(item: Rankable): Words
export function distance(a: string, b: string, max?: number): number
export function slips(word: string): number
export function score(query: string[], w: Words, loose?: boolean): number
export function rank<T extends Rankable>(q: string, list: T[]): { items: T[]; guessed: boolean; near: boolean }
export function correct(q: string, vocabulary: Iterable<string>): string | null
