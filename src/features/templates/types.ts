import type { PageDoc } from '@/types'

export const STYLES = ['Minimal', 'Bold', 'Playful', 'Elegant', 'Retro', 'Corporate'] as const
export type TemplateStyle = (typeof STYLES)[number]

/** What a printed piece is for. */
export const PRINT_GROUPS = ['Business', 'Education', 'Healthcare', 'Restaurants', 'Events', 'Marketing', 'Retail', 'Personal use', 'Packaging', 'Publishing'] as const
export type PrintGroup = (typeof PRINT_GROUPS)[number]

export interface Template {
  id: string
  name: string
  categoryId: string
  style: TemplateStyle
  tier: 'free' | 'premium'
  /** Release order; higher is newer. */
  added: number
  /** Editorial ranking; lower is more prominent. */
  rank: number
  tags: string
  colors: string[]
  group?: PrintGroup[]
  build: () => PageDoc[]
}

export type TemplateSource = Omit<Template, 'added' | 'rank'>
