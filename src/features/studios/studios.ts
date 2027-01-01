import type { ComponentType } from 'react'
import type { NavigateFunction } from 'react-router'
import type { DesignMeta, ProjectKind } from '@/types'

export interface StudioSize { name: string; categoryId: string; width: number; height: number; note?: string }

/** A ready-made start that is not a page template, such as a letter or a video outline. */
export interface Starter {
  id: string
  name: string
  group: string
  start: (go: NavigateFunction) => Promise<void>
  Preview: ComponentType
}

export interface Studio {
  id: string
  name: string
  /** One project, in the middle of a sentence. */
  noun: string
  plural: string
  /** What it is for, in a few words. */
  title: string
  line: string
  /** Colour of its name on a card. */
  ink: string
  kind: ProjectKind
  /** Projects and page templates that belong here. */
  categories: string[]
  sizes: StudioSize[]
  customSize?: boolean
  accept: string
  importHint: string
  starters?: () => Promise<{ STARTERS: Starter[] }>
}

const IMAGES = '.png,.jpg,.jpeg,.svg,.gif,.webp'

/** What people can make, and the editor each kind of project opens in. Kept free of editor code, so the dashboard stays light. */
export const STUDIOS: Studio[] = [
  {
    id: 'graphic', name: 'Graphic design', noun: 'design', plural: 'designs', title: 'Make print people stop and read', line: 'Posters, flyers, cards and invitations', ink: '#7100d6', kind: 'design', customSize: true,
    categories: ['poster', 'flyer', 'brochure', 'business-card', 'invitation', 'resume', 'document', 'wallpaper'], accept: `.canvio,${IMAGES},.pdf`, importHint: 'Open a .canvio file, or turn pictures and PDF pages into a design.',
    sizes: [
      { name: 'Poster', categoryId: 'poster', width: 1587, height: 2245 }, { name: 'Flyer', categoryId: 'flyer', width: 1240, height: 1754 }, { name: 'Brochure', categoryId: 'brochure', width: 1754, height: 1240 },
      { name: 'Business card', categoryId: 'business-card', width: 1050, height: 600 }, { name: 'Invitation', categoryId: 'invitation', width: 1400, height: 1960 }, { name: 'Wallpaper', categoryId: 'wallpaper', width: 2560, height: 1440 },
    ],
  },
  {
    id: 'presentation', name: 'Presentation', noun: 'presentation', plural: 'presentations', title: 'Tell your story slide by slide', line: 'Slides, notes and a presenter view', ink: '#00783b', kind: 'design', customSize: true,
    categories: ['presentation'], accept: `.canvio,${IMAGES},.pdf,.pptx`, importHint: 'PowerPoint slides stay editable. Every picture or PDF page becomes a slide.',
    sizes: [{ name: 'Widescreen', categoryId: 'presentation', width: 1920, height: 1080, note: '16:9' }, { name: 'Standard', categoryId: 'presentation', width: 1600, height: 1200, note: '4:3' }, { name: 'Phone', categoryId: 'presentation', width: 1080, height: 1920, note: '9:16' }],
  },
  {
    id: 'video', name: 'Video', noun: 'video', plural: 'videos', title: 'Turn clips into a finished film', line: 'Cut clips, add titles and sound', ink: '#cf0a2a', kind: 'video',
    categories: [], accept: `.canvio,.mp4,.webm,.mp3,.wav,.m4a,${IMAGES}`, importHint: 'Clips and pictures go on the timeline in order, sound goes underneath.',
    sizes: [{ name: 'Landscape', categoryId: 'video-wide', width: 1920, height: 1080, note: '16:9' }, { name: 'Vertical', categoryId: 'tiktok', width: 1080, height: 1920, note: '9:16' }, { name: 'Square', categoryId: 'video-square', width: 1080, height: 1080, note: '1:1' }],
    starters: () => import('@/features/video/starters'),
  },
  {
    id: 'document', name: 'Document', noun: 'document', plural: 'documents', title: 'Write pages that look designed', line: 'Letters, reports and proposals', ink: '#0f52e0', kind: 'document',
    categories: ['writer'], accept: `.canvio,.docx,.txt,.md,.html,.htm,${IMAGES}`, importHint: 'Opens Word, text, Markdown and web page files as editable documents.',
    sizes: [{ name: 'A4', categoryId: 'writer', width: 1240, height: 1754, note: '210 × 297 mm' }, { name: 'Letter', categoryId: 'writer', width: 1275, height: 1650, note: '8.5 × 11 in' }, { name: 'A4 landscape', categoryId: 'writer', width: 1754, height: 1240, note: '297 × 210 mm' }, { name: 'A5', categoryId: 'writer', width: 874, height: 1240, note: '148 × 210 mm' }],
    starters: () => import('@/features/documents/starters'),
  },
  {
    id: 'photo', name: 'Photo editing', noun: 'photo', plural: 'photos', title: 'Bring out the best in a photo', line: 'Crop, correct and retouch a picture', ink: '#8f5a00', kind: 'design',
    categories: ['photo'], accept: `.canvio,${IMAGES}`, importHint: 'The page takes the size of the photo, with the adjustments open.', sizes: [],
  },
  {
    id: 'collage', name: 'Collage', noun: 'collage', plural: 'collages', title: 'Put your favourite photos together', line: 'Grids and frames for your photos', ink: '#cc0a70', kind: 'design', customSize: true,
    categories: ['collage'], accept: `.canvio,${IMAGES}`, importHint: 'Pick several photos and they are laid out for you.',
    sizes: [{ name: 'Square', categoryId: 'collage', width: 1200, height: 1200 }, { name: 'Portrait', categoryId: 'collage', width: 1080, height: 1350 }, { name: 'Landscape', categoryId: 'collage', width: 1800, height: 1200 }, { name: 'Story', categoryId: 'collage', width: 1080, height: 1920 }],
  },
  {
    id: 'whiteboard', name: 'Whiteboard', noun: 'whiteboard', plural: 'whiteboards', title: 'Think out loud with your team', line: 'Notes, mind maps and flowcharts', ink: '#00767a', kind: 'whiteboard',
    categories: ['whiteboard'], accept: `.canvio,${IMAGES}`, importHint: 'Pictures are laid out side by side on a new board.', sizes: [{ name: 'Blank board', categoryId: 'whiteboard', width: 1600, height: 1000, note: 'Room in every direction' }],
  },
  {
    id: 'infographic', name: 'Infographic', noun: 'infographic', plural: 'infographics', title: 'Turn numbers into a clear picture', line: 'Charts, timelines and comparisons', ink: '#b83f00', kind: 'design', customSize: true,
    categories: ['infographic'], accept: `.canvio,${IMAGES}`, importHint: 'Open a .canvio file, or start from a picture.',
    sizes: [{ name: 'Tall', categoryId: 'infographic', width: 1000, height: 2500 }, { name: 'Page', categoryId: 'infographic', width: 1240, height: 1754, note: 'A4' }, { name: 'Wide', categoryId: 'infographic', width: 1600, height: 900 }, { name: 'Square', categoryId: 'infographic', width: 1080, height: 1080 }],
  },
  {
    id: 'logo', name: 'Logo design', noun: 'logo', plural: 'logos', title: 'Make a mark that stays', line: 'Marks with a clear background', ink: '#322cd0', kind: 'design', customSize: true,
    categories: ['logo'], accept: `.canvio,${IMAGES}`, importHint: 'Open a .canvio file, or trace over a sketch.', sizes: [{ name: 'Square mark', categoryId: 'logo', width: 1000, height: 1000 }, { name: 'Wide mark', categoryId: 'logo', width: 1600, height: 600 }],
  },
  {
    id: 'social', name: 'Social media', noun: 'post', plural: 'posts', title: 'Fill your feed with good posts', line: 'Posts, stories, covers and thumbnails', ink: '#0072aa', kind: 'design', customSize: true,
    categories: ['social', 'instagram-story', 'facebook-post', 'facebook-cover', 'youtube-thumbnail', 'youtube-banner', 'instagram-post', 'reel-cover', 'linkedin-post', 'pinterest-pin', 'tiktok-cover'], accept: `.canvio,${IMAGES}`, importHint: 'Start a square post from a picture.',
    sizes: [
      { name: 'Square post', categoryId: 'social', width: 1080, height: 1080 }, { name: 'Instagram story', categoryId: 'instagram-story', width: 1080, height: 1920 }, { name: 'Facebook post', categoryId: 'facebook-post', width: 1200, height: 630 },
      { name: 'Facebook cover', categoryId: 'facebook-cover', width: 1640, height: 624 }, { name: 'YouTube thumbnail', categoryId: 'youtube-thumbnail', width: 1280, height: 720 }, { name: 'YouTube banner', categoryId: 'youtube-banner', width: 2560, height: 1440 },
      { name: 'Instagram post', categoryId: 'instagram-post', width: 1080, height: 1350 }, { name: 'LinkedIn post', categoryId: 'linkedin-post', width: 1200, height: 1200 }, { name: 'Pinterest pin', categoryId: 'pinterest-pin', width: 1000, height: 1500 }, { name: 'TikTok cover', categoryId: 'tiktok-cover', width: 1080, height: 1920 },
    ],
  },
  {
    id: 'animation', name: 'Animation', noun: 'animation', plural: 'animations', title: 'Set your designs in motion', line: 'Move anything with keyframes', ink: '#4a7300', kind: 'animation', customSize: true,
    categories: ['animation'], accept: `.canvio,${IMAGES}`, importHint: 'Bring in pictures to animate. A saved design can be animated from its File menu.',
    sizes: [{ name: 'Square', categoryId: 'animation', width: 1080, height: 1080 }, { name: 'Vertical', categoryId: 'animation', width: 1080, height: 1920 }, { name: 'Landscape', categoryId: 'animation', width: 1920, height: 1080 }],
  },
  { id: 'custom', name: 'Custom canvas', noun: 'design', plural: 'designs', title: 'Start from any size you like', line: 'Your own width and height', ink: '#a800ad', kind: 'design', customSize: true, categories: ['custom'], accept: `.canvio,${IMAGES},.pdf`, importHint: 'The page takes the size of the first picture.', sizes: [] },
]

