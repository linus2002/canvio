import type { SerializedObject } from '@/types'
import { box, circle, frame, gradient, outline, page, rule, text } from '../dsl'
import type { TemplateSource } from '../types'

/* A page with room for your photo, and the edit already on it: the filter goes onto the photo you put in. */

const K = '#16211D', W = '#ffffff', D = '#1b1626'
type Edit = { look: string; amount?: number; adjust?: Record<string, number | string> }
const photo = (id: string, x: number, y: number, w: number, h: number, tint: string, { look, amount = 1, adjust }: Edit, angle = 0): SerializedObject =>
  ({ ...frame(id, x, y, w, h, tint, angle), filterPreset: look, filterAmount: amount, ...(adjust ? { adjust } : {}) })
/** A photo of 480 by 500 inside a print that is turned about its top-left corner; the photo itself turns about its middle. */
const inPrint = (x: number, y: number, deg: number): [number, number] => { const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a); return [x + 280 * c - 290 * s - 240, y + 280 * s + 290 * c - 250] }
const soft = { shadow: { color: 'rgba(27,22,38,0.26)', blur: 30, offsetX: 0, offsetY: 12, type: 'shadow' } }

export const PHOTO: TemplateSource[] = [
  { id: 'photo-negative', name: 'Film border', categoryId: 'photo', style: 'Retro', tier: 'free', tags: 'photo edit film frame border analog grain', colors: [D, '#F2A33A'], build: () => [page('Photo', D, [
    photo('square', 110, 120, 1380, 960, '#4a4060', { look: 'negative' }),
    ...Array.from({ length: 16 }, (_, i) => [box(58 + i * 95, 40, 48, 34, '#F4EFE6', 6), box(58 + i * 95, 1126, 48, 34, '#F4EFE6', 6)]).flat(),
    text('24', 120, 1086, 100, 24, { c: '#F2A33A', wt: 600 }), text('24A', 1380, 1086, 110, 24, { c: '#F2A33A', wt: 600, a: 'right' }),
  ])] },
  { id: 'photo-cinema', name: 'Movie still', categoryId: 'photo', style: 'Bold', tier: 'free', tags: 'photo edit cinema film still subtitle teal orange', colors: ['#000000', '#FFE58A'], build: () => [page('Photo', '#000000', [
    photo('square', 0, 150, 1600, 900, '#25485a', { look: 'blockbuster' }),
    text('We should have taken the earlier train.', 200, 956, 1200, 38, { c: '#FFE58A', a: 'center', wt: 500 }),
  ])] },
  { id: 'photo-polaroids', name: 'Two instant prints', categoryId: 'photo', style: 'Playful', tier: 'free', tags: 'photo edit instant print snapshot memories caption', colors: ['#EFE4D2', W], build: () => [page('Photo', '#EFE4D2', [
    box(190, 170, 560, 690, W, 6, { angle: -5, ...soft }), photo('square', ...inPrint(190, 170, -5), 480, 500, '#B5E3C8', { look: 'album', amount: 0.8 }, -5), text('first morning', 265, 752, 480, 44, { f: 'Caveat', a: 'center', angle: -5 }),
    box(850, 240, 560, 690, W, 6, { angle: 4, ...soft }), photo('square', ...inPrint(850, 240, 4), 480, 500, '#FFC79E', { look: 'expired', amount: 0.8 }, 4), text('and the last one', 852, 828, 480, 44, { f: 'Caveat', a: 'center', angle: 4 }),
  ])] },
  { id: 'photo-cover', name: 'Portrait with a name', categoryId: 'photo', style: 'Elegant', tier: 'free', tags: 'photo edit portrait black white name profile magazine', colors: ['#F5F2EC', K], build: () => [page('Photo', '#F5F2EC', [
    photo('square', 0, 0, 900, 1200, '#cfc9bd', { look: 'silver' }), rule(990, 430, 90, K, 4),
    text('Ines Okafor', 990, 470, 540, 74, { f: 'Playfair Display', wt: 600, c: K, lh: 1.05 }), text('Ceramicist', 990, 572, 540, 28, { c: '#5b5a55' }),
    text('“Every bowl starts with a mistake I decide to keep.”', 990, 670, 500, 30, { f: 'Playfair Display', i: true, c: K, lh: 1.4 }),
  ])] },
  { id: 'photo-duotone', name: 'Duotone circle', categoryId: 'photo', style: 'Bold', tier: 'free', tags: 'photo edit duotone purple pink circle music event', colors: ['#2A0A5E', '#FF4FCB'], build: () => [page('Photo', gradient(135, '#2A0A5E', '#7100D6'), [
    circle(1080, 600, 500, '#FF4FCB'), photo('circle', 620, 140, 920, 920, '#b58cf0', { look: 'duo-plum' }),
    text('Night\nshift', 100, 420, 520, 146, { wt: 700, c: W, lh: 1 }), text('Live at the boathouse, doors at eight', 106, 760, 440, 30, { c: '#FFD3F1', lh: 1.4 }),
  ])] },
  { id: 'photo-postcard', name: 'Travel postcard', categoryId: 'photo', style: 'Retro', tier: 'free', tags: 'photo edit travel postcard vintage holiday greeting', colors: ['#F7EBD3', '#C8452F'], build: () => [page('Photo', '#F7EBD3', [
    photo('square', 60, 60, 1480, 1080, '#8fbfc4', { look: 'postcard' }), outline(90, 90, 1420, 1020, '#F7EBD3', 4),
    text('Greetings from', 150, 150, 700, 60, { f: 'Caveat', c: W }), text('Lisbon', 140, 210, 1000, 190, { f: 'Playfair Display', wt: 700, c: W, lh: 1 }),
  ])] },
  { id: 'photo-product', name: 'Product on colour', categoryId: 'photo', style: 'Minimal', tier: 'free', tags: 'photo edit product shop catalogue price clean', colors: ['#FFE9DF', '#E9546B'], build: () => [page('Photo', '#FFE9DF', [
    photo('arch', 120, 120, 760, 1000, '#FFC2B0', { look: 'catalogue' }),
    text('Stoneware mug', 980, 440, 540, 66, { wt: 600, c: K, lh: 1.1 }), text('Glazed by hand, safe in the dishwasher', 980, 540, 460, 30, { c: '#6a5a58', lh: 1.4 }),
    box(980, 670, 220, 84, '#E9546B', 42), text('$28', 980, 688, 220, 38, { wt: 600, c: W, a: 'center' }),
  ])] },
  { id: 'photo-gallery', name: 'Gallery wall', categoryId: 'photo', style: 'Elegant', tier: 'free', tags: 'photo edit triptych black white three series exhibition', colors: ['#E8E6E1', '#1A1A1A'], build: () => [page('Photo', '#E8E6E1', [
    ...[90, 580, 1070].flatMap((x, i) => [box(x, 220, 440, 620, '#1A1A1A', 0, soft), box(x + 14, 234, 412, 592, W), photo('square', x + 54, 274, 332, 512, ['#bdb9b0', '#a9a59c', '#cbc7be'][i], { look: 'mono' })]),
    text('Three hours by the harbour', 90, 920, 1420, 32, { f: 'Playfair Display', i: true, a: 'center', c: '#1A1A1A' }),
  ])] },
  { id: 'photo-quote', name: 'Words on a photo', categoryId: 'photo', style: 'Minimal', tier: 'free', tags: 'photo edit quote words dark background text', colors: ['#1F3140', W], build: () => [page('Photo', '#1F3140', [
    photo('square', 0, 0, 1600, 1200, '#3d566b', { look: 'mist', adjust: { exposure: -0.3, vignette: 0.45 } }),
    text('Go slowly enough\nto notice', 150, 440, 1300, 104, { f: 'Playfair Display', c: W, a: 'center', lh: 1.15 }), rule(740, 730, 120, W, 3),
  ])] },
  { id: 'photo-sale', name: 'Shop announcement', categoryId: 'photo', style: 'Bold', tier: 'free', tags: 'photo edit social shop sale announcement bright', colors: ['#FFD84D', K], build: () => [page('Photo', '#FFD84D', [
    photo('square', 640, 0, 960, 1200, '#F4B63E', { look: 'vivid' }), box(80, 300, 760, 600, W, 24, soft),
    text('New in the\nshop today', 140, 370, 660, 88, { wt: 700, c: K, lh: 1.1 }), text('Small batch, made this week.\nCome by before six.', 140, 620, 600, 32, { c: '#4c5a54', lh: 1.45 }), text('14 Mill Lane', 140, 780, 500, 30, { wt: 600, c: K }),
  ])] },
  { id: 'photo-date', name: 'Camcorder date', categoryId: 'photo', style: 'Retro', tier: 'free', tags: 'photo edit camcorder date stamp nineties home video', colors: ['#101014', '#FF8A3D'], build: () => [page('Photo', '#101014', [
    photo('square', 0, 0, 1600, 1200, '#4b4a63', { look: 'cassette' }),
    circle(112, 112, 16, '#FF3B3B'), text('REC', 146, 88, 200, 40, { f: 'Space Grotesk', wt: 700, c: W }), text('14 08 1996', 1080, 1060, 440, 52, { f: 'Space Grotesk', wt: 700, c: '#FF8A3D', a: 'right' }),
  ])] },
  { id: 'photo-before', name: 'Before and after', categoryId: 'photo', style: 'Corporate', tier: 'free', tags: 'photo edit compare before after two side by side', colors: [W, '#7100D6'], build: () => [page('Photo', W, [
    photo('square', 60, 60, 730, 960, '#d9d5e0', { look: 'none' }), photo('square', 810, 60, 730, 960, '#E6D6FA', { look: 'clear' }),
    box(90, 920, 180, 66, W, 33), text('Before', 90, 935, 180, 28, { wt: 600, c: K, a: 'center' }), box(840, 920, 160, 66, '#7100D6', 33), text('After', 840, 935, 160, 28, { wt: 600, c: W, a: 'center' }),
    text('Put the same photo in both. The one on the right gets the edit.', 60, 1080, 1480, 30, { c: '#5f5a6b', a: 'center' }),
  ])] },
]
