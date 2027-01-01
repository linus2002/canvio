import type { PrintLine, PrintSpec } from '@/types/print'
import { PRINT_DEFAULTS, cleanPrint } from '../../../shared/print.mjs'
import { boxSheet } from './geometry'
import { ppiFor, pixelSize, tidy, toMm } from './units'

/* What can be printed, with the sizes print shops use. Everything is in millimetres, for the finished piece laid flat. */

export interface PrintSize { id: string; name: string; w: number; h: number; unit?: 'mm' | 'in'; folds?: PrintLine[]; spine?: number; box?: { w: number; h: number; d: number }; /** For covers and spreads: how the size is usually named. */ note?: string }
export interface Product {
  id: string
  name: string
  singular: string
  hint: string
  look: PrintSpec['look']
  bleed: number
  safe: number
  margin: number
  dpi: number
  profile?: PrintSpec['color']['profile']
  pages: string[]
  sizes: PrintSize[]
  art: string
  tint: string
  /** One of the sizes on the home page, which keep the pixels they always had. */
  shelf?: { width: number; height: number }
}

const inch = (v: number) => Math.round(v * 25.4 * 1000) / 1000
const x = (...at: number[]): PrintLine[] => at.map((v) => ({ axis: 'x', at: v }))
const US = (id: string, name: string, w: number, h: number, rest: Partial<PrintSize> = {}): PrintSize => ({ id, name, w: inch(w), h: inch(h), unit: 'in', ...rest })
const MM = (id: string, name: string, w: number, h: number, rest: Partial<PrintSize> = {}): PrintSize => ({ id, name, w, h, ...rest })
const A = { a6: MM('a6', 'A6', 105, 148), a5: MM('a5', 'A5', 148, 210), a4: MM('a4', 'A4', 210, 297), a3: MM('a3', 'A3', 297, 420), a2: MM('a2', 'A2', 420, 594), a1: MM('a1', 'A1', 594, 841), a0: MM('a0', 'A0', 841, 1189) }
const LETTER = US('letter', 'Letter', 8.5, 11)
const wide = (s: PrintSize, name = `${s.name} landscape`): PrintSize => ({ ...s, id: `${s.id}-wide`, name, w: s.h, h: s.w })
const box = (id: string, name: string, w: number, h: number, d: number): PrintSize => { const b = { w, h, d }, s = boxSheet(b); return { id, name, w: s.width, h: s.height, folds: s.folds, box: b, note: `${w} × ${h} × ${d} mm box` } }
const cover = (id: string, name: string, w: number, h: number, spine: number, unit?: 'in'): PrintSize => ({ id, name, w: Math.round((w * 2 + spine) * 1000) / 1000, h, spine, unit, note: `Back, ${spine} mm spine and front` })
const SMALL = { bleed: 3, safe: 4, margin: 8, dpi: 300 }, LARGE = { bleed: 10, safe: 20, margin: 40, dpi: 100 }
const TINTS = ['#DCC8FF', '#FFD3F1', '#FFC2EC', '#CFCBFF', '#E6D3FF', '#F6C9FB']
const FRONT_BACK = ['Front', 'Back']

