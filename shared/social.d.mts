export type PlatformId = 'facebook' | 'instagram' | 'tiktok' | 'linkedin' | 'pinterest' | 'youtube' | 'x'
export type Metric = 'impressions' | 'views' | 'reach' | 'engagement' | 'likes' | 'comments' | 'shares' | 'saves' | 'clicks'
export interface MediaRule { max?: number; bytes: number; types: string[]; seconds?: [number, number]; edge?: [number, number]; public?: boolean; onlyAmong?: boolean }
export interface PostFormat { id: string; name: string; needs?: 'media' | 'video' | 'image'; best: [number, number]; ratio?: [number, number]; soft?: boolean; noText?: boolean; text?: number; title?: number; images?: MediaRule & { max: number }; video?: MediaRule; mix?: boolean }
export interface PlatformInfo { name: string; account: string; connector: string; color: string; text: number; title?: number; needsTitle?: boolean; board?: boolean; hashtags?: number; mentionLimit?: number; mentions: boolean; plainLinks?: boolean; formats: PostFormat[]; about: string }
export const PLATFORMS: Record<PlatformId, PlatformInfo>
export const PLATFORM_IDS: PlatformId[]
export function formatOf(platform: PlatformId, id?: string | null): PostFormat
export const METRICS: Metric[]
export const METRIC_NAMES: Record<Metric | 'followers', string>
export const GIVES: Record<PlatformId, (Metric | 'followers')[]>
export function gives(platform: PlatformId, kind: string, metric: Metric | 'followers'): boolean
export function whyNot(platform: PlatformId, kind: string, metric: Metric | 'followers'): string
export function hashtagsIn(s: string): string[]
export function mentionsIn(s: string): string[]
export function weigh(platform: PlatformId, s: string): number
export interface MediaFacts { mime: string; size: number; width?: number | null; height?: number | null; duration?: number | null }
export interface TargetOptions { title?: string; boardId?: string; boardName?: string; altText?: string; coverId?: string; privacy?: string; madeForKids?: boolean; tags?: string; noComments?: boolean; allowComments?: boolean; allowDuet?: boolean; allowStitch?: boolean; commercial?: boolean; ownBrand?: boolean; branded?: boolean; agreed?: boolean; madeByAi?: boolean; toFeed?: boolean }
export interface PostWords { text?: string; link?: string; media?: MediaFacts[] }
export interface TargetWords { text?: string | null; format?: string; options?: TargetOptions }
export function wordsFor(platform: PlatformId, post: PostWords, target: TargetWords): string
export interface Problem { level: 'stop' | 'note'; text: string }
export function problems(platform: PlatformId, post: PostWords, target: TargetWords, server?: { publicMedia?: boolean; longest?: number }): Problem[]
export interface Clock { year: number; month: number; day: number; hour: number; minute: number; second?: number }
export function isZone(tz: unknown): boolean
export function clock(at: number, tz: string): Required<Clock>
export function moment(c: Clock, tz: string): number
export const EVERY: ('day' | 'week' | 'month')[]
export interface Repeat { every: 'day' | 'week' | 'month'; interval: number; days?: number[]; day?: number; until?: number | null }
export function nextTime(at: number, tz: string, repeat: Repeat | null | undefined): number | null
