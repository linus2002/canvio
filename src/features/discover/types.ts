import type { Insert } from '@/editor/elements/insert'

/* One shape for everything that can be found, wherever it comes from. */

export type FoundType = 'graphic' | 'illustration' | 'photo' | 'icon' | 'shape' | 'sticker' | 'frame' | 'video' | 'audio' | 'background' | 'chart' | 'diagram' | 'mockup'
export type ProviderId = 'canvio' | 'own' | 'uploads' | 'lucide' | 'iconify' | 'fluent' | 'ambientcg' | 'nasa' | 'dicebear' | 'commons' | 'openverse' | 'unsplash' | 'pexels' | 'pixabay'
/** Where something in a design can come from: a library, or the open font collection. */
export type SourceId = ProviderId | 'fonts' | 'market'
export type Orientation = 'landscape' | 'portrait' | 'square'
export type Look = 'flat' | 'outline' | '3d' | 'gradient' | 'cartoon' | 'minimal' | 'hand' | 'retro' | 'sticker' | 'photo'
export type Sort = 'best' | 'popular' | 'new' | 'used' | 'name'
/** What somebody may need before they can use it. Everything is `free` until a CANVIO sells something. */
export type Tier = 'free' | 'premium' | 'subscription' | 'licensed'
export type ColorName = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'brown' | 'black' | 'gray' | 'white'
export type Format = 'svg' | 'jpg' | 'png' | 'gif' | 'webp' | 'mp4' | 'webm' | 'mp3' | 'wav'

/** `credit`: the maker has to be named wherever the work is shown. */
export interface Licence { name: string; url?: string; credit: boolean }

/** Where a piece on the page came from. It stays with the element, so credits can be listed later. */
export interface SourceInfo { provider: SourceId; id: string; name: string; author?: string; authorUrl?: string; page?: string; licence: string; licenceUrl?: string; credit: boolean }

export interface Found {
  /** `provider:own id`. The same thing always has the same id. */
  id: string
  name: string
  type: FoundType
  /** A finer name within the type: "3d", "border", "animated", "emoji". */
  group: string
  tags: string
  provider: ProviderId
  /** A small picture for the list, and a larger one for the details. */
  thumb?: string
  preview?: string
  /** What is fetched when it is used. */
  file?: string
  /** Proof from the server that it named this file itself. */
  seal?: string
  /** Told to the library when the piece is put to use, where it asks for that. */
  used?: { url: string; seal: string }
  svg?: string
  author?: string
  authorUrl?: string
  page?: string
  licence: Licence
  width?: number
  height?: number
  duration?: number
  format: Format
  colors?: ColorName[]
  look?: Look
  /** The collection it is part of, such as an icon family. */
  set?: string
  line?: 'outline' | 'filled'
  tier?: Tier
  /** It moves by itself, in the design and in films made from it. */
  moving?: boolean
  /** When the library got it. */
  added?: number
  /** One of the person's own files. */
  asset?: string
  /** A warning from the library, such as a trademark or a person's rights. */
  note?: string
  /** Something the editor builds by itself, from its own parts. */
  insert?: Insert
}

export interface Filters { orientation?: Orientation; color?: ColorName; look?: Look; provider?: ProviderId; credit?: 'free' | 'credit' | 'public'; format?: 'svg' | 'photo' | 'gif' | 'video' | 'audio'
  size?: 'hd' | 'large'; length?: 'short' | 'medium' | 'long'; line?: 'outline' | 'filled'; collection?: string; people?: 'with' | 'without'; backdrop?: 'plain'; tier?: 'free' | 'paid'; moving?: 'moving' | 'still' }

/** `topic` and `set` come from the subcategory somebody is looking at. */
export interface Ask { q: string; type: FoundType; group?: string; topic?: string; set?: string; sort?: Sort; filters: Filters }
export interface Page { items: Found[]; more: boolean; total?: number; /** The library stopped counting at `total`. */ atLeast?: boolean }

export interface Provider {
  id: ProviderId
  name: string
  about: string
  link?: string
  /** Which types it can supply. An empty answer means it is not connected here. */
  types: () => FoundType[]
  /** Orders it can really give. In any other order it is not asked, since its answer would be wrong. */
  sorts?: () => Sort[]
  search: (ask: Ask, page: number, signal: AbortSignal) => Promise<Page>
}