const list: Omit<Product, 'tint'>[] = [
  { id: 'business-card', name: 'Business cards', singular: 'Business card', hint: 'Front and back, in the usual sizes', look: 'sides', ...SMALL, safe: 3, margin: 5, pages: FRONT_BACK, art: 'steps', shelf: { width: 1050, height: 600 }, sizes: [US('us', 'US standard', 3.5, 2), MM('eu', 'European', 85, 55), MM('jp', 'Japanese', 91, 55), US('tall', 'US upright', 2, 3.5), MM('square', 'Square', 65, 65)] },
  { id: 'flyer', name: 'Flyers', singular: 'Flyer', hint: 'Handouts for events and offers', look: 'flat', ...SMALL, pages: ['Flyer'], art: 'noodles', shelf: { width: 1240, height: 1754 }, sizes: [A.a5, A.a6, A.a4, MM('dl', 'DL', 99, 210), LETTER, US('half', 'Half letter', 5.5, 8.5), wide(A.a5)] },
  { id: 'brochure', name: 'Brochures', singular: 'Brochure', hint: 'Folded in two or three, printed on both sides', look: 'folded', ...SMALL, safe: 5, pages: ['Outside', 'Inside'], art: 'branch', shelf: { width: 1754, height: 1240 }, sizes: [
    { ...wide(A.a4, 'A4 tri-fold'), folds: x(97, 197), note: 'The panel that folds in is 3 mm narrower' }, { ...wide(A.a4, 'A4 half-fold'), id: 'a4-half', folds: x(148.5) },
    { ...US('letter-tri', 'Letter tri-fold', 11, 8.5), folds: x(inch(3.625), inch(7.3125)), note: 'The panel that folds in is 1/16 in narrower' }, { ...US('letter-half', 'Letter half-fold', 11, 8.5), folds: x(inch(5.5)) }, { ...wide(A.a3, 'A3 half-fold'), id: 'a3-half', folds: x(210) }] },
  { id: 'poster', name: 'Posters', singular: 'Poster', hint: 'For walls and windows', look: 'flat', ...SMALL, safe: 10, margin: 20, dpi: 200, pages: ['Poster'], art: 'record', shelf: { width: 1587, height: 2245 }, sizes: [A.a2, A.a3, A.a1, A.a0, US('18x24', '18 × 24 in', 18, 24), US('24x36', '24 × 36 in', 24, 36), US('11x17', '11 × 17 in', 11, 17), MM('50x70', '50 × 70 cm', 500, 700)] },
  { id: 'banner', name: 'Banners', singular: 'Banner', hint: 'Roll-ups and hanging banners', look: 'flat', ...LARGE, pages: ['Banner'], art: 'megaphone', sizes: [MM('rollup', 'Roll-up', 850, 2000, { note: 'Keep the lowest 10 cm free, where it rolls in' }), MM('wide', 'Hanging banner', 2000, 1000), MM('fence', 'Fence banner', 3000, 1000), US('3x6', '3 × 6 ft', 36, 72)] },
  { id: 'invitation', name: 'Invitations', singular: 'Invitation', hint: 'Birthdays, weddings and get-togethers', look: 'flat', ...SMALL, safe: 5, pages: ['Invitation'], art: 'balloons', shelf: { width: 1400, height: 1960 }, sizes: [US('5x7', '5 × 7 in', 5, 7), A.a6, A.a5, MM('square', 'Square', 148, 148), MM('dl', 'DL', 99, 210)] },
  { id: 'certificate', name: 'Certificates', singular: 'Certificate', hint: 'For courses, prizes and thanks', look: 'flat', ...SMALL, safe: 8, margin: 15, pages: ['Certificate'], art: 'st-new', sizes: [wide(A.a4), wide(LETTER), A.a4, wide(A.a5)] },
  { id: 'menu', name: 'Menus', singular: 'Menu', hint: 'Single cards and folded menus', look: 'sides', ...SMALL, safe: 5, margin: 12, pages: FRONT_BACK, art: 'noodles', sizes: [A.a4, A.a5, MM('long', 'Long card', 140, 297), LETTER, { ...wide(A.a3, 'A3 folded to A4'), id: 'a3-half', folds: x(210) }] },
  { id: 'label', name: 'Product labels', singular: 'Product label', hint: 'For bottles, jars and boxes', look: 'flat', ...SMALL, bleed: 2, safe: 2, margin: 4, pages: ['Label'], art: 'wreath', sizes: [MM('bottle', 'Bottle', 90, 120), MM('jar', 'Jar wrap', 200, 60), MM('round', 'Square or round', 60, 60), MM('wine', 'Wine bottle', 100, 130), MM('small', 'Small', 50, 30)] },
  { id: 'packaging', name: 'Product packaging', singular: 'Packaging', hint: 'A box laid flat, with its fold lines', look: 'box', ...SMALL, bleed: 5, safe: 5, margin: 8, pages: ['Box, laid flat'], art: 'steps', sizes: [box('carton', 'Carton', 80, 120, 40), box('tall', 'Tall carton', 60, 160, 60), box('cube', 'Cube', 90, 90, 90), box('flat', 'Flat box', 180, 120, 35)] },
  { id: 'sticker', name: 'Stickers', singular: 'Sticker', hint: 'Round, square and long', look: 'flat', ...SMALL, bleed: 2, safe: 3, margin: 5, pages: ['Sticker'], art: 'st-heart', sizes: [MM('75', 'Square or round', 75, 75), MM('50', 'Small', 50, 50), MM('100', 'Large', 100, 100), MM('bumper', 'Long', 200, 70), US('3', '3 in', 3, 3)] },
  { id: 'book-cover', name: 'Book covers', singular: 'Book cover', hint: 'Back, spine and front in one piece', look: 'cover', ...SMALL, safe: 6, margin: 12, pages: ['Cover'], art: 'books', sizes: [cover('6x9', '6 × 9 in', inch(6), inch(9), 15, 'in'), cover('a5', 'A5', 148, 210, 12), cover('5x8', '5 × 8 in', inch(5), inch(8), 13, 'in'), cover('a4', 'A4', 210, 297, 10)] },
  { id: 'booklet', name: 'Booklets', singular: 'Booklet', hint: 'Folded and stapled, eight pages to start', look: 'booklet', ...SMALL, safe: 6, margin: 12, pages: ['Cover', 'Page 2', 'Page 3', 'Page 4', 'Page 5', 'Page 6', 'Page 7', 'Back cover'], art: 'books', sizes: [A.a5, A.a4, US('half', 'Half letter', 5.5, 8.5), LETTER, MM('square', 'Square', 148, 148)] },
  { id: 'magazine', name: 'Magazines', singular: 'Magazine', hint: 'Cover and inside pages', look: 'booklet', ...SMALL, safe: 6, margin: 14, pages: ['Cover', 'Contents', 'Story', 'Back cover'], art: 'camera', sizes: [A.a4, US('us', 'US magazine', 8.375, 10.875), MM('small', 'Small', 170, 240)] },
  { id: 'catalog', name: 'Catalogs', singular: 'Catalog', hint: 'Products with pictures and prices', look: 'booklet', ...SMALL, safe: 6, margin: 12, pages: ['Cover', 'Products', 'More products', 'Back cover'], art: 'st-flower', sizes: [MM('square', 'Square', 210, 210), A.a4, wide(A.a5), LETTER] },
  { id: 'calendar', name: 'Calendars', singular: 'Calendar', hint: 'A cover and twelve months', look: 'flat', ...SMALL, safe: 8, margin: 12, pages: ['Cover'], art: 'st-sun', sizes: [A.a4, A.a3, wide(A.a4), LETTER, MM('desk', 'Desk', 210, 148)] },
  { id: 'greeting-card', name: 'Greeting cards', singular: 'Greeting card', hint: 'Folded, with a front, an inside and a back', look: 'folded', ...SMALL, safe: 5, pages: ['Outside', 'Inside'], art: 'balloons', sizes: [{ ...US('5x7', '5 × 7 in folded', 10, 7), folds: x(inch(5)) }, { ...MM('a6', 'A6 folded', 210, 148), folds: x(105) }, { ...MM('square', 'Square folded', 296, 148), folds: x(148) }] },
  { id: 'letterhead', name: 'Letterheads', singular: 'Letterhead', hint: 'Paper for letters, with your details', look: 'flat', ...SMALL, safe: 5, margin: 20, profile: 'fogra47', pages: ['Letterhead'], art: 'laptop', sizes: [A.a4, LETTER, A.a5] },
  { id: 'envelope', name: 'Envelopes', singular: 'Envelope', hint: 'The front, with room for the address', look: 'flat', ...SMALL, safe: 8, margin: 10, profile: 'fogra47', pages: ['Front'], art: 'st-chat', sizes: [MM('dl', 'DL', 220, 110), MM('c5', 'C5', 229, 162), MM('c6', 'C6', 162, 114), US('10', 'No. 10', 9.5, 4.125), US('a7', 'A7, for 5 × 7 in cards', 7.25, 5.25)] },
  { id: 'id-card', name: 'ID cards', singular: 'ID card', hint: 'The size of a bank card', look: 'sides', ...SMALL, safe: 3, margin: 5, pages: FRONT_BACK, art: 'st-pin', sizes: [MM('cr80', 'Bank card size', 85.6, 53.98), MM('cr80-tall', 'Upright', 53.98, 85.6), MM('badge', 'Event badge', 86, 124)] },
  { id: 'ticket', name: 'Tickets', singular: 'Ticket', hint: 'With a stub to tear off', look: 'flat', ...SMALL, pages: ['Ticket'], art: 'record', sizes: [{ ...MM('long', 'Event ticket', 150, 55), folds: x(110), note: 'The dashed line is where the stub tears off' }, { ...US('us', '5.5 × 2 in', 5.5, 2), folds: x(inch(4)) }, MM('small', 'Small', 90, 50)] },
  { id: 'postcard', name: 'Postcards', singular: 'Postcard', hint: 'A picture, and room to write', look: 'sides', ...SMALL, pages: FRONT_BACK, art: 'sea', sizes: [wide(A.a6, 'A6'), US('6x4', '6 × 4 in', 6, 4), US('7x5', '7 × 5 in', 7, 5), MM('square', 'Square', 148, 148)] },
  { id: 'signage', name: 'Large-format signage', singular: 'Sign', hint: 'Signs and boards seen from afar', look: 'flat', ...LARGE, safe: 25, margin: 50, pages: ['Sign'], art: 'city', sizes: [A.a0, wide(A.a0), MM('shop', 'Shop sign', 2400, 600), MM('yard', 'Yard sign', 610, 457), MM('1m', '1 × 1 m', 1000, 1000)] },
  { id: 'merch', name: 'Merchandise', singular: 'Merchandise', hint: 'Mugs, bags and mouse pads', look: 'flat', ...SMALL, pages: ['Artwork'], art: 'bauhaus', sizes: [MM('mug', 'Mug wrap', 216, 89, { note: 'Check the area with whoever prints the mugs' }), MM('tote', 'Tote bag', 280, 320), MM('mousepad', 'Mouse pad', 235, 197), MM('bottle', 'Drinks bottle', 210, 160), MM('button', 'Badge', 58, 58)] },
  { id: 'tshirt', name: 'T-shirt designs', singular: 'T-shirt design', hint: 'Artwork for the front, back or chest', look: 'flat', bleed: 0, safe: 5, margin: 10, dpi: 300, pages: ['Front print'], art: 'st-bolt', sizes: [MM('front', 'Front or back', 300, 400), MM('chest', 'Chest', 100, 100), MM('wide', 'Wide', 300, 200), MM('sleeve', 'Sleeve', 80, 100)] },
]
export const PRODUCTS: Product[] = list.map((p, i) => ({ ...p, tint: TINTS[i % TINTS.length] }))
export const product = (id: string): Product | undefined => PRODUCTS.find((p) => p.id === id)

