import type { LicenceId, MarketPlan } from '@shared/market.mjs'
import type { DesignContent, ProjectKind, PublicUser } from '@/types'

/* The marketplace as the server describes it. */

export interface Maker extends PublicUser { verified: boolean }
export interface Pic { id: string; url: string; w: number | null; h: number | null }
export interface ItemCard {
  id: string; kind: 'template' | 'file'; name: string; category: string; tags: string; licence: LicenceId
  plan: MarketPlan; price: number; currency: string; sale: number | null; saleUntil: number | null
  creator: Maker; featured: boolean; pick: boolean; n: number; got: number; saves: number; reviews: number; stars: number | null
  publishedAt: number; updatedAt: number; project: ProjectKind | null; pages: number | null; width: number | null; height: number | null; duration: number | null; files: number; pic: Pic | null; pics: number
}
export interface Gone { id: string; name: string; gone: true }
export const isGone = (i: ItemCard | Gone): i is Gone => 'gone' in i
export interface Shelf { id: string; name: string; one: string; about: string; projects: string[]; files: string[]; n: number }
export interface Found { total: number; page: number; pages: number; items: ItemCard[]; guessed: boolean }
export interface Collection { id: string; kind: 'creator' | 'editor' | 'season'; title: string; about: string; by: Maker; startsAt: number | null; endsAt: number | null; live: boolean; updatedAt: number; total: number; items: ItemCard[]; own?: boolean }
export interface Creator extends Maker { about: string; links: string[]; cover: string | null; featured: boolean; since: number; resources: number; got: number; reviews: number; stars: number | null; followers: number; following: number; pics: Pic[] }
export interface CreatorPage extends Creator { items: ItemCard[]; collections: Collection[]; follows: boolean; own: boolean }
export interface Front {
  total: number; categories: Shelf[]; featured: ItemCard[]; picks: ItemCard[]; trending: ItemCard[]; popular: ItemCard[]; recent: ItemCard[]; recommended: ItemCard[]; free: ItemCard[]; paid: ItemCard[]; offers: ItemCard[]
  editor: Collection[]; season: Collection[]; collections: Collection[]; creators: Creator[]; words: string[]; sells: boolean; staff: boolean
}
export interface Hints { words: string[]; categories: { id: string; name: string }[]; creators: Maker[]; items: { id: string; name: string; pic: Pic | null }[] }
export interface Review { id: string; stars: number; body: string; at: number; edited: boolean; n: number; by: PublicUser | null; mine: boolean; used: boolean; bought: boolean; answer: { text: string; at: number } | null; helpful: number; foundHelpful: boolean; hidden: boolean; hiddenWhy: string; item?: string; title?: string }
export interface Outside { name: string; author: string; licence: string; page: string; credit: boolean }
export interface Facts { kind?: ProjectKind; categoryId?: string; width?: number; height?: number; pages?: number; duration?: number; sources?: Outside[] }
export interface Words { title: string; about: string; category: string; tags: string; licence: LicenceId | ''; terms: string; credit: string; note: string; n: number; reason: string; facts: Facts; sentAt: number | null; decidedAt: number | null }
export interface Detail extends Omit<ItemCard, 'pics' | 'licence'>, Omit<Words, 'licence' | 'category' | 'tags' | 'n'> {
  type: string; licence: LicenceId; pics: Pic[]; hidden: string; hiddenWhy: string; contents: { name: string; mime: string; size: number; width?: number; height?: number; duration?: number; family?: string; play?: string }[]
  history: { n: number; note: string; at: number }[]; spread: Record<string, number>; own: boolean; sells: boolean; maker: Creator; related: ItemCard[]; more: ItemCard[]
  mine: { got: { at: number; version: number; licence: LicenceId; how: 'free' | 'bought' | 'member'; times: number } | null; saved: boolean; follows: boolean; review: Review | null } | null
}
export interface MarketFile { id: string; ref: string; name: string; mime: string; size: number; type?: string; width?: number; height?: number; duration?: number; family?: string; role?: string }
export interface Taken { n: number; title: string; kind: 'template' | 'file'; category: string; licence: LicenceId; credit: string; creator: Maker; facts: Facts; files: MarketFile[]; content?: Omit<DesignContent, 'id'> }
export interface Got { item: ItemCard | Gone; how: string; at: number; lastAt: number; times: number; version: number; licence: LicenceId; terms: string; credit: string; newer: boolean; ended: boolean; hidden: string }

/* What a maker sees of their own things */

export type OwnState = 'draft' | 'waiting' | 'changes' | 'rejected' | 'live' | 'withdrawn' | 'held' | 'removed'
export interface OwnItem {
  id: string; kind: 'template' | 'file'; name: string; category: string; state: OwnState; live: number | null; hidden: string; hiddenWhy: string; plan: MarketPlan; price: number; currency: string; sale: number | null; saleUntil: number | null
  open: { n: number; state: string; reason: string; sentAt: number | null } | null; pic: Pic | null; got: number; saves: number; reviews: number; stars: number | null; updatedAt: number; publishedAt: number | null
}
export interface Draft extends OwnItem, Words {
  tags: string; pics: Pic[]; files: MarketFile[]; working: string; source: string | null; hasContent: boolean
  history: { n: number; state: string; note: string; reason: string; sentAt: number | null; at: number | null }[]
  reports: { id: string; reason: string; body: string; original: string; state: string; decision: string; answer: string; at: number }[]
}
export interface MyPlace { creator: Creator | null; blocked: boolean; staff: boolean; boss: boolean; sells: boolean; members: boolean; categories: Shelf[] }
export interface Want { field: string; why: string }
export interface Counted { view: number; get: number; save: number }
export interface Numbers { days: number; sum: Counted; before: Counted | null; series: (Counted & { day: number })[]; followers: number; items: (Counted & { id: string; title: string; hidden: string; publishedAt: number; reviews: number; stars: number | null; sold: Record<string, number> | null })[] }
export interface Balance { currency: string; sales: number; gross: number; refunds: number; fees: number; net: number; pending: number; paidOut: number; available: number }
export interface Earnings {
  connected: boolean; provider: string | null; percent: number; holdDays: number; canPayOut: boolean; balances: Balance[]
  sales: { id: string; title: string; item: string | null; price: number; fee: number; refunded: number; currency: string; state: string; at: number; confirmed: boolean }[]
  payouts: { id: string; amount: number; currency: string; state: string; note: string; at: number }[]
}
export interface Order { id: string; item: string | null; title: string; price: number; currency: string; refunded: number; licence: LicenceId; state: string; at: number; by: string }

/* What reviewers see */

export interface Alert { kind: 'same' | 'font' | 'before'; file?: string; item?: string; title?: string; by?: string; n?: number }
export interface Waiting extends Words { id: string; item: string; kind: 'template' | 'file'; first: boolean; plan: MarketPlan; price: number; currency: string; creator: Maker; pics: Pic[]; alerts: Alert[] }
export interface WaitingFull extends Waiting { files: MarketFile[]; maker: Creator | null; old: (Words & { pics: Pic[] }) | null; past: { n: number; state: string; reason: string; at: number | null }[] }
export interface Report { id: string; about: 'item' | 'review' | 'creator'; target: string; item: string | null; title: string; creator: Maker | null; by: PublicUser | null; reason: string; text: string; original: string; held: boolean; answer: string; state: string; decision: string; decidedBy: string | null; decidedAt: number | null; at: number; contact: { name: string; email: string } | null; upheld: number }
export interface Paged<T> { total: number; page: number; pages: number; items: T[] }
