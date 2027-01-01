import type { PageDoc } from '@/types'

export const STYLES = ['Minimal', 'Bold', 'Playful', 'Elegant', 'Retro', 'Corporate'] as const
export type TemplateStyle = (typeof STYLES)[number]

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
  build: () => PageDoc[]
}

export type TemplateSource = Omit<Template, 'added' | 'rank'>
