import { PRODUCTS, pixelsOf } from '@/features/print/products'
import { sizeText } from '@/features/print/units'
import type { ProjectKind } from '@/types'

export interface Category {
  id: string
  name: string
  singular: string
  width: number
  height: number
  /** Shown in place of pixels where print sizes are more familiar. */
  size: string
  tint: string
  art: string
  kind?: ProjectKind
  hint: string
}

const PX = (w: number, h: number) => `${w} × ${h} px`

export const CATEGORIES: Category[] = [
  { id: 'presentation', name: 'Presentations', singular: 'Presentation', width: 1920, height: 1080, size: '16:9', tint: '#DCC8FF', art: 'laptop', hint: 'Slides with notes, transitions and a presenter view' },
  { id: 'social', name: 'Social media posts', singular: 'Social media post', width: 1080, height: 1080, size: PX(1080, 1080), tint: '#FFD3F1', art: 'st-heart', hint: 'Square posts for any feed' },
  { id: 'instagram-story', name: 'Instagram stories', singular: 'Instagram story', width: 1080, height: 1920, size: PX(1080, 1920), tint: '#FFC2EC', art: 'st-sun', hint: 'Full-screen vertical stories' },
  { id: 'facebook-post', name: 'Facebook posts', singular: 'Facebook post', width: 1200, height: 630, size: PX(1200, 630), tint: '#CFCBFF', art: 'megaphone', hint: 'Landscape posts and link previews' },
  { id: 'facebook-cover', name: 'Facebook covers', singular: 'Facebook cover', width: 1640, height: 624, size: PX(1640, 624), tint: '#E6D3FF', art: 'hills', hint: 'Page headers that crop well on phones' },
  { id: 'poster', name: 'Posters', singular: 'Poster', width: 1587, height: 2245, size: 'A2 ratio', tint: '#F6C9FB', art: 'record', hint: 'Large prints for walls and windows' },
  { id: 'flyer', name: 'Flyers', singular: 'Flyer', width: 1240, height: 1754, size: 'A5 ratio', tint: '#FFD3F1', art: 'noodles', hint: 'Handouts for events and offers' },
  { id: 'brochure', name: 'Brochures', singular: 'Brochure', width: 1754, height: 1240, size: 'A4 tri-fold', tint: '#E6D3FF', art: 'branch', hint: 'Two sides, three panels each' },
  { id: 'business-card', name: 'Business cards', singular: 'Business card', width: 1050, height: 600, size: '3.5 × 2 in', tint: '#DCC8FF', art: 'steps', hint: 'Front and back, ready to print' },
  { id: 'logo', name: 'Logos', singular: 'Logo', width: 1000, height: 1000, size: PX(1000, 1000), tint: '#F6C9FB', art: 'st-bolt', hint: 'Marks you can export with a clear background' },
  { id: 'invitation', name: 'Invitations', singular: 'Invitation', width: 1400, height: 1960, size: '5 × 7 in', tint: '#FFC2EC', art: 'balloons', hint: 'Birthdays, weddings and get-togethers' },
  { id: 'resume', name: 'Resumes', singular: 'Resume', width: 1240, height: 1754, size: 'A4', tint: '#CFCBFF', art: 'st-new', hint: 'Clear one-page layouts' },
  { id: 'document', name: 'Documents', singular: 'Document', width: 1240, height: 1754, size: 'A4', tint: '#E6D3FF', art: 'books', hint: 'Letters, reports and one-pagers' },
  { id: 'infographic', name: 'Infographics', singular: 'Infographic', width: 1000, height: 2500, size: PX(1000, 2500), tint: '#FFD3F1', art: 'bulb', hint: 'Tall layouts for facts and steps' },
  { id: 'youtube-thumbnail', name: 'YouTube thumbnails', singular: 'YouTube thumbnail', width: 1280, height: 720, size: PX(1280, 720), tint: '#FFC2EC', art: 'camera', hint: 'Readable at the smallest size' },
  { id: 'youtube-banner', name: 'YouTube banners', singular: 'YouTube banner', width: 2560, height: 1440, size: PX(2560, 1440), tint: '#CFCBFF', art: 'sea', hint: 'Keeps the message inside the safe area' },
  { id: 'tiktok', name: 'TikTok videos', singular: 'TikTok video', width: 1080, height: 1920, size: PX(1080, 1920), tint: '#DCC8FF', art: 'record', kind: 'video', hint: 'Opens the video editor' },
  { id: 'collage', name: 'Photo collages', singular: 'Photo collage', width: 1200, height: 1200, size: PX(1200, 1200), tint: '#F6C9FB', art: 'bloom', hint: 'Frames that hold your photos' },
  { id: 'wallpaper', name: 'Desktop wallpapers', singular: 'Desktop wallpaper', width: 2560, height: 1440, size: PX(2560, 1440), tint: '#E6D3FF', art: 'bauhaus', hint: 'Sharp on large screens' },
  { id: 'custom', name: 'Custom size designs', singular: 'Custom design', width: 1200, height: 1200, size: 'Any size', tint: '#ECE6F4', art: 'palette', hint: 'Set your own width and height' },
]

