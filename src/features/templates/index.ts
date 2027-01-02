import { toHsl } from '@/utils/color'
import { DECKS } from './library/decks'
import { FEEDS } from './library/feeds'
import { PAGES } from './library/pages'
import { PHOTO } from './library/photo'
import { PRESENTATIONS } from './library/presentations'
import { PRINT } from './library/print'
import { PRINT_SHOP } from './library/printShop'
import { SOCIAL } from './library/social'
import { STUDIO_TEMPLATES } from './library/studios'
import { category } from './categories'
import type { PrintGroup, Template, TemplateStyle } from './types'

/** Editor's picks, best first. Everything else follows in listed order. */
const PICKS = ['deck-studio', 'post-roast', 'poster-type', 'flyer-ramen', 'story-morning', 'invite-wedding', 'post-sale', 'card-block', 'thumb-food', 'info-steps', 'cv-clean', 'logo-seal', 'poster-jazz', 'deck-quarter', 'collage-prints']
/** The latest additions, newest first. */
const RECENT = ['ig-launch', 'li-milestone', 'pin-recipe', 'reel-steps', 'tok-question', 'ig-offer', 'deck-pitch', 'anim-reveal', 'board-mind', 'deck-creative', 'info-versus', 'collage-mosaic', 'collage-hero', 'wall-focus', 'poster-film', 'deck-lesson', 'invite-dinner', 'post-gig', 'doc-menu', 'banner-maker', 'cv-warm', 'brochure-travel', 'logo-tiles', 'cover-studio']

const at = (list: string[], id: string, fallback: number) => (list.includes(id) ? list.indexOf(id) : fallback)

export const TEMPLATES: Template[] = [...PRESENTATIONS, ...SOCIAL, ...PRINT, ...PAGES, ...DECKS, ...STUDIO_TEMPLATES, ...FEEDS, ...PRINT_SHOP, ...PHOTO].map((t, i) => ({
  ...t, rank: at(PICKS, t.id, 100 + i), added: 1000 - at(RECENT, t.id, 100 + i),
}))

/** What the older print templates are for. */
const GROUPS: Record<string, PrintGroup[]> = {
  'poster-jazz': ['Events'], 'poster-type': ['Events'], 'poster-beach': ['Events'], 'poster-film': ['Events'], 'flyer-ramen': ['Restaurants', 'Marketing'], 'flyer-fitness': ['Marketing', 'Events'], 'flyer-class': ['Education'], 'brochure-garden': ['Business', 'Marketing'], 'brochure-travel': ['Marketing'],
  'card-block': ['Business'], 'card-serif': ['Business'], 'card-pop': ['Business', 'Restaurants'], 'invite-birthday': ['Personal use', 'Events'], 'invite-wedding': ['Personal use', 'Events'], 'invite-dinner': ['Restaurants', 'Events'],
}
export const printGroups = (t: Template): PrintGroup[] => t.group ?? GROUPS[t.id] ?? []

export const template = (id: string): Template | undefined => TEMPLATES.find((t) => t.id === id)

export type ColorFamily = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'neutral'
export const COLOR_FAMILIES: { id: ColorFamily; name: string; swatch: string }[] = [
  { id: 'red', name: 'Red', swatch: '#D8343F' }, { id: 'orange', name: 'Orange', swatch: '#FF8A3D' }, { id: 'yellow', name: 'Yellow', swatch: '#FFD84D' },
  { id: 'green', name: 'Green', swatch: '#0B7A5B' }, { id: 'blue', name: 'Blue', swatch: '#2F6F9F' }, { id: 'purple', name: 'Purple', swatch: '#8B6FE0' },
  { id: 'pink', name: 'Pink', swatch: '#FFB9C6' }, { id: 'neutral', name: 'Neutral', swatch: '#C9CFCB' },
]

export function colorFamily(hex: string): ColorFamily {
  const [h, s, l] = toHsl(hex)
  if (s < 0.14 || l > 0.95 || l < 0.1) return 'neutral'
  if (h >= 325 || (h < 12 && l > 0.72)) return h >= 345 && l < 0.6 ? 'red' : 'pink'
  if (h < 12) return 'red'
  if (h < 40) return 'orange'
  if (h < 66) return 'yellow'
  if (h < 175) return 'green'
  if (h < 245) return 'blue'
  return 'purple'
}

