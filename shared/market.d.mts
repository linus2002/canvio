export interface MarketCategory { id: string; name: string; one: string; projects: string[]; files: string[]; hidden?: boolean; about?: string }
export interface MarketLicence { name: string; can: string[]; not: string[]; credit?: boolean; free?: boolean; terms?: boolean }
export interface ReportReason { name: string; on: ('item' | 'review' | 'creator')[]; rights?: boolean }
export const PROJECTS: string[]
export const FILES: Record<string, string[]>
export const CATEGORIES: MarketCategory[]
export const MOST: { tags: number; files: number; pictures: number; about: number; price: number; collection: number; links: number }
export function mimesOf(c: Pick<MarketCategory, 'files'> | undefined): string[]
export type LicenceId = 'personal' | 'commercial' | 'credit' | 'extended' | 'public' | 'own'
export const LICENCES: Record<LicenceId, MarketLicence>
export const LICENCE_IDS: LicenceId[]
export type MarketPlan = 'free' | 'paid' | 'premium'
export const PLANS: MarketPlan[]
export const CURRENCIES: string[]
export const REASONS: Record<string, ReportReason>
export function priceOf(i: { price: number; sale?: number | null; saleUntil?: number | null }, now?: number): number
export function forOthers<T>(content: T, o?: { notes?: boolean }): T
export function webLink(v: unknown): string | null