/** Projects that start from a studio. They are not part of the size shelf. */
export const STUDIO_CATEGORIES: Category[] = [
  { id: 'animation', name: 'Animations', singular: 'Animation', width: 1080, height: 1080, size: PX(1080, 1080), tint: '#DCC8FF', art: 'st-bolt', kind: 'animation', hint: 'Moving graphics with a timeline' },
  { id: 'whiteboard', name: 'Whiteboards', singular: 'Whiteboard', width: 1600, height: 1000, size: 'No edges', tint: '#E6D3FF', art: 'st-chat', kind: 'whiteboard', hint: 'Notes, maps and flowcharts' },
  { id: 'writer', name: 'Text documents', singular: 'Text document', width: 1240, height: 1754, size: 'A4', tint: '#CFCBFF', art: 'books', kind: 'document', hint: 'Letters, reports and proposals' },
  { id: 'sheet', name: 'Spreadsheets', singular: 'Spreadsheet', width: 1200, height: 750, size: 'Rows and columns', tint: '#E6D3FF', art: 'books', kind: 'sheet', hint: 'Budgets, lists and calculations' },
  { id: 'email', name: 'Emails', singular: 'Email', width: 600, height: 750, size: '600 px wide', tint: '#FFC2EC', art: 'st-chat', kind: 'email', hint: 'Newsletters, offers and announcements' },
  { id: 'interactive', name: 'Interactive projects', singular: 'Interactive project', width: 1920, height: 1080, size: '16:9', tint: '#DCC8FF', art: 'st-bolt', hint: 'Pages to click through and explore' },
  { id: 'recording', name: 'Recordings', singular: 'Recording', width: 1920, height: 1080, size: '16:9', tint: '#FFD3F1', art: 'camera', kind: 'video', hint: 'Your screen, your camera and your voice' },
  { id: 'photo', name: 'Photo edits', singular: 'Photo edit', width: 1600, height: 1200, size: 'Photo size', tint: '#FFC2EC', art: 'camera', hint: 'A page the size of your photo' },
]

/** Sizes that belong to one platform. They have their own row, next to the twenty general ones. */
export const SOCIAL_CATEGORIES: Category[] = [
  { id: 'instagram-post', name: 'Instagram posts', singular: 'Instagram post', width: 1080, height: 1350, size: PX(1080, 1350), tint: '#FFC2EC', art: 'st-flower', hint: 'The tallest post the feed shows in full' },
  { id: 'reel-cover', name: 'Instagram reel covers', singular: 'Reel cover', width: 1080, height: 1920, size: PX(1080, 1920), tint: '#F6C9FB', art: 'camera', hint: 'Keep words in the middle, where the profile grid crops' },
  { id: 'linkedin-post', name: 'LinkedIn posts', singular: 'LinkedIn post', width: 1200, height: 1200, size: PX(1200, 1200), tint: '#CFCBFF', art: 'laptop', hint: 'Square posts for profiles and company pages' },
  { id: 'pinterest-pin', name: 'Pinterest pins', singular: 'Pinterest pin', width: 1000, height: 1500, size: PX(1000, 1500), tint: '#FFD3F1', art: 'st-pin', hint: 'Tall pins that link to your page' },
  { id: 'tiktok-cover', name: 'TikTok covers', singular: 'TikTok cover', width: 1080, height: 1920, size: PX(1080, 1920), tint: '#DCC8FF', art: 'st-bolt', hint: 'The still picture people see before they tap' },
]

/** Everything else that is printed. These are started from the Print page. */
export const PRINT_CATEGORIES: Category[] = PRODUCTS.filter((p) => !p.shelf).map((p) => {
  const s = p.sizes[0], { width, height } = pixelsOf(p, s)
  return { id: p.id, name: p.name, singular: p.singular, width, height, size: sizeText(s.w, s.h, s.unit ?? 'mm'), tint: p.tint, art: p.art, hint: p.hint }
})

export const VIDEO_SIZES = [
  { id: 'tiktok', name: 'Vertical video', width: 1080, height: 1920 },
  { id: 'video-wide', name: 'Landscape video', width: 1920, height: 1080 },
  { id: 'video-square', name: 'Square video', width: 1080, height: 1080 },
  { id: 'video-45', name: 'Feed video, 4:5', width: 1080, height: 1350 },
  { id: 'video-34', name: 'Portrait video, 3:4', width: 1080, height: 1440 },
  { id: 'video-43', name: 'Classic video, 4:3', width: 1440, height: 1080 },
]

export const category = (id: string): Category =>
  CATEGORIES.find((c) => c.id === id) ?? STUDIO_CATEGORIES.find((c) => c.id === id) ?? SOCIAL_CATEGORIES.find((c) => c.id === id) ?? PRINT_CATEGORIES.find((c) => c.id === id) ?? (id.startsWith('video') ? CATEGORIES.find((c) => c.id === 'tiktok')! : CATEGORIES[CATEGORIES.length - 1])

export const MIN_SIZE = 40
export const MAX_SIZE = 5000
