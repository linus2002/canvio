import { art, box, circle, gradient, outline, page, rule, shape, text } from '../dsl'
import type { TemplateSource } from '../types'

const K = '#16211D', G = '#0B7A5B', L = '#FFD84D', T = '#FF8A3D', RED = '#E9546B', BLUE = '#1F4E79'

export const SOCIAL: TemplateSource[] = [
  { id: 'post-roast', name: 'New roast', categoryId: 'social', style: 'Bold', tier: 'free', tags: 'coffee cafe product launch food drink', colors: [T, K, '#FFF1DC'], build: () => [page('Post', '#FFF1DC', [
    circle(780, 770, 370, T), art('coffee', 540, 540, 480, ['#ffffff', '#FFF1DC', K, '#D96A22']), text('Slow mornings,\nfresh roast', 80, 90, 900, 116, { wt: 700, lh: 1.02, ls: -20 }), text('Our autumn blend is in', 86, 380, 600, 36, { wt: 500 }), text('Harbor Lane Coffee', 84, 960, 420, 30, { wt: 600 }),
  ])] },
  { id: 'post-quote', name: 'Quiet quote', categoryId: 'social', style: 'Elegant', tier: 'free', tags: 'quote words inspiration text calm', colors: ['#F4EFE6', '#2E3A34', '#B08D57'], build: () => [page('Post', '#F4EFE6', [
    outline(54, 54, 972, 972, '#B08D57', 3), art('branch', 850, 640, 170, ['#2E3A34', '#8FA396'], { angle: 12 }), text('Start small.\nKeep the\npromise.', 130, 260, 820, 124, { f: 'Playfair Display', wt: 600, c: '#2E3A34', lh: 1.05 }), rule(134, 770, 120, '#B08D57', 4), text('A note to self', 134, 805, 500, 34, { f: 'Lora', i: true, c: '#2E3A34' }),
  ])] },
  { id: 'post-sale', name: 'Weekend sale', categoryId: 'social', style: 'Bold', tier: 'free', tags: 'sale discount shop offer retail fashion shoes', colors: [RED, L, '#FFFFFF'], build: () => [page('Post', RED, [
    art('rays', -160, -160, 1400, ['#D94159']), text('Weekend\nsale', 70, 70, 940, 190, { f: 'Archivo Black', c: '#fff', lh: 0.92, ls: -30 }), art('runner', 210, 500, 740, ['#ffffff', RED, K, L]), shape('burst', 730, 330, 290, 290, L), text('30%\noff', 755, 402, 240, 72, { wt: 800, a: 'center', lh: 0.9 }), text('Friday to Sunday, in store and online', 72, 970, 940, 36, { wt: 600, c: '#fff' }),
  ])] },
  { id: 'post-tips', name: 'Three quick tips', categoryId: 'social', style: 'Minimal', tier: 'free', tags: 'tips list education how to carousel plant', colors: ['#E2F3EC', G, '#FFFFFF'], build: () => [
    page('Cover', G, [text('3 ways to keep houseplants happy', 80, 100, 800, 104, { wt: 700, c: '#fff', lh: 1.05, ls: -10 }), art('plant', 610, 470, 420, ['#B5E3C8', '#ffffff', L, T]), text('Swipe', 84, 950, 300, 36, { wt: 600, c: L })]),
    ...(([['Water less', 'Check the soil with a finger. If the top is still damp, wait another day.'], ['Find the light', 'Bright but indirect suits most plants. A step back from the window is enough.'], ['Turn the pot', 'A quarter turn each week keeps growth even on every side.']] as const).map(([a, b], i) =>
      page(a, ['#E2F3EC', '#FFF1DC', '#EDE6FF'][i], [text(String(i + 1), 80, 60, 300, 260, { wt: 700, c: G }), text(a, 84, 440, 900, 92, { wt: 700 }), text(b, 88, 580, 860, 44, { lh: 1.45 })]))),
  ] },
  { id: 'post-hiring', name: 'We are hiring', categoryId: 'social', style: 'Corporate', tier: 'free', tags: 'job hiring recruitment team career work', colors: [BLUE, '#A9D8FF', '#FFFFFF'], build: () => [page('Post', '#A9D8FF', [
    box(60, 60, 960, 960, '#ffffff', 36), text('Join our\nteam', 120, 120, 820, 150, { f: 'Space Grotesk', wt: 700, c: BLUE, lh: 0.98, ls: -30 }), text('Product designer', 124, 480, 700, 52, { f: 'Space Grotesk', wt: 600 }), text('Full time, hybrid', 126, 556, 600, 36, { f: 'Space Grotesk' }), art('laptop', 510, 610, 470, [BLUE, '#A9D8FF', BLUE, L, '#CBD5D0']), box(120, 850, 310, 90, BLUE, 45), text('Apply today', 120, 872, 310, 36, { f: 'Space Grotesk', wt: 600, c: '#fff', a: 'center' }),
  ])] },
  { id: 'post-gig', name: 'Live music night', categoryId: 'social', style: 'Retro', tier: 'premium', tags: 'music event party concert dj vinyl', colors: ['#2A1F4A', T, L], build: () => [page('Post', '#2A1F4A', [
    art('record', 470, 330, 900, ['#16102C', T, L, '#3D2F66']), text('Vinyl\nThursdays', 70, 70, 900, 176, { f: 'Abril Fatface', c: L, lh: 0.95 }), text('Doors at eight', 76, 850, 460, 46, { wt: 600, c: '#fff' }), text('The Lantern Room', 76, 920, 460, 38, { c: '#CDBBFF' }),
  ])] },

  { id: 'story-morning', name: 'Sunrise story', categoryId: 'instagram-story', style: 'Playful', tier: 'free', tags: 'travel hills morning sun nature', colors: ['#FFE9C9', T, G], build: () => [page('Story', '#FFE9C9', [
    art('hills', -120, 940, 1320), text('Up before\nthe sun', 90, 260, 900, 170, { f: 'DM Serif Display', c: '#075F46', lh: 0.98 }), text('Trail notes from the ridge walk', 96, 690, 760, 46, { wt: 500, c: '#075F46' }),
  ])] },
  { id: 'story-drop', name: 'Product drop', categoryId: 'instagram-story', style: 'Bold', tier: 'free', tags: 'sale launch shop fashion shoe product', colors: [L, K, RED], build: () => [page('Story', L, [
    text('New\nin', 80, 200, 940, 380, { f: 'Archivo Black', lh: 0.82, ls: -40 }), art('runner', 100, 960, 880, [RED, '#ffffff', K, T], { angle: -8 }), box(90, 1560, 900, 140, K, 70), text('See the collection', 90, 1598, 900, 50, { wt: 600, c: '#fff', a: 'center' }),
  ])] },
  { id: 'story-ask', name: 'Ask us anything', categoryId: 'instagram-story', style: 'Playful', tier: 'free', tags: 'question poll engagement chat', colors: ['#CDBBFF', '#2A1F4A', '#FFFFFF'], build: () => [page('Story', gradient(60, '#CDBBFF', '#FFB9C6'), [
    art('st-chat', 90, 260, 300, ['#ffffff', '#2A1F4A']), text('Ask us\nanything', 90, 620, 900, 176, { wt: 700, c: '#2A1F4A', lh: 1, ls: -30 }), box(90, 1100, 900, 340, '#ffffff', 48), text('Type your question here', 140, 1230, 800, 46, { c: '#6B6385', a: 'center' }),
  ])] },
  { id: 'story-night', name: 'Evening tide', categoryId: 'instagram-story', style: 'Elegant', tier: 'premium', tags: 'quote sea travel calm', colors: [BLUE, '#FFD9C2', '#FF6F59'], build: () => [page('Story', '#FFD9C2', [
    art('sea', -400, 620, 1880), box(0, 1990, 10, 10, BLUE), box(0, 1800, 1080, 130, BLUE), text('Stay until\nthe light goes', 90, 230, 920, 140, { f: 'Playfair Display', wt: 600, c: BLUE, lh: 1.05 }),
  ])] },

  { id: 'fb-market', name: 'Neighbourhood market', categoryId: 'facebook-post', style: 'Playful', tier: 'free', tags: 'event market community food', colors: ['#B5E3C8', G, T], build: () => [page('Post', '#B5E3C8', [
    art('citrus', 760, 60, 300), art('citrus', 940, 300, 380, [G, '#ffffff', '#5DB295']), text('Saturday\nmarket', 70, 90, 700, 130, { wt: 700, c: '#075F46', lh: 0.98, ls: -20 }), text('Fresh fruit, bread and flowers\nTown square, 8 to noon', 76, 430, 620, 36, { wt: 500, c: '#075F46', lh: 1.4 }),
  ])] },
  { id: 'fb-webinar', name: 'Free workshop', categoryId: 'facebook-post', style: 'Corporate', tier: 'free', tags: 'webinar workshop business marketing announcement', colors: [K, L, '#FFFFFF'], build: () => [page('Post', K, [
    art('megaphone', 760, 130, 420, [L, '#ffffff', T, '#33423C']), text('Better newsletters in one hour', 70, 100, 680, 82, { f: 'Space Grotesk', wt: 700, c: '#fff', lh: 1.05, ls: -10 }), text('Free online workshop', 74, 430, 600, 36, { f: 'Space Grotesk', c: L }), text('Tuesday 14 May, 5 pm', 74, 490, 600, 36, { f: 'Space Grotesk', c: '#fff' }),
  ])] },
  { id: 'fb-home', name: 'Open house', categoryId: 'facebook-post', style: 'Minimal', tier: 'free', tags: 'real estate property house home', colors: ['#A9D8FF', L, G], build: () => [page('Post', '#DCEFFF', [
    art('house', 680, 140, 470), text('Open house', 70, 130, 620, 100, { wt: 700, c: BLUE, ls: -20 }), text('Three bedrooms, a sunny kitchen and a garden that is ready for tomatoes.', 74, 280, 540, 34, { c: BLUE, lh: 1.45 }), box(74, 480, 330, 76, BLUE, 12), text('Sunday, 1 to 4', 74, 498, 330, 32, { wt: 600, c: '#fff', a: 'center' }),
  ])] },
  { id: 'cover-hills', name: 'Green horizon cover', categoryId: 'facebook-cover', style: 'Minimal', tier: 'free', tags: 'header nature travel business', colors: ['#FFE9C9', G, T], build: () => [page('Cover', '#FFF9EF', [
    art('hills', 760, -20, 890), text('Fieldhouse\nOutdoors', 200, 185, 540, 92, { wt: 700, c: '#075F46', lh: 1, ls: -20 }), text('Guided walks, all year', 206, 405, 500, 34, { wt: 500, c: '#075F46' }),
  ])] },
  { id: 'cover-tiles', name: 'Geometric cover', categoryId: 'facebook-cover', style: 'Retro', tier: 'free', tags: 'header geometric design studio pattern', colors: [G, L, '#CDBBFF'], build: () => [page('Cover', '#ffffff', [
    art('bauhaus', 1016, 0, 624), text('Good shapes for good people', 200, 170, 740, 88, { wt: 700, lh: 1.05, ls: -10 }), text('Design studio, open weekdays', 204, 440, 600, 32, { c: '#55635D' }),
  ])] },
  { id: 'cover-studio', name: 'Creative studio cover', categoryId: 'facebook-cover', style: 'Playful', tier: 'premium', tags: 'art class creative kids', colors: ['#FFB9C6', '#2A1F4A', L], build: () => [page('Cover', '#FFB9C6', [
    art('confetti', 990, -60, 740, ['#ffffff', RED, L, '#CDBBFF']), art('palette', 1100, 110, 460), text('Make a mess.\nLearn a lot.', 200, 170, 860, 108, { f: 'Nunito', wt: 800, c: '#2A1F4A', lh: 1.05 }), text('Art classes for ages five and up', 206, 440, 700, 36, { f: 'Nunito', wt: 700, c: '#2A1F4A' }),
  ])] },

  { id: 'thumb-idea', name: 'Big idea thumbnail', categoryId: 'youtube-thumbnail', style: 'Bold', tier: 'free', tags: 'video youtube idea tutorial', colors: [L, K, RED], build: () => [page('Thumbnail', L, [
    art('rays', 560, -140, 1000, ['#FFE88F']), art('bulb', 860, 110, 390, ['#ffffff', K, RED]), text('This\nchanged\nit all', 50, 90, 800, 166, { f: 'Archivo Black', lh: 0.95, ls: -40 }),
  ])] },
  { id: 'thumb-food', name: 'Cooking thumbnail', categoryId: 'youtube-thumbnail', style: 'Playful', tier: 'free', tags: 'food recipe cooking noodles', colors: [G, L, '#FFFFFF'], build: () => [page('Thumbnail', G, [
    art('noodles', 610, 130, 640), text('10 minute\nnoodles', 50, 70, 800, 136, { wt: 800, c: '#fff', lh: 0.95, ls: -30 }), box(56, 540, 360, 110, L, 18), text('Easy recipe', 56, 565, 360, 50, { wt: 700, a: 'center' }),
  ])] },
  { id: 'thumb-gear', name: 'Gear review thumbnail', categoryId: 'youtube-thumbnail', style: 'Minimal', tier: 'free', tags: 'camera review tech photo', colors: ['#A9D8FF', K, T], build: () => [page('Thumbnail', '#A9D8FF', [
    circle(930, 360, 300, '#ffffff'), art('camera', 660, 170, 540), text('Worth\nit?', 60, 170, 560, 180, { f: 'Space Grotesk', wt: 700, lh: 0.92, ls: -50 }),
  ])] },
  { id: 'banner-sea', name: 'Coastline channel', categoryId: 'youtube-banner', style: 'Elegant', tier: 'free', tags: 'youtube travel channel header sea', colors: ['#FFD9C2', BLUE, '#FF6F59'], build: () => [page('Banner', '#FFD9C2', [
    art('sea', 0, -467, 3560), text('Slow Coast', 507, 560, 700, 136, { f: 'DM Serif Display', c: BLUE }), text('Small towns, long walks,\nnew films on Sundays', 512, 740, 600, 42, { wt: 500, c: BLUE, lh: 1.35 }),
  ])] },
  { id: 'banner-maker', name: 'Maker channel', categoryId: 'youtube-banner', style: 'Retro', tier: 'free', tags: 'youtube channel header design diy', colors: [K, T, L], build: () => [page('Banner', K, [
    art('bauhaus', 0, 0, 480), art('bauhaus', 0, 480, 480), art('bauhaus', 0, 960, 480), art('bauhaus', 2080, 0, 480), art('bauhaus', 2080, 480, 480), art('bauhaus', 2080, 960, 480), text('Made by Hand', 560, 560, 1440, 160, { wt: 700, c: '#fff', a: 'center', ls: -20 }), text('Weekend builds for small spaces', 560, 780, 1440, 46, { c: L, a: 'center' }),
  ])] },
]
