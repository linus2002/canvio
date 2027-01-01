import type { Ask, Filters, FoundType, Look, Sort } from './types'

/* How the library is divided up for browsing. Every topic is a search of its own, so it grows with the libraries behind it. */

export interface Topic {
  id: string
  label: string
  /** What is searched for. Without it everything in the group is shown. */
  q?: string
  /** Narrows to a finer kind of CANVIO's own pieces. */
  group?: string
  /** Where the pieces are of another type than the category: borders are shapes, also when looked for under graphics. */
  type?: FoundType
  look?: Look
  /** A family of icon collections. */
  set?: string
}
export interface Category { id: string; title: string; type: FoundType; /** Shown on the first page: a search that gives a good first impression. */ peek: Topic; topics: Topic[]; hint?: string }

/** `Label`, or `Label|what to search for`. */
const t = (label: string, more: Omit<Topic, 'id' | 'label'> = {}): Topic => { const [name, q] = label.split('|'); return { id: name.toLowerCase(), label: name, ...(q ? { q } : {}), ...more } }
const list = (...names: string[]): Topic[] => names.map((n) => t(n.includes('|') ? n : `${n}|${n.toLowerCase()}`))
const category = (id: string, title: string, type: FoundType, topics: Topic[], hint?: string): Category => ({ id, title, type, topics, peek: topics[0], ...(hint ? { hint } : {}) })

export const CATEGORIES: Category[] = [
  category('graphics', 'Graphics', 'graphic', [
    t('Decorative', { group: 'decorative' }), t('Abstract', { group: 'abstract' }), t('Geometric|geometric'), t('3D', { type: 'illustration', look: '3d' }), t('Gradient|star', { look: 'gradient' }), t('Line art|line art', { group: 'lineart' }), t('Hand drawn|flower', { look: 'hand' }), t('Doodles|doodle', { group: 'doodle' }),
    t('Borders', { type: 'shape', group: 'border' }), t('Frames', { type: 'frame' }), t('Dividers', { type: 'shape', group: 'divider' }), t('Arrows', { type: 'shape', group: 'arrow' }), t('Ribbons|ribbon', { group: 'ribbon' }), t('Banners|banner', { group: 'banner' }), t('Labels|label', { group: 'label' }), t('Badges|badge', { group: 'badge' }),
    t('Speech bubbles|speech bubble', { group: 'bubble' }), t('Callouts|callout', { group: 'callout' }), t('Patterns', { group: 'pattern' }), t('Textures', { group: 'texture' }), t('Overlays', { group: 'overlay' }),
    ...list('Business', 'Education|book', 'Medical|heart pulse', 'Technology|laptop', 'Nature', 'People', 'Infographic elements|chart'),
  ]),
  category('illustrations', 'Illustrations', 'illustration', [
    t('Flat', { group: 'illustration' }), t('3D', { look: '3d' }), t('Cartoon|cat', { look: 'cartoon' }), t('Minimalist|home', { look: 'minimal' }), t('Hand drawn|person', { look: 'hand' }), t('Isometric|isometric'), t('People and characters|person', { group: 'character' }),
    ...list('Business', 'Education|school', 'Technology|computer', 'Healthcare|health', 'Medical|hospital', 'Finance|money', 'Nature|tree', 'Food', 'Travel', 'Abstract'),
  ]),
  category('photos', 'Photos', 'photo', list('Nature|mountain landscape', 'People|people', 'Business|business', 'Office|office desk', 'Technology|laptop computer', 'Healthcare|medical', 'Education|classroom students', 'Food|food dish', 'Restaurants|restaurant', 'Travel|travel beach', 'Architecture|architecture building', 'Interior design|living room interior', 'Animals|wild animal', 'Products|bottle', 'Lifestyle|cafe', 'Fashion|fashion clothing', 'Events|festival concert', 'Sports|sports athlete', 'Transportation|train', 'Abstract|abstract texture', 'Backgrounds|sky clouds', 'Space|galaxy')),
  category('icons', 'Icons', 'icon', [...list('General|star', 'Business'), t('Social media|social', { group: 'social' }), ...list('Technology|computer', 'Healthcare|medical', 'Education|school', 'Finance|money', 'Communication|message', 'Transportation|car', 'Food', 'Interface|menu', 'E-commerce|shopping', 'Weather', 'Navigation|map', 'Productivity|calendar', 'Nature|leaf'), t('Flags|flag', { set: 'flag' })]),
  category('shapes', 'Shapes', 'shape', [
    t('Basic', { group: 'basic' }), t('Complex', { group: 'geometric' }), t('Organic', { group: 'organic' }), t('Blobs|blob', { group: 'organic' }), t('3D shapes', { group: '3d' }), t('Lines', { group: 'line' }), t('Arrows', { group: 'arrow' }), t('Borders', { group: 'border' }), t('Dividers', { group: 'divider' }), t('Grids', { type: 'frame', group: 'grid' }),
    t('Tables|table', { type: 'diagram' }), t('Charts', { type: 'chart' }), t('Diagrams', { type: 'diagram' }), t('Mind maps|mind map', { type: 'diagram' }), t('Timelines|timeline', { type: 'diagram' }), t('Infographic elements', { type: 'diagram', group: 'infographic' }), t('Decorative patterns', { type: 'graphic', group: 'pattern' }), t('Background textures', { type: 'background', group: 'texture' }),
  ]),
  category('stickers', 'Stickers', 'sticker', [
    t('Static', { group: 'static' }), t('Animated', { group: 'animated' }), t('Emojis', { group: 'emoji' }), t('Reactions|thumbs', { set: 'emoji' }), t('Cute|cat', { look: 'cartoon' }), t('Seasonal|season', { group: 'season' }), t('Celebration|party'),
    t('Christmas|gift', { set: 'christmas' }), t('Halloween|ghost', { set: 'halloween' }), t('Valentine|heart', { set: 'valentine' }), t('Lunar New Year|lantern', { set: 'lunar' }), t('Diwali|lamp', { set: 'diwali' }), ...list('Education|school', 'Business|money', 'Social media|like', 'Symbols|star'),
  ]),
  category('frames', 'Frames and grids', 'frame', [t('Geometric', { group: 'geometric' }), t('Circular', { group: 'circle' }), t('Organic', { group: 'organic' }), t('Instant photo', { group: 'polaroid' }), t('Photo grids', { group: 'grid' }), t('Collage layouts', { group: 'collage' })], 'Drop a picture on the empty part.'),
  category('videos', 'Videos', 'video', list('Nature|ocean waves', 'Stock clips|timelapse', 'Business|workplace', 'Lifestyle|walking street', 'Technology|computer', 'Food|cooking', 'Travel|travel', 'City|city traffic', 'Animals|bird', 'Transportation|train', 'Space|earth space', 'Abstract motion|abstract animation', 'Animated backgrounds|clouds', 'Motion graphics|motion graphics'), 'In a design, a still frame is added. The video editor uses the moving clip.'),
  category('audio', 'Audio', 'audio', [t('Sound effects'), t('Background music|piano music', { group: 'music' }), t('Ambient|ambience', { group: 'ambient' }), t('Nature sounds|birds singing'), t('Instrumental|guitar', { group: 'music' }), t('Corporate|electronic music', { group: 'music' }), t('Cinematic|orchestra', { group: 'music' }), t('Transitions', { group: 'transition' }), t('Notifications', { group: 'notification' }), t('Voice and narration|librivox', { group: 'voice' })], 'Audio goes into the video editor. Elsewhere it is kept in your media library.'),
  category('backgrounds', 'Backgrounds', 'background', [
    t('Gradients', { group: 'gradient' }), t('Solid', { group: 'solid' }), t('Patterns', { group: 'pattern' }), t('Abstract|abstract'), t('Textured', { group: 'texture' }), ...list('Paper', 'Fabric', 'Marble', 'Concrete', 'Wood', 'Nature|forest landscape', 'Technology|circuit board'), t('Professional', { group: 'professional' }), t('Seasonal|autumn leaves'), t('Minimalist', { group: 'minimal' }),
  ], 'A background fills the page behind everything else.'),
  category('charts', 'Charts', 'chart', [t('All charts')]),
  category('diagrams', 'Diagrams', 'diagram', [t('Infographic', { group: 'infographic' }), t('Flow and planning', { group: 'board' }), ...list('Tables|table', 'Timelines|timeline', 'Mind maps|mind map', 'Processes|steps')]),
  category('mockups', 'Mockups', 'mockup', [t('All mockups'), ...list('Smartphone', 'Laptop', 'Desktop', 'Tablet', 'Packaging', 'Product', 'T-shirt|shirt', 'Poster', 'Book', 'Business card', 'Billboard', 'Social media|social post')], 'Drop a picture on the empty part.'),
]
export const categoryOf = (type: FoundType): Category => CATEGORIES.find((c) => c.type === type)!

