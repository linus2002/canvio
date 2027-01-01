/* Kept apart, so a chart in a design does not bring the whole spreadsheet with it. */

let ink: { measureText(t: string): { width: number }; font: string } | null | undefined
export function widthOf(text: string, font: string): number {
  if (ink === undefined) ink = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!ink) return text.length * 7
  if (ink.font !== font) ink.font = font
  return ink.measureText(text).width
}
