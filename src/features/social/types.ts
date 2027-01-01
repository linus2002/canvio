import type { Metric, PlatformId, Repeat, TargetOptions } from '../../../shared/social.mjs'
import type { PublicUser } from '@/types'

/* The social workspace, as the server describes it. */

export type PostStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed'
export type Review = 'none' | 'pending' | 'approved' | 'changes' | 'rejected'
export type TargetStatus = 'waiting' | 'publishing' | 'checking' | 'published' | 'failed'
export type SocialRight = 'view' | 'comment' | 'create' | 'publish' | 'accounts'

export interface PlatformCard { id: PlatformId; login: string; ready: boolean; settings: string[] }
export interface Account {
  id: string; platform: PlatformId; kind: string; name: string; handle: string; url: string; status: 'ok' | 'expired'; note: string
  createdAt: number; checkedAt: number | null; restUntil: number | null; endsAt: number | null; connectedBy: PublicUser | null
  scopes: string[]; missing: string[]; paidNumbers: boolean; longest: number | null; numbers: { followers?: number } | null
}
export type CampaignStatus = 'planned' | 'active' | 'paused' | 'done'
export interface Campaign {
  id: string; name: string; description: string; objective: string; color: string; status: CampaignStatus; startsAt: number | null; endsAt: number | null
  accounts: string[]; tags: string[]; createdBy: PublicUser | null; posts: Partial<Record<PostStatus, number>>
}
export interface TemplateTarget { platform: PlatformId; format: string; text: string | null; options: TargetOptions }
export type SavedType = 'hashtags' | 'caption' | 'category' | 'label' | 'template'
export interface SavedData { tags?: string[]; group?: string; text?: string; link?: string; labels?: string[]; category?: string; targets?: TemplateTarget[]; color?: string }
export interface Saved { id: string; type: SavedType; name: string; data: SavedData; updatedAt: number }
export interface Stage { name: string; people: string[] }
export interface Social {
  can: SocialRight[]
  settings: { remind: number; zone: string; publishers: string[]; stages: Stage[] }
  platforms: PlatformCard[]; publicMedia: boolean; accounts: Account[]; now: number; campaigns: Campaign[]; saved: Saved[]
  counts: Partial<Record<PostStatus, number>>; waiting: number; queue: { waiting: number; running: number; late: number }
}

export interface MediaItem { id: string; name: string; mime: string; size: number; width: number | null; height: number | null; duration: number | null; thumb?: boolean; missing?: boolean }
export interface UsedMedia extends MediaItem { posts: { id: string; title: string; status: PostStatus }[]; campaigns: string[]; platforms: PlatformId[] }
export interface DesignRef { id: string; title: string; kind: string; online: boolean; pages: string[]; media: string[]; film: boolean; at: number }
export interface Target {
  id: string; accountId: string | null; platform: PlatformId; kind: string; accountName: string; format: string; text: string | null; options: TargetOptions
  status: TargetStatus; url: string | null; error: string; code: string; note: string; publishedAt: number | null
}
export interface Post {
  id: string; teamId: string | null; title: string; text: string; link: string; media: MediaItem[]; labels: string[]; category: string; design: DesignRef | null; campaignId: string | null
  status: PostStatus; review: Review; stage: number; stages: Stage[]; reviewers: string[]; whenApproved: boolean; askedBy: string | null
  createdBy: PublicUser | null; assignee: PublicUser | null; publishAt: number | null; zone: string; repeat: Repeat | null; seriesId: string | null
  publishedAt: number | null; rev: number; createdAt: number; updatedAt: number; targets: Target[]
}
export interface PostNote { id: string; kind: 'comment' | 'asked' | 'approved' | 'changes' | 'rejected'; stage: string | null; text: string; at: number; editedAt: number | null; author: PublicUser | null }
export interface LogLine { id: number; at: number; level: string; text: string; targetId: string | null; actor: PublicUser | null }
export interface FullPost extends Post {
  can: { edit: boolean; publish: boolean; decide: boolean }; notes: PostNote[]; log: LogLine[]
  series: { id: string; status: PostStatus; publishAt: number | null }[]; message?: string
}

export type Numbers = Record<Metric, number | null>
export interface PostNumbers {
  id: string; postId: string; title: string; platform: PlatformId; kind: string; accountId: string | null; accountName: string; format: string
  publishedAt: number; url: string | null; note: string; campaignId: string | null; design: DesignRef | null; remoteId: string | null; at: number | null; none: string | null; numbers: Numbers
}
export interface NumbersPage { posts: PostNumbers[]; followers: { accountId: string; days: { day: number; followers: number | null }[] }[]; sent: Partial<Record<PostStatus, number>> }
export interface TikTokChoices { nickname?: string; username?: string; privacy?: string[]; commentsOff?: boolean; duetOff?: boolean; stitchOff?: boolean; longest?: number | null }
export interface Choices extends TikTokChoices { boards?: { id: string; name: string }[] }
