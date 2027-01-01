/* What makes a design interactive. Everything here is data: nothing a person types is ever run as code. */

export type Trigger = 'click' | 'hover' | 'load' | 'enter' | 'done'
export type Deed =
  | 'next' | 'prev' | 'first' | 'back' | 'page' | 'section' | 'url' | 'show' | 'hide' | 'toggle' | 'sound' | 'video'
  | 'play' | 'stop' | 'tip' | 'popup' | 'zoom' | 'close' | 'restart'

/** When something happens to an element, this is done. Only the fields its deed needs are set. */
export interface Interaction {
  id: string
  on: Trigger
  do: Deed
  /** The page or popup to open. */
  page?: string
  section?: string
  /** The elements it is about. Without any, the element itself. */
  ids?: string[]
  url?: string
  /** The words of a tooltip. */
  text?: string
  /** The sound to play. */
  assetId?: string
  /** Asked first, with a way to say no. */
  ask?: string
}

/** A page with these opens on top of another one. */
export interface PopupSpec {
  place: 'center' | 'top' | 'bottom' | 'left' | 'right' | 'full'
  move: 'none' | 'fade' | 'pop' | 'slide'
  /** How dark the page behind it gets, from 0 to 0.9. */
  shade: number
  cross: boolean
  outside: boolean
  radius: number
}

export type PlayKind = 'presentation' | 'infographic' | 'quiz' | 'form' | 'lesson'

/** How the whole project behaves. */
export interface PlaySpec {
  kind: PlayKind
  /** `free` adds arrows, keys and swiping; `buttons` leaves it to what is on the pages. */
  nav: 'free' | 'buttons'
  progress: 'none' | 'bar' | 'numbers'
  /** A list of the pages, grouped by section. */
  menu: boolean
  /** Turns the pages by itself, after the time each one has. */
  auto: boolean
}

interface BlockBase {
  /** Size in page pixels. */
  w: number
  h: number
  /** Spoken by screen readers, and shown where there is room. */
  title: string
  color: string
  fill: string
  ink: string
  radius: number
}
export interface VideoBlock extends BlockBase {
  kind: 'video'
  /** A file from the library, or else a link to YouTube or Vimeo. */
  assetId?: string
  link?: string
  controls: boolean
  auto: boolean
  loop: boolean
  muted: boolean
}
export interface AudioBlock extends BlockBase { kind: 'audio'; assetId?: string; auto: boolean; loop: boolean }
/** An element that is a working control when the project is played. On the canvas it is a drawing of itself. */
export type BlockSpec = VideoBlock | AudioBlock