/** Spreadsheets have a page of their own, next to the twelve studios. */
export const SHEETS: Studio = {
  id: 'sheet', name: 'Sheets', noun: 'spreadsheet', plural: 'spreadsheets', title: 'Make sense of your numbers', line: 'Budgets, lists and calculations', ink: '#00783b', kind: 'sheet', categories: ['sheet'],
  sizes: [{ name: 'Blank spreadsheet', categoryId: 'sheet', width: 1200, height: 750 }], accept: '.canvio,.xlsx,.csv,.tsv', importHint: 'Opens Excel workbooks and CSV files as editable spreadsheets.',
}

/** Emails have their own page too. */
export const EMAILS: Studio = {
  id: 'email', name: 'Email', noun: 'email', plural: 'emails', title: 'Write emails people open', line: 'Newsletters, offers and news', ink: '#c22a3c', kind: 'email', categories: ['email'],
  sizes: [{ name: 'Blank email', categoryId: 'email', width: 600, height: 750 }], accept: `.canvio,${IMAGES}`, importHint: 'Starts an email with your pictures in it.',
}

/** The 3D picture of a studio, on a clear background. */
export const studioPicture = (s: Pick<Studio, 'id'>): string => `/brand/studios/${s.id}.webp`

export const studio = (id: string | undefined): Studio | undefined => (id === 'sheet' ? SHEETS : id === 'email' ? EMAILS : STUDIOS.find((s) => s.id === id))

/** The studio a project belongs to. */
export const studioOf = (d: Pick<DesignMeta, 'kind' | 'categoryId'>): Studio =>
  d.kind === 'sheet' ? SHEETS : d.kind === 'email' ? EMAILS : (d.kind === 'design' ? STUDIOS.find((s) => s.categories.includes(d.categoryId)) : STUDIOS.find((s) => s.kind === d.kind)) ?? STUDIOS[STUDIOS.length - 1]
