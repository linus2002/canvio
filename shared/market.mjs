/* What can be offered in the marketplace and on what terms. Used by the browser and the server alike. */

export const PROJECTS = ['design', 'animation', 'whiteboard', 'video', 'document', 'sheet', 'email']
/** Groups of files a category can take. */
export const FILES = {
  picture: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'], drawing: ['image/svg+xml', 'image/png', 'image/webp'], photo: ['image/jpeg', 'image/png', 'image/webp'],
  video: ['video/mp4', 'video/webm'], audio: ['audio/mpeg', 'audio/wav', 'audio/mp4'], font: ['font/ttf', 'font/otf', 'font/woff', 'font/woff2'], pdf: ['application/pdf'],
}
const project = (id, name, one, ...kinds) => ({ id, name, one, projects: kinds.length ? kinds : ['design'], files: [] }), file = (id, name, one, ...files) => ({ id, name, one, projects: [], files })
/** In the order they are shown. `hidden` ones wait for something CANVIO does not have yet. */
export const CATEGORIES = [
  project('templates', 'Templates', 'Template', ...PROJECTS), project('presentations', 'Presentations', 'Presentation'), project('social', 'Social media designs', 'Social media design', 'design', 'animation', 'video'),
  project('posters', 'Posters and flyers', 'Poster or flyer'), project('business', 'Business materials', 'Business material', 'design', 'document', 'sheet'), project('documents', 'Documents', 'Document', 'document', 'sheet'),
  file('illustrations', 'Illustrations', 'Illustration', 'picture'), file('graphics', 'Graphics', 'Graphic', 'picture'), file('icons', 'Icons', 'Icon', 'drawing'), file('stickers', 'Stickers', 'Sticker', 'picture'),
  file('photos', 'Photos', 'Photo', 'photo'), file('videos', 'Videos', 'Video', 'video'), file('audio', 'Audio', 'Sound', 'audio'), file('backgrounds', 'Backgrounds', 'Background', 'picture'), file('fonts', 'Fonts', 'Font', 'font'),
  { ...project('mockups', 'Mockups', 'Mockup'), files: ['picture'] }, project('infographics', 'Infographics', 'Infographic', 'design', 'animation'), { ...project('education', 'Educational materials', 'Educational material', 'design', 'document', 'sheet', 'whiteboard', 'video'), files: ['pdf'] },
  project('interactive', 'Interactive content', 'Interactive project'), { ...project('websites', 'Website templates', 'Website template'), hidden: true }, project('emails', 'Email templates', 'Email template', 'email'), project('print', 'Print templates', 'Print template'),
]
export const MOST = { tags: 15, files: 60, pictures: 8, about: 4000, price: 100_000_00, collection: 100, links: 5 }
export const mimesOf = (c) => [...new Set((c?.files ?? []).flatMap((f) => FILES[f] ?? []))]

/** `can` and `not` are shown next to the button, so nobody has to guess what they agree to. */
export const LICENCES = {
  personal: { name: 'Personal use', can: ['Use it in your own, private projects', 'Change it for your own use'], not: ['Use it for a business, a client or anything that earns money', 'Pass on or sell the original files'] },
  commercial: { name: 'Commercial use', can: ['Use it in private and business projects, also for clients', 'Change it', 'Publish and sell finished work that contains it'], not: ['Pass on or sell the original files, or the resource by itself'] },
  credit: { name: 'Free with credit', credit: true, can: ['Use it in private and business projects', 'Change it', 'Publish finished work that contains it'], not: ['Leave out the credit to its maker', 'Pass on or sell the original files'] },
  extended: { name: 'Extended use', can: ['Everything under commercial use', 'Use it in products for sale, such as prints, merchandise and templates', 'Use it in an unlimited number of copies'], not: ['Pass on or sell the original files by themselves', 'Claim that you made it'] },
  public: { name: 'Public domain', free: true, can: ['Use, change, share and sell it for any purpose', 'Use it without naming anybody'], not: [] },
  own: { name: 'Terms of the maker', terms: true, can: [], not: [] },
}
export const LICENCE_IDS = Object.keys(LICENCES)
/** What an item costs. `premium` is for members, and only exists where a payment provider has memberships. */
export const PLANS = ['free', 'paid', 'premium']
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'PHP', 'AUD', 'CAD', 'JPY', 'SGD', 'INR']

/** What somebody can report, and whom it is about. Rights come first because the law has something to say about them. */
export const REASONS = {
  copyright: { name: 'It uses my work without permission', on: ['item'], rights: true }, trademark: { name: 'It uses my name, logo or brand', on: ['item', 'creator'], rights: true },
  broken: { name: 'It does not work or is not what it says', on: ['item'] }, harmful: { name: 'It is harmful, hateful or illegal', on: ['item', 'review', 'creator'] },
  spam: { name: 'It is spam or misleading', on: ['item', 'review', 'creator'] }, fake: { name: 'The review is not honest', on: ['review'] }, other: { name: 'Something else', on: ['item', 'review', 'creator'] },
}

/** The price right now. An offer ends by itself. */
export const priceOf = (i, now = Date.now()) => (i.sale !== null && i.sale !== undefined && i.sale < i.price && (!i.saleUntil || i.saleUntil > now) ? i.sale : i.price)

const WEB = /^https:\/\/[^\s"<>\\]{3,400}$/, RUNS = /^[\s\u0000-\u001f]*(javascript|vbscript|data:text\/html|data:application)/i, ADDRESS = /(href|url|src|link|page|action|to)$/i
const NEVER = new Set(['__proto__', 'constructor', 'prototype'])
const isSheetLink = (v) => v && typeof v === 'object' && typeof v.chart === 'string' && typeof v.sheet === 'string'
/** Plain data only: nothing that could run, and no links to spreadsheets of the person who made it. */
function plainData(v, key, depth) {
  if (depth > 80) return null
  if (typeof v === 'string') return ADDRESS.test(key) && RUNS.test(v) ? '' : v
  if (v === null || typeof v === 'boolean') return v
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (Array.isArray(v)) return v.map((x) => plainData(x, key, depth + 1) ?? null)
  if (typeof v !== 'object') return undefined
  const out = {}
  for (const [k, x] of Object.entries(v)) {
    if (NEVER.has(k) || (k === 'link' && isSheetLink(x)) || (/^on[a-z]/.test(k) && typeof x === 'string')) continue
    const s = plainData(x, k, depth + 1)
    if (s !== undefined) out[k] = s
  }
  return out
}
/**
 * A project as it may be given to somebody else. What is about its maker stays behind: the presentation a
 * recording came from, the people an email goes to, who may change which cells and, unless asked for, notes.
 */
export function forOthers(content, { notes = false } = {}) {
  const c = plainData(content, '', 0) ?? {}
  if (c.video) delete c.video.deck
  if (c.email) { delete c.email.people; delete c.email.pictures }
  for (const s of c.sheet?.sheets ?? []) s.locks = {}
  if (!notes) for (const p of c.pages ?? []) p.notes = ''
  return c
}
export const webLink = (v) => (typeof v === 'string' && WEB.test(v.trim()) ? v.trim() : null)
