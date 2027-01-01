import { art, box, circle, gradient, outline, page, rule, shape, text } from '../dsl'
import type { TemplateSource } from '../types'

/* Templates in the sizes that single platforms ask for. */

const INK = '#24123F', V = '#7100D6', PINK = '#FF4FCB', SUN = '#FFD84D', CREAM = '#FFF7EC', PINE = '#0B5D4A', CORAL = '#F0644B', NAVY = '#17345C', SKY = '#CFE6FA', W = '#ffffff'

export const FEEDS: TemplateSource[] = [
  /* Instagram posts, 1080 × 1350 */
  { id: 'ig-launch', name: 'It is here', categoryId: 'instagram-post', style: 'Bold', tier: 'free', tags: 'product launch announcement new shoe shop', colors: [V, PINK, W], build: () => [page('Post', gradient(135, '#4B00A8', '#A000E8', PINK), [
    circle(540, 830, 400, 'rgba(255,255,255,0.14)'), text('It is here', 80, 90, 920, 170, { wt: 700, c: W, ls: -30 }), text('The Everyday Runner', 88, 300, 900, 48, { wt: 500, c: W }), art('runner', 130, 600, 820, [W, PINK, INK, SUN], { angle: -6 }), box(80, 1180, 440, 96, W, 48), text('Shop the launch', 80, 1206, 440, 38, { wt: 600, c: '#4B00A8', a: 'center' }),
  ])] },
  { id: 'ig-lesson', name: 'Small lesson', categoryId: 'instagram-post', style: 'Minimal', tier: 'free', tags: 'education learn tips carousel teacher facts', colors: [CREAM, PINE, SUN], build: () => [
    page('Cover', CREAM, [text('Read faster,\nremember more', 80, 110, 920, 120, { wt: 700, c: PINE, lh: 1.04, ls: -20 }), text('Four habits that work', 86, 420, 800, 44, { c: PINE }), art('books', 260, 600, 560), text('Swipe', 84, 1220, 300, 38, { wt: 600, c: CORAL })]),
    ...([['Look ahead first', 'Read the headings before the text, so you know where it is going.'], ['Ask one question', 'Write down what you want to find out. Stop when you have it.'], ['Say it in your words', 'Close the page and explain it to someone, even if nobody is there.'], ['Come back tomorrow', 'Five minutes the next day keep more than an hour today.']] as const).map(([a, b], i) =>
      page(a, i % 2 ? CREAM : '#E3F1EC', [text(`${i + 1}`, 80, 80, 300, 300, { wt: 700, c: CORAL }), text(a, 84, 560, 900, 88, { wt: 700, c: PINE, lh: 1.08 }), text(b, 88, 790, 860, 46, { c: PINE, lh: 1.45 })])),
  ] },
  { id: 'ig-offer', name: 'Two for one', categoryId: 'instagram-post', style: 'Playful', tier: 'free', tags: 'promotion offer sale discount cafe coffee drink', colors: [CORAL, SUN, INK], build: () => [page('Post', SUN, [
    art('rays', -210, 0, 1500, ['#FFCC1F']), text('Bring\na friend', 80, 80, 920, 180, { f: 'Nunito', wt: 800, c: INK, lh: 0.96 }), art('coffee', 90, 560, 470, [W, CREAM, INK, CORAL]), art('coffee', 530, 640, 470, [CORAL, CREAM, INK, W]), shape('burst', 740, 340, 280, 280, CORAL), text('2 for 1', 760, 446, 240, 60, { wt: 700, c: W, a: 'center' }), text('Every Monday until noon', 84, 1220, 900, 44, { f: 'Nunito', wt: 800, c: INK }),
  ])] },
  { id: 'ig-hours', name: 'New opening hours', categoryId: 'instagram-post', style: 'Corporate', tier: 'free', tags: 'business announcement hours open notice shop', colors: [SKY, NAVY, W], build: () => [page('Post', SKY, [
    box(70, 70, 940, 1210, W, 40), text('Our new\nopening hours', 140, 150, 800, 108, { wt: 700, c: NAVY, lh: 1.05, ls: -10 }), rule(144, 430, 792, SKY, 6),
    ...([['Monday to Thursday', '9 to 18'], ['Friday', '9 to 20'], ['Saturday', '10 to 16'], ['Sunday', 'Closed']] as const).flatMap(([a, b], i) => [text(a, 144, 490 + i * 104, 500, 42, { c: NAVY }), text(b, 640, 490 + i * 104, 296, 42, { wt: 600, c: NAVY, a: 'right' })]), text('From 1 March', 144, 960, 500, 42, { wt: 600, c: V }), art('house', 560, 940, 370),
  ])] },
  { id: 'ig-words', name: 'Words worth keeping', categoryId: 'instagram-post', style: 'Elegant', tier: 'premium', tags: 'quote words inspiration calm', colors: ['#2B2230', '#E9C9A8', '#F7EDE2'], build: () => [page('Post', '#2B2230', [
    outline(60, 60, 960, 1230, '#E9C9A8', 2), art('bloom', 390, 130, 300), text('Make room for the\nthings you keep\nputting off', 130, 560, 820, 92, { f: 'Playfair Display', c: '#F7EDE2', a: 'center', lh: 1.2 }), rule(490, 970, 100, '#E9C9A8', 3), text('Your name', 130, 1010, 820, 36, { f: 'Lora', i: true, c: '#E9C9A8', a: 'center' }),
  ])] },

  /* Covers for reels and TikTok. The middle square is what a profile grid shows. */
  { id: 'reel-recipe', name: 'Ten-minute dinner', categoryId: 'reel-cover', style: 'Playful', tier: 'free', tags: 'food recipe cooking noodles how to education', colors: [CORAL, CREAM, INK], build: () => [page('Cover', CORAL, [
    text('Dinner in\n10 minutes', 90, 480, 900, 150, { f: 'Nunito', wt: 800, c: W, lh: 1 }), art('noodles', 190, 850, 700), text('One pan, five ingredients', 90, 1590, 900, 46, { wt: 600, c: W, a: 'center' }),
  ])] },
  { id: 'reel-backstage', name: 'Behind the scenes', categoryId: 'reel-cover', style: 'Retro', tier: 'free', tags: 'studio making of camera work business', colors: ['#1F1B2E', SUN, '#8FD3C1'], build: () => [page('Cover', '#1F1B2E', [
    art('camera', 240, 500, 600), text('Behind\nthe scenes', 90, 1030, 900, 168, { f: 'Abril Fatface', c: SUN, a: 'center', lh: 1 }), text('A day in our studio', 90, 1410, 900, 48, { c: '#8FD3C1', a: 'center' }),
  ])] },
  { id: 'reel-steps', name: 'Three steps reel', categoryId: 'reel-cover', style: 'Minimal', tier: 'free', tags: 'education tutorial how to steps learn', colors: ['#F2E6FF', V, INK], build: () => [page('Cover', '#F2E6FF', [
    text('3', 90, 380, 460, 560, { wt: 700, c: V, lh: 1 }), text('steps to a\ntidy desk', 90, 1000, 900, 140, { wt: 700, c: INK, lh: 1.04, ls: -20 }), art('laptop', 520, 520, 470, [INK, W, INK, SUN, '#C9B6E4']), text('Save this for later', 96, 1370, 800, 46, { c: INK }),
  ])] },
  { id: 'tok-question', name: 'Did you know', categoryId: 'tiktok-cover', style: 'Bold', tier: 'free', tags: 'facts question education learn idea', colors: [SUN, INK, CORAL], build: () => [page('Cover', SUN, [
    text('Did you\nknow?', 90, 420, 900, 220, { f: 'Archivo Black', c: INK, lh: 0.95, ls: -30 }), art('bulb', 330, 930, 420), box(90, 1500, 900, 130, INK, 65), text('Part 1', 90, 1534, 900, 52, { wt: 600, c: SUN, a: 'center' }),
  ])] },
  { id: 'tok-unbox', name: 'Unboxing', categoryId: 'tiktok-cover', style: 'Playful', tier: 'free', tags: 'product launch gift unboxing shop', colors: [PINK, V, W], build: () => [page('Cover', gradient(120, PINK, '#A000E8'), [
    art('confetti', -60, 260, 1200, [W, SUN, '#FFC2EC', V]), art('st-gift', 290, 560, 500, [W, V]), text('What is\ninside?', 90, 1130, 900, 190, { wt: 700, c: W, a: 'center', lh: 1, ls: -30 }),
  ])] },
  { id: 'tok-city', name: 'City guide', categoryId: 'tiktok-cover', style: 'Retro', tier: 'premium', tags: 'travel city guide weekend tips', colors: [NAVY, '#FFB48A', W], build: () => [page('Cover', '#FFB48A', [
    text('48 hours in', 90, 440, 900, 70, { wt: 500, c: NAVY }), text('Lisbon', 82, 520, 930, 250, { f: 'DM Serif Display', c: NAVY }), art('city', 0, 1010, 1080), text('Where to eat, sleep and get lost', 90, 830, 860, 48, { c: NAVY }),
  ])] },

  /* LinkedIn posts, 1200 × 1200 */
  { id: 'li-milestone', name: 'Company milestone', categoryId: 'linkedin-post', style: 'Corporate', tier: 'free', tags: 'business announcement milestone company growth news', colors: [NAVY, SKY, SUN], build: () => [page('Post', NAVY, [
    art('p-dots', 760, 0, 440, ['#28497A']), text('10 000', 90, 270, 1020, 300, { f: 'Space Grotesk', wt: 700, c: SUN, ls: -30 }), text('customers, and every one\nof them taught us something', 100, 640, 1000, 64, { f: 'Space Grotesk', c: W, lh: 1.25 }), rule(100, 900, 140, SUN, 8), text('Thank you from all of us', 100, 950, 900, 42, { f: 'Space Grotesk', c: SKY }),
  ])] },
  { id: 'li-insight', name: 'One clear insight', categoryId: 'linkedin-post', style: 'Minimal', tier: 'free', tags: 'education insight statistics learn report', colors: ['#F6F3FA', V, INK], build: () => [page('Post', '#F6F3FA', [
    text('What we learned from 50 customer calls', 90, 90, 900, 78, { wt: 700, c: INK, lh: 1.12, ls: -10 }),
    ...([['They wanted answers sooner', 0.82], ['They asked for fewer choices', 0.61], ['They compared prices', 0.34]] as const).flatMap(([t, v], i) => [text(t, 92, 450 + i * 200, 700, 40, { c: INK }), text(`${Math.round(v * 100)}%`, 900, 446 + i * 200, 208, 46, { wt: 700, c: V, a: 'right' }), box(92, 520 + i * 200, 1016, 28, '#E2D9EF', 14), box(92, 520 + i * 200, Math.round(1016 * v), 28, V, 14)]), text('Example numbers. Put in your own.', 92, 1080, 800, 32, { c: '#5f5570' }),
  ])] },
  { id: 'li-hire', name: 'Open position', categoryId: 'linkedin-post', style: 'Corporate', tier: 'free', tags: 'business hiring job career team announcement', colors: [PINE, '#D9F0E6', SUN], build: () => [page('Post', '#D9F0E6', [
    box(0, 0, 1200, 760, PINE), text('We are looking for a\ncustomer care lead', 90, 110, 1020, 92, { wt: 700, c: W, lh: 1.1, ls: -10 }), text('Utrecht or remote, 32 to 40 hours', 94, 380, 900, 42, { c: '#D9F0E6' }), art('st-chat', 780, 470, 330, [SUN, PINE]), text('Why you might like it', 94, 830, 640, 42, { wt: 600, c: PINE }), text('A small team that listens\nReal say in what we build\nFridays end at three', 94, 900, 800, 40, { c: PINE, lh: 1.55, list: 'bullet' }),
  ])] },
  { id: 'li-talk', name: 'Join the talk', categoryId: 'linkedin-post', style: 'Bold', tier: 'premium', tags: 'event webinar talk education business marketing', colors: [INK, PINK, W], build: () => [page('Post', INK, [
    art('st-chat', 720, 90, 390, [PINK, W]), text('Live talk', 90, 110, 500, 48, { wt: 600, c: PINK }), text('Design\nthat sells\nitself', 84, 420, 1000, 170, { wt: 700, c: W, lh: 1, ls: -30 }), text('Thursday 12 March, 17:00, online and free', 92, 1040, 1010, 42, { c: W }),
  ])] },

  /* Pinterest pins, 1000 × 1500 */
  { id: 'pin-recipe', name: 'Citrus recipe pin', categoryId: 'pinterest-pin', style: 'Playful', tier: 'free', tags: 'food recipe drink summer how to', colors: ['#FFE9A8', CORAL, PINE], build: () => [page('Pin', '#FFF3CF', [
    art('citrus', 540, -90, 560), art('citrus', -140, 860, 520, [CORAL, W, '#FFB48A']), text('Orange\nand thyme\nlemonade', 80, 420, 840, 128, { f: 'DM Serif Display', c: PINE, lh: 1.02 }), text('Ready in five minutes', 420, 1010, 500, 44, { wt: 500, c: PINE }), box(420, 1200, 420, 100, PINE, 50), text('Get the recipe', 420, 1228, 420, 38, { wt: 600, c: W, a: 'center' }),
  ])] },
  { id: 'pin-checklist', name: 'Moving checklist', categoryId: 'pinterest-pin', style: 'Minimal', tier: 'free', tags: 'education checklist steps home how to tips', colors: [W, V, '#F2E6FF'], build: () => [page('Pin', '#F2E6FF', [
    box(60, 60, 880, 1380, W, 36), text('Moving house\nwithout stress', 120, 130, 760, 86, { wt: 700, c: INK, lh: 1.08, ls: -10 }), ...['Eight weeks: book the van', 'Six weeks: sort the cupboards', 'Four weeks: change your address', 'Two weeks: pack what you rarely use', 'One week: empty the freezer', 'The day: keep the kettle out'].flatMap((t, i) => [outline(124, 420 + i * 130, 48, 48, V, 5, 12), text(t, 204, 422 + i * 130, 670, 36, { c: INK })]), text('Save this pin', 120, 1300, 760, 38, { wt: 600, c: V }),
  ])] },
  { id: 'pin-product', name: 'Made by hand', categoryId: 'pinterest-pin', style: 'Elegant', tier: 'free', tags: 'product shop craft launch plant home', colors: ['#E8DFD2', '#4A3B2E', PINE], build: () => [page('Pin', '#E8DFD2', [
    shape('arch', 170, 170, 660, 840, '#F6F0E6'), art('plant', 270, 370, 460, ['#7FA08A', '#C77B52', '#4A3B2E', '#E8DFD2']), text('Pots thrown by hand', 80, 1070, 840, 84, { f: 'Playfair Display', c: '#4A3B2E', a: 'center' }), text('Small batch, new colours', 80, 1210, 840, 38, { f: 'Lora', c: '#4A3B2E', a: 'center' }),
  ])] },
  { id: 'pin-promo', name: 'Season sale pin', categoryId: 'pinterest-pin', style: 'Bold', tier: 'premium', tags: 'promotion sale discount offer season shop', colors: [V, SUN, W], build: () => [page('Pin', V, [
    text('End of\nseason', 80, 110, 840, 160, { wt: 700, c: W, lh: 1, ls: -30 }), shape('seal', 170, 520, 660, 660, SUN), text('50%', 200, 730, 600, 220, { wt: 700, c: '#4B00A8', a: 'center', ls: -30 }), text('off, while it lasts', 80, 1290, 840, 54, { wt: 600, c: W, a: 'center' }),
  ])] },
  { id: 'fb-promo', name: 'Free delivery week', categoryId: 'facebook-post', style: 'Bold', tier: 'free', tags: 'promotion offer shop delivery sale', colors: [CORAL, W, INK], build: () => [page('Post', CORAL, [
    art('st-gift', 800, 130, 340, [W, INK]), text('Free delivery\nall week', 70, 100, 720, 104, { wt: 700, c: W, lh: 1.04, ls: -20 }), text('On every order from Monday to Sunday', 76, 400, 680, 36, { c: W }), box(76, 490, 280, 76, INK, 38), text('Order now', 76, 508, 280, 32, { wt: 600, c: W, a: 'center' }),
  ])] },
]