/** Design pixels for a size. The five kinds with a fixed size in pixels keep it, so their templates fit as they are. */
export function pixelsOf(p: Product | undefined, s: Pick<PrintSize, 'w' | 'h'>): { width: number; height: number; ppi: number } {
  const first = p?.sizes[0]
  if (p?.shelf && first?.w === s.w && first.h === s.h) return { ...p.shelf, ppi: p.shelf.width / (s.w / 25.4) }
  const ppi = ppiFor(s.w, s.h)
  return { ...pixelSize(s.w, s.h, ppi), ppi }
}

/** The settings a piece of this kind starts with. */
export function specFor(p: Product, s: PrintSize = p.sizes[0], keep?: PrintSpec | null): PrintSpec {
  const us = s.unit === 'in'
  return cleanPrint({
    ...PRINT_DEFAULTS, ...(keep ? { marks: keep.marks } : {}), product: p.id, unit: us ? 'in' : p.dpi < 150 ? 'cm' : 'mm', ppi: pixelsOf(p, s).ppi, dpi: p.dpi, bleed: us && p.bleed === 3 ? inch(0.125) : p.bleed, safe: p.safe, margin: p.margin,
    folds: s.folds ?? [], spine: s.spine ?? 0, look: s.folds?.length && p.look === 'sides' ? 'folded' : p.look, box: s.box ?? null,
    color: keep?.color ?? { ...PRINT_DEFAULTS.color, profile: us ? (p.profile ?? 'crpc6') : (p.profile ?? 'fogra39') },
  })!
}
/** The listed size a design has now, if any. */
export const sizeOfPage = (p: Product | undefined, w: number, h: number): PrintSize | undefined => p?.sizes.find((s) => Math.abs(s.w - w) < 0.4 && Math.abs(s.h - h) < 0.4)
/** The size on paper that was meant, in millimetres: a listed size when the page is one, or else the roundest one. */
export function paperOf(page: { width: number; height: number }, p: PrintSpec): { w: number; h: number } {
  // The sizes of the home page keep their old pixels, which are up to 0.3% off the shape of the paper.
  const item = product(p.product), old = item?.shelf?.width === page.width && item.shelf.height === page.height && Math.abs(toMm(page.width, p) - item.sizes[0].w) < 0.01
  const near = toMm(1, p), w = toMm(page.width, p), h = toMm(page.height, p), s = old ? item.sizes[0] : item?.sizes.find((x) => Math.abs(x.w - w) <= near && Math.abs(x.h - h) <= near)
  return s ? { w: s.w, h: s.h } : { w: tidy(page.width, p), h: tidy(page.height, p) }
}