/** The search behind a topic. What somebody chose themselves goes before what the topic says. */
export const askFor = (c: Pick<Category, 'type'>, topic: Topic, filters: Filters = {}, sort: Sort = 'best'): Ask => ({ type: topic.type ?? c.type, q: topic.q ?? '', topic: topic.id, ...(topic.group ? { group: topic.group } : {}), ...(topic.set ? { set: topic.set } : {}), ...(sort === 'best' ? {} : { sort }), filters: topic.look ? { look: topic.look, ...filters } : filters })

/* Collections on the first page */

export interface Feature { id: string; title: string; about: string; type: FoundType; topic: Topic; /** Months it is shown first, from 0. */ months?: number[] }
const feature = (id: string, title: string, about: string, type: FoundType, topic: Omit<Topic, 'id' | 'label'>, months?: number[]): Feature => ({ id, title, about, type, topic: { id, label: title, ...topic }, ...(months ? { months } : {}) })
const FEATURES: Feature[] = [
  feature('christmas', 'Christmas', 'Festive stickers', 'sticker', { q: 'gift', set: 'christmas' }, [10, 11]),
  feature('lunar', 'Lunar New Year', 'Lanterns and luck', 'sticker', { q: 'lantern', set: 'lunar' }, [0]),
  feature('valentine', 'Valentine', 'Hearts and flowers', 'sticker', { q: 'heart', set: 'valentine' }, [1]),
  feature('diwali', 'Diwali', 'Lamps and lights', 'sticker', { q: 'lamp', set: 'diwali' }, [9, 10]),
  feature('halloween', 'Halloween', 'A little spooky', 'sticker', { q: 'ghost', set: 'halloween' }, [8, 9]),
  feature('soft3d', '3D pictures', 'Over a thousand to pick from', 'illustration', { look: '3d' }),
  feature('materials', 'Real materials', 'Stone, paper, fabric and wood', 'background', { group: 'texture' }),
  feature('glass', 'Gradients and glass', 'Bright, see-through graphics', 'graphic', { q: 'chart', look: 'gradient' }),
  feature('drawn', 'Drawn by hand', 'Loose and friendly', 'illustration', { q: 'flower', look: 'hand' }),
  feature('faces', 'Characters', 'People for your story', 'illustration', { q: 'person', group: 'character' }),
  feature('lively', 'Moving stickers', 'They keep moving in films', 'sticker', { group: 'animated' }),
]
/** This season first, then the ones that are always there. Seasons that are far away are left out. */
export const features = (month = new Date().getMonth()): Feature[] => FEATURES.filter((f) => !f.months || f.months.includes(month))
