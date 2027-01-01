/* What makes a design interactive. Everything here is data: nothing a person types is ever run as code. */

export type Trigger = 'click' | 'hover' | 'load' | 'enter' | 'done' | 'right' | 'wrong'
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
  /** The share of the points that is a pass, from 0 to 100. With 0 nobody can fail. */
  pass: number
  /** Time for all the questions together. 0 is no limit. */
  minutes: number
  /** Pages with questions come in another order every time. */
  mix: boolean
  /** Required questions have to be answered before going on. */
  gate: boolean
  /** People find their answers and progress again when they come back in the same browser. */
  remember: boolean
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

/* Blocks made of words also have a letter size, in page pixels. */
interface WordBlock extends BlockBase { size: number }
export type QuestionType = 'one' | 'many' | 'list' | 'short' | 'long' | 'number' | 'email' | 'date' | 'file' | 'blanks' | 'match' | 'order'
export interface AskOption { id: string; text: string; right?: boolean; /** A picture to choose by. */ assetId?: string }
export interface AskPair { id: string; left: string; right: string }
/** `title` holds the question itself. */
export interface QuestionBlock extends WordBlock {
  kind: 'question'
  type: QuestionType
  hint?: string
  required: boolean
  /** The choices, or for `order` the things to sort, in their right order. */
  options?: AskOption[]
  pairs?: AskPair[]
  /** For `blanks`: a text with the missing words in square brackets. */
  text?: string
  /** Right answers for a short text or a number. */
  answers?: string[]
  min?: number
  max?: number
  /** Counts for points. */
  graded: boolean
  points: number
  /** Says at once whether an answer is right, and not only at the end. */
  tell: boolean
  yes?: string
  no?: string
  /** Explained afterwards, whatever the answer was. */
  why?: string
  shuffle: boolean
  /** Asked only after that answer to another question. Without `is`, after any answer. */
  when?: { id: string; is?: string }
  /** Only on a published page: marked by the server alone, so the right answers are not here. */
  blind?: boolean
  /** The right-hand sides of pairs under names of their own. */
  sides?: { id: string; pair?: string; right: string }[]
}
/** Ends a quiz or questionnaire and shows how it went. */
export interface FinishBlock extends WordBlock { kind: 'finish'; button: string; thanks: string; passed?: string; failed?: string; review: boolean; again: boolean }
export interface FlashCard { id: string; front: string; back: string; assetId?: string }
export interface BarRow { id: string; label: string; value: number; note?: string }
export interface FlashBlock extends WordBlock { kind: 'flash'; cards: FlashCard[]; shuffle: boolean }
export interface FoldBlock extends WordBlock { kind: 'fold'; items: { id: string; title: string; text: string }[]; single: boolean }
export interface StatBlock extends WordBlock { kind: 'stat'; value: number; from: number; before: string; after: string; decimals: number; seconds: number }
export interface BarsBlock extends WordBlock { kind: 'chart'; shape: 'column' | 'bar'; rows: BarRow[]; unit: string }
/** What has been done and what is next, by section or by page. */
export interface PathBlock extends WordBlock { kind: 'path'; by: 'section' | 'page' }
/** An element that is a working control when the project is played. On the canvas it is a drawing of itself. */
export type BlockSpec = VideoBlock | AudioBlock | QuestionBlock | FinishBlock | FlashBlock | FoldBlock | StatBlock | BarsBlock | PathBlock