export type Orientation = 'landscape' | 'portrait' | 'square'
export const orientation = (t: Template): Orientation => {
  const c = category(t.categoryId)
  return c.width === c.height ? 'square' : c.width > c.height ? 'landscape' : 'portrait'
}

/** Templates for social media, by platform and by what a post is for. */
const ON_FEEDS = ['social', 'instagram-post', 'instagram-story', 'reel-cover', 'facebook-post', 'facebook-cover', 'linkedin-post', 'pinterest-pin', 'youtube-thumbnail', 'tiktok-cover']
const size = (...ids: string[]) => (t: Template) => ids.includes(t.categoryId), about = (...words: string[]) => (t: Template) => ON_FEEDS.includes(t.categoryId) && t.tags.split(' ').some((w) => words.includes(w))
export const SOCIAL_COLLECTIONS: { id: string; name: string; has: (t: Template) => boolean }[] = [
  { id: 'all', name: 'All', has: size(...ON_FEEDS) },
  { id: 'instagram-posts', name: 'Instagram posts', has: size('instagram-post', 'social') }, { id: 'instagram-stories', name: 'Instagram stories', has: size('instagram-story') }, { id: 'reel-covers', name: 'Instagram reel covers', has: size('reel-cover') },
  { id: 'facebook-posts', name: 'Facebook posts', has: size('facebook-post') }, { id: 'facebook-covers', name: 'Facebook covers', has: size('facebook-cover') }, { id: 'linkedin-posts', name: 'LinkedIn posts', has: size('linkedin-post') }, { id: 'pinterest-pins', name: 'Pinterest pins', has: size('pinterest-pin') },
  { id: 'youtube-thumbnails', name: 'YouTube thumbnails', has: size('youtube-thumbnail') }, { id: 'tiktok-covers', name: 'TikTok covers', has: size('tiktok-cover') },
  { id: 'promotions', name: 'Promotional graphics', has: about('promotion', 'offer', 'sale', 'discount') }, { id: 'products', name: 'Product announcements', has: about('launch', 'product') },
  { id: 'education', name: 'Educational posts', has: about('education', 'learn', 'tutorial', 'tips') }, { id: 'business', name: 'Business announcements', has: about('business', 'announcement', 'hiring') },
]

export type TemplateSort = 'recommended' | 'popular' | 'recent'

export interface TemplateQuery {
  text: string
  categoryId: string | null
  style: TemplateStyle | null
  color: ColorFamily | null
  orientation: Orientation | null
  tier: 'free' | 'premium' | null
  favorites: string[] | null
  sort: TemplateSort
  /** One of the social media collections. */
  social?: string | null
}

export const EMPTY_QUERY: TemplateQuery = { text: '', categoryId: null, style: null, color: null, orientation: null, tier: null, favorites: null, sort: 'recommended' }

/** `uses` counts this person's own use of each template; `recentCategories` are what they made lately. */
export function searchTemplates(q: TemplateQuery, uses: Record<string, number> = {}, recentCategories: string[] = []): Template[] {
  const words = q.text.toLowerCase().split(/\s+/).filter(Boolean)
  const score = (t: Template) => (recentCategories.includes(t.categoryId) ? 200 - recentCategories.indexOf(t.categoryId) * 30 : 0) - t.rank
  const collection = q.social ? SOCIAL_COLLECTIONS.find((c) => c.id === q.social) ?? SOCIAL_COLLECTIONS[0] : null
  return TEMPLATES.filter((t) => {
    if (collection && !collection.has(t)) return false
    if (q.categoryId && t.categoryId !== q.categoryId) return false
    if (q.style && t.style !== q.style) return false
    if (q.tier && t.tier !== q.tier) return false
    if (q.orientation && orientation(t) !== q.orientation) return false
    if (q.color && !t.colors.some((c) => colorFamily(c) === q.color)) return false
    if (q.favorites && !q.favorites.includes(t.id)) return false
    const hay = `${t.name} ${t.tags} ${t.style} ${category(t.categoryId).name}`.toLowerCase()
    return words.every((w) => hay.includes(w) || (w.length > 3 && w.endsWith('s') && hay.includes(w.slice(0, -1))))
  }).sort((a, b) =>
    q.sort === 'recent' ? b.added - a.added
      : q.sort === 'popular' ? (uses[b.id] ?? 0) - (uses[a.id] ?? 0) || a.rank - b.rank
        : score(b) - score(a))
}
