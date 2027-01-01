import type { Filters, FoundType } from './types'

/* Which filters make sense for which kind. The others are left alone, also when they are still set from another kind. */

const DRAWN: FoundType[] = ['graphic', 'illustration', 'sticker']
/** Only the special ones are listed. What is not here counts for every kind. */
const ONLY: Partial<Record<keyof Filters, FoundType[]>> = {
  size: ['photo', 'video', 'background'], length: ['video', 'audio'], line: ['icon'], collection: ['icon'], people: ['photo'], backdrop: ['photo'], moving: ['sticker', 'graphic'],
}
/** Kinds for which a row is worth showing in the filter panel. */
const SHOWN: Partial<Record<keyof Filters, FoundType[]>> = {
  ...ONLY, orientation: ['photo', 'video', 'graphic', 'illustration', 'background'], color: ['photo', 'icon', 'background', 'shape', 'frame', ...DRAWN], look: DRAWN,
  format: ['photo', 'graphic', 'illustration', 'sticker', 'background', 'video', 'audio'],
}
/** Without a kind, only what counts for all of them. */
export const offers = (k: keyof Filters, type: FoundType | null): boolean => (type ? SHOWN[k]?.includes(type) ?? true : !ONLY[k])
export const filtersFor = (type: FoundType | null, f: Filters): Filters => Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== undefined && (!ONLY[k as keyof Filters] || (!!type && ONLY[k as keyof Filters]!.includes(type))))) as Filters
/** How many are at work for this kind. */
export const countFilters = (f: Filters, type: FoundType | null = null): number => Object.keys(filtersFor(type, f)).length
export { DRAWN }
