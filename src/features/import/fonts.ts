import { allFonts, fontInfo } from '@/services/fonts'

/* Which fonts of a file are not here, and what comes closest. */

/** Well-known fonts that cannot be handed out, with the nearest one CANVIO has. */
const NEAR: [RegExp, string][] = [
  [/arial narrow|impact|bahnschrift cond|league gothic|din cond|franklin gothic/i, 'Oswald'],
  [/arial black|futura bold|heavy/i, 'Archivo Black'],
  [/gotham|proxima|avenir|futura|century gothic|montserrat/i, 'Montserrat'],
  [/calibri|aptos|segoe|verdana|tahoma|trebuchet|candara|corbel|open sans|lato|nunito/i, 'Nunito'],
  [/rockwell|courier|slab|american typewriter/i, 'Roboto Slab'],
  [/didot|bodoni|playfair/i, 'Playfair Display'],
  [/times|georgia|garamond|cambria|book antiqua|palatino|baskerville|constantia|serif(?!.*sans)|minion|caslon/i, 'Lora'],
  [/brush|script|hand|comic|segoe print|lucida hand|bradley/i, 'Caveat'],
  [/consolas|mono|menlo|grotesk/i, 'Space Grotesk'],
]
export function nearest(family: string): string {
  if (/sans/i.test(family) && !/comic/i.test(family)) return 'Poppins'
  return NEAR.find(([test]) => test.test(family))?.[1] ?? 'Poppins'
}
export const missingFonts = (used: Iterable<string>): string[] => [...new Set(used)].filter((f) => f && !f.startsWith('+') && !/^(symbol|wingdings|webdings)/i.test(f) && !fontInfo(f)).sort()
export const fontNames = (): string[] => allFonts().map((f) => f.family)
