export interface Inset { left: number; top: number; right: number; bottom: number }

const all = (v: number): Inset => ({ left: v, top: v, right: v, bottom: v })

/** Equal margins, as a percentage of the page's short side. */
export const marginInset = (w: number, h: number, percent: number): Inset => all((Math.min(w, h) * percent) / 100)

/** Printed pieces keep text this share of the short side away from the cut. */
const PRINT = new Set(['poster', 'flyer', 'brochure', 'business-card', 'invitation', 'resume', 'document'])

/**
 * The part of a page that stays readable once it is published: clear of the buttons a phone app
 * draws over tall videos and stories, of the crop on wide channel art, and of the cut on paper.
 */
export function safeInset(categoryId: string, w: number, h: number): Inset {
  if (categoryId === 'youtube-banner') {
    // Only the middle strip of channel art shows on every device: 1546 x 423 of 2560 x 1440.
    const x = (w * (1 - 1546 / 2560)) / 2, y = (h * (1 - 423 / 1440)) / 2
    return { left: x, right: x, top: y, bottom: y }
  }
  // Close to 9:16, the shape of a phone screen. Longer pages, such as infographics, are read by scrolling.
  if (Math.abs(h / w - 16 / 9) < 0.1 && !PRINT.has(categoryId)) return { left: w * 0.06, right: w * 0.06, top: h * 0.13, bottom: h * 0.18 }
  return all(Math.min(w, h) * (PRINT.has(categoryId) ? 0.04 : 0.05))
}
