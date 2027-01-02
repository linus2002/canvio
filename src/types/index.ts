/** Core document model. Everything here is plain JSON, except the Blobs held by assets and thumbnails. */

import type { SourceInfo } from '@/features/discover/types'
import type { BlockSpec, Interaction, PlaySpec, PopupSpec } from './play'
import type { PrintSpec } from './print'

export interface GradientStop {
  offset: number
  color: string
}

/** `opacity` fades a background towards white paper. */
export type Background =
  | { type: 'color'; color: string; opacity?: number }
  | { type: 'gradient'; angle: number; stops: GradientStop[]; opacity?: number }
  /** `zoom` is relative to a picture that just covers the page. `x` and `y` run from 0 to 1 over the hidden part. */
  | { type: 'image'; assetId: string; opacity: number; zoom?: number; x?: number; y?: number }
  /** The first colour is the ground, the rest draw the motif. `size` is the repeat in hundredths of the short side. */
  | { type: 'pattern'; pattern: string; colors: string[]; size: number; opacity?: number }

/** `fade` crossfades. `dip` goes through black. */
export type TransitionKind = 'none' | 'fade' | 'dip' | 'slide' | 'push' | 'wipe' | 'zoom'

export type AnimationEffect = 'none' | 'fade' | 'rise' | 'drop' | 'slide' | 'pan' | 'pop' | 'bounce' | 'zoom' | 'spin' | 'pulse'

/** `effect` rather than `type`: Fabric revives any nested value that has a `type` key. */
export interface ElementAnimation {
  effect: AnimationEffect
  delay: number
  duration: number
}

export type LoopEffect = 'pulse' | 'bounce' | 'float' | 'sway' | 'swing' | 'spin' | 'blink'

/** Repeats for as long as the element is on the page. `period` is the seconds one round takes. */
export interface LoopAnimation {
  effect: LoopEffect
  period: number
  delay: number
}

export type Easing = 'smooth' | 'linear' | 'in' | 'out' | 'hold'

/** One moment of a movement, measured from where the element rests. `ease` shapes the way to the next one. */
export interface Keyframe {
  at: number
  dx: number
  dy: number
  scale: number
  angle: number
  opacity: number
  fill?: string
  ease: Easing
}

export type ChartKind = 'bar' | 'column' | 'line' | 'area' | 'pie' | 'donut' | 'progress' | 'compare'

export interface ChartSpec {
  kind: ChartKind
  /** `other` is the second series of a comparison. */
  rows: { label: string; value: number; other?: number }[]
  series?: [string, string]
  colors: string[]
  textColor: string
  showValues: boolean
  width: number
  height: number
  /** A chart that came from a spreadsheet, with everything needed to draw it. `kind` and `rows` then hold its first series. */
  plot?: PlotSpec
  link?: ChartLink
}

/** Where a chart outside its spreadsheet gets its numbers from. */
export interface ChartLink { id: string; sheet: string; chart: string; title: string; /** What was changed here, which stays when the numbers are read again. */ own?: Partial<PlotSpec> }
export interface PlotSeries { name: string; values: (number | null)[] }
/** Everything a chart needs, without the spreadsheet it came from. */
export interface PlotSpec extends Pick<SheetChart, 'kind' | 'title' | 'legend' | 'stacked' | 'smooth' | 'values' | 'colors' | 'xTitle' | 'yTitle' | 'min' | 'max' | 'as'> {
  labels: string[]
  series: PlotSeries[]
  /** Where the points of a scatter plot are. */
  xs?: (number | null)[]
  nf?: string
  xnf?: string
}

export interface ImageAdjustments {
  brightness: number
  contrast: number
  saturation: number
  exposure: number
  temperature: number
  tint: number
  highlights: number
  shadows: number
  grayscale: number
  sepia: number
  blur: number
  sharpness: number
  vibrance: number
  hue: number
  gamma: number
  fade: number
  clarity: number
  glow: number
  gaussian: number
  motion: number
  /** One is 90 degrees. */
  motionAngle: number
  duotone: number
  overlay: number
  gradient: number
  /** One is 180 degrees. */
  gradientAngle: number
  texture: number
  vignette: number
  grain: number
  noise: number
  bulge: number
  swirl: number
  wave: number
  tiltX: number
  tiltY: number
  /** One is 45 degrees. */
  straighten: number
  outline: number
  /* What some of the effects above are made with. Each has a default of its own. */
  duoDark?: string
  duoLight?: string
  overlayColor?: string
  overlayMode?: TintMode
  gradientFrom?: string
  gradientTo?: string
  gradientMode?: TintMode
  textureId?: string
  outlineColor?: string
}
export type TintMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'soft'

export type ObjectKind =
  | 'text' | 'shape' | 'line' | 'image' | 'frame' | 'chart' | 'graphic' | 'drawing' | 'group' | 'block'

export type LineCap = 'none' | 'arrow' | 'dot'

export interface LineSpec {
  length: number
  start: LineCap
  end: LineCap
}

/** A shape behind a text element, which grows with the words: sticky notes, topics and flowchart steps. */
export interface CardSpec {
  shape: string
  fill: string
  stroke?: string
  strokeWidth?: number
  /** Space around the words, and the least height, in page units. */
  pad: number
  height: number
  /** Keeps the corners round at any width, in page units. Without it the shape is stretched to fit. */
  corner?: number
}

export type ConnectorRoute = 'straight' | 'elbow' | 'curved'
/** One end: tied to an element by id, or resting at a point. */
export interface ConnectorEnd { id?: string; x: number; y: number }
export interface ConnectorSpec {
  from: ConnectorEnd
  to: ConnectorEnd
  route: ConnectorRoute
  start: LineCap
  end: LineCap
}

/** Custom properties CANVIO stores on Fabric objects, on top of Fabric's own. */
export interface CustomProps {
  id: string
  name?: string
  kind?: ObjectKind
  locked?: boolean
  assetId?: string
  adjust?: ImageAdjustments
  filterPreset?: string
  /** How strong the filter is. Without it, `adjust` already has the filter's own values in it, as older projects do. */
  filterAmount?: number
  /** Drawn only where the element under it is. */
  clipTo?: boolean
  /** What is cut away from a photo, as a grey picture of the whole photo. White stays. */
  cut?: { assetId: string }
  /** Lies behind the cut-out photo with this id, as its new background. */
  backing?: string
  maskShape?: string
  frameShape?: string
  chart?: ChartSpec
  list?: 'bullet' | 'number'
  textCase?: 'upper' | 'lower' | 'title'
  plainText?: string
  textEffect?: string
  animation?: ElementAnimation
  line?: LineSpec
  /** Extra space after each paragraph, as a share of the font size. */
  paragraphSpacing?: number
  /** Bends text into an arc: 100 closes the circle upwards, -100 downwards. */
  curve?: number
  /** How the element leaves; `delay` is when it starts to. */
  exit?: ElementAnimation
  loop?: LoopAnimation
  keys?: Keyframe[]
  card?: CardSpec
  connector?: ConnectorSpec
  /** Place in a collage: left, top, width and height in tenths of the layout. */
  cell?: [number, number, number, number]
  /** The outside library it came from, for credits. */
  source?: SourceInfo
  /** What it does in an interactive project. */
  act?: Interaction[]
  /** Out of sight until something shows it. The editor always shows it. */
  startHidden?: boolean
  block?: BlockSpec
}

/** How the photos of a collage page are laid out. */
export interface CollageSpec {
  layout: string
  gap: number
  margin: number
  radius: number
  border: number
  borderColor: string
}

export type SerializedObject = Record<string, unknown> & {
  type: string
  id?: string
  objects?: SerializedObject[]
}

export interface PageDoc {
  id: string
  name: string
  background: Background
  objects: SerializedObject[]
  notes: string
  transition: TransitionKind
  /** Seconds on screen in video, GIF and autoplay. */
  duration: number
  /** Left out when presenting, and unticked by default when downloading. */
  hidden?: boolean
  /** Seconds the transition takes. */
  transitionDuration?: number
  collage?: CollageSpec
  /** Nothing on this page can be changed until it is unlocked. */
  locked?: boolean
  /** Only for a page that differs from the rest of the design. */
  size?: { width: number; height: number }
  /** Opens on top of other pages, and is not one of the pages people go through. */
  popup?: PopupSpec
  /** The lesson or chapter it belongs to. */
  section?: string
}

/** Which editor a project opens in. Presentations, collages and other page designs are all `design`. */
export type ProjectKind = 'design' | 'animation' | 'whiteboard' | 'video' | 'document' | 'sheet' | 'email'

export type AccessLevel = 'view' | 'comment' | 'edit'

export interface ShareLink {
  token: string
  access: AccessLevel
  createdAt: number
}

export interface Collaborator {
  id: string
  email: string
  access: AccessLevel
  addedAt: number
}

/** A file that was made from a project. */
export interface ExportRecord { id: string; at: number; name: string; format: string; width?: number; height?: number; fps?: number; bytes: number; /** Set when a copy was kept in the library. */ assetId?: string }

export interface DesignMeta {
  id: string
  title: string
  kind: ProjectKind
  categoryId: string
  width: number
  height: number
  pageCount: number
  folderId: string | null
  starred: boolean
  trashedAt: number | null
  createdAt: number
  updatedAt: number
  owner: string
  /** `shared` designs arrived as a .canvio file from someone else. */
  origin: 'own' | 'shared'
  sharedBy?: string
  /** Copies opened from the same .canvio file share a room, so they can be edited together. */
  room?: string
  templateId?: string
  brandKitId?: string
  isBrandTemplate?: boolean
  shares: ShareLink[]
  collaborators: Collaborator[]
  thumbnail?: Blob
  /** What was last picked in the download window, so it can be repeated. */
  exportSettings?: Record<string, string | number | boolean>
  /** The latest downloads, newest first. */
  exports?: ExportRecord[]
  /** Ids of the library files the project uses. */
  media?: string[]
  /** Set while the project lives in the online workspace. What is kept here is then a copy. */
  online?: OnlineInfo
}

export type OnlineLevel = AccessLevel | 'manage'
export interface PublicUser { id: string; name: string; username: string; picture: string | null }
/** `outdated` was approved, and changed after that. */
export type ReviewState = 'none' | 'waiting' | 'approved' | 'changes' | 'outdated'
export interface OnlineInfo {
  /** The account this copy belongs to. It is hidden from everyone else who uses this browser. */
  user: string
  level: OnlineLevel
  owner: PublicUser | null
  teamId: string | null
  teamAccess: 'role' | 'none'
  rev: number
  expires: number | null
  /** Emails only. */
  review?: ReviewState
  /** Fingerprint of the cover that is kept here. */
  cover: string | null
  here: { userId: string; name: string; picture: string | null; color: string }[]
}

export interface DesignContent {
  id: string
  pages: PageDoc[]
  video?: VideoDoc
  document?: DocumentDoc
  sheet?: WorkbookDoc
  email?: EmailDoc
  /** Set for designs that are made to be printed. */
  print?: PrintSpec
  /** Set for interactive projects. */
  play?: PlaySpec
  /** Which version of an online project this copy is. */
  rev?: number
  /** Changes with every save, so one tab notices what another one stored. */
  stamp?: string
}

/* Documents */

export interface DocumentSettings {
  paper: 'a4' | 'letter' | 'legal' | 'a5'
  orientation: 'portrait' | 'landscape'
  /** Millimetres. */
  margins: { top: number; right: number; bottom: number; left: number }
  header: string
  footer: string
  headerAlign: 'left' | 'center' | 'right'
  footerAlign: 'left' | 'center' | 'right'
  numbers: 'none' | 'left' | 'center' | 'right'
  numberStart: number
  /** Leaves the header, footer and number off the first page. */
  cleanFirst: boolean
}

/** `content` is a ProseMirror document. Templates start as HTML and are stored as JSON from the first edit. */
export interface DocumentDoc {
  content: string | Record<string, unknown>
  settings: DocumentSettings
}

/* Spreadsheets */

/** What is typed in a cell. A formula names rows and columns by id, so it stays right when lines are inserted. */
export type CellContent = number | string | boolean | { f: string }
export type BorderKind = 'thin' | 'medium' | 'thick' | 'dashed' | 'dotted' | 'double'
export interface CellBorder { kind: BorderKind; color: string }
export interface CellStyle {
  font?: string
  size?: number
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  color?: string
  fill?: string
  align?: 'left' | 'center' | 'right'
  valign?: 'top' | 'middle' | 'bottom'
  wrap?: boolean
  /** Degrees, counter-clockwise, from -90 to 90. */
  angle?: number
  /** Number format, in the notation spreadsheets share, such as `#,##0.00`. */
  nf?: string
  top?: CellBorder
  right?: CellBorder
  bottom?: CellBorder
  left?: CellBorder
}
/** Two corners by row and column id, such as `1_1:20_3`. `*` leaves a side open. */
export type RangeRef = string
export type RuleTest = 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'ne' | 'between' | 'not-between' | 'contains' | 'not-contains' | 'starts' | 'ends' | 'empty' | 'filled' | 'before' | 'after' | 'duplicate' | 'unique' | 'top' | 'bottom' | 'formula'
export interface CellRule {
  range: RangeRef
  kind: 'test' | 'scale' | 'bar'
  test?: RuleTest
  a?: string
  b?: string
  style?: Pick<CellStyle, 'bold' | 'italic' | 'underline' | 'strike' | 'color' | 'fill'>
  /** Low, middle and high of a colour scale, or the one colour of a data bar. */
  colors?: string[]
  order: number
}
export interface CellCheck {
  range: RangeRef
  kind: 'list' | 'number' | 'whole' | 'date' | 'length' | 'checkbox' | 'formula'
  options?: string[]
  /** Takes the choices from cells instead. */
  source?: string
  test?: RuleTest
  a?: string
  b?: string
  /** `stop` refuses other values, `warn` marks them. */
  action: 'stop' | 'warn'
  help?: string
}
export interface SheetLock { range: RangeRef; name: string; /** Nobody but the owner and these accounts can change it. */ people: string[]; by?: string }
export interface FilterRule { values?: string[]; test?: RuleTest; a?: string; b?: string; join?: 'and' | 'or'; test2?: RuleTest; a2?: string; b2?: string }
export interface SheetFilter { range: RangeRef; /** By column id. */ rules: Record<string, FilterRule> }
export type SheetChartKind = 'column' | 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter' | 'radar' | 'combo'
export interface SheetChart {
  kind: SheetChartKind
  range: RangeRef
  /** Another sheet than the one it stands on. */
  sheet?: string
  title: string
  legend: 'none' | 'top' | 'right' | 'bottom'
  /** Every row is a series instead of every column. */
  byRow?: boolean
  /** Whether the first row and column hold names. Worked out from the cells when left open. */
  headRow?: boolean
  headCol?: boolean
  stacked?: boolean
  smooth?: boolean
  values?: boolean
  colors: string[]
  xTitle?: string
  yTitle?: string
  min?: number
  max?: number
  /** How each series of a combination is drawn. */
  as?: Record<number, 'column' | 'line'>
  /** Where it stands, in sheet pixels. */
  x: number
  y: number
  w: number
  h: number
}
export interface SheetDoc {
  id: string
  name: string
  rows: number
  cols: number
  color?: string
  hidden?: boolean
  noGrid?: boolean
  freezeRows?: number
  freezeCols?: number
  filter?: SheetFilter
  /** By `row_column`. */
  cells: Record<string, CellContent>
  /** By `row_column`, `row_` for a whole row or `_column` for a whole column. */
  styles: Record<string, CellStyle>
  /** `+id` was inserted, `-id` was deleted, `s` holds a size and `h` marks a hidden line. */
  rowInfo: Record<string, number>
  colInfo: Record<string, number>
  /** First cell to last cell. */
  merges: Record<string, string>
  rules: Record<string, CellRule>
  checks: Record<string, CellCheck>
  locks: Record<string, SheetLock>
  charts: Record<string, SheetChart>
}
export interface WorkbookDoc { sheets: SheetDoc[] }

export type AssetType = 'image' | 'svg' | 'gif' | 'video' | 'audio' | 'pdf' | 'docx' | 'pptx' | 'font' | 'icc'

/** What a picture is used as. It is guessed on upload and can be changed. */
export type AssetRole = 'photo' | 'graphic' | 'illustration' | 'icon' | 'cut'

/** Facts about a library file. The bytes are kept apart, in the file store, under `fileRef`. */
export interface Asset {
  id: string
  ownerId?: string
  name: string
  type: AssetType
  mime: string
  size: number
  width?: number
  height?: number
  duration?: number
  /** Pages of a PDF or slides of a presentation. */
  pages?: number
  /** True when some of the picture is see-through. */
  alpha?: boolean
  role?: AssetRole
  /** The name the font goes by in designs. It stays the same when the file is renamed. */
  family?: string
  font?: { name: string; weights: number[]; italic: boolean; variable: boolean }
  /** Files kept before the file store existed have neither reference until they are moved. */
  fileRef?: string
  thumbRef?: string
  /** Fingerprint of the file as it was uploaded, to spot a second copy. */
  hash?: string
  folderId?: string | null
  tags?: string[]
  description?: string
  starred?: boolean
  trashedAt?: number | null
  createdAt: number
  updatedAt?: number
  /** Last time it was put in a project or opened. */
  accessedAt?: number
  source?: 'upload' | 'made' | 'export' | 'shared'
  /** The project a kept download came from. */
  projectId?: string
  /** Assets the app made (PDF pages, cut-outs) stay out of the uploads list. */
  hidden?: boolean
  /** The outside library it was found in, with its maker and licence. */
  origin?: SourceInfo
  /** For an edited photo: how it was before. Stays on this computer and is not sent along with a project. */
  before?: PhotoVersion
  /** The file in the marketplace it is a copy of, so using something twice stores it once. */
  market?: string
  /** Comes from the online workspace: a team's library, or a project somebody shared. */
  online?: { user: string; teamId: string | null; owner: PublicUser | null; editableBy: 'editors' | 'owner'; hash: string }
}
/** One state of a photo: its picture, and what is cut away from it. */
export interface PhotoVersion { assetId: string; cut?: string; /** What was done to it next. */ name: string; at: number }
/** An asset together with its bytes. */
export type AssetFile = Asset & { blob: Blob; poster?: Blob }

export interface AssetFolder {
  id: string
  /** Set for records a team shares. */
  team?: { id: string; user: string; by: string }
  name: string
  parentId: string | null
  trashedAt?: number | null
  createdAt: number
  updatedAt: number
}

/** A hand-picked set. A file can be in any number of them. */
export interface AssetCollection {
  id: string
  /** Set for records a team shares. */
  team?: { id: string; user: string; by: string }
  name: string
  description?: string
  assetIds: string[]
  createdAt: number
  updatedAt: number
}

export interface UploadRecord {
  id: string
  name: string
  size: number
  type?: AssetType
  status: 'done' | 'duplicate' | 'failed' | 'cancelled'
  note?: string
  assetId?: string
  at: number
  /** Set for files that came in through the Import Center, or were turned into another kind there. */
  import?: ImportRecord
}
export interface ImportRecord { /** Id of the format it was. */ format: string; /** What was made of it, or the kind it became. */ as?: string; designId?: string; notes?: string[]; converted?: boolean }

export interface Folder {
  id: string
  /** Set for records a team shares. */
  team?: { id: string; user: string; by: string }
  name: string
  color: string
  createdAt: number
}

export type ColorRole = 'primary' | 'secondary' | 'accent' | 'background' | 'text'
export type FontRole = 'heading' | 'subheading' | 'body' | 'accent'
export type BrandSlot = 'logo' | 'altLogos' | 'symbols' | 'images' | 'illustrations' | 'photography' | 'icons' | 'elements'
export type BrandFonts = Record<FontRole, string>

export interface BrandPalette { id: string; name: string; colors: string[] }

/** A saved combination of brand colours and fonts, applied in one step. */
export interface BrandStyle {
  id: string
  name: string
  colors: { background: string; heading: string; body: string; accent: string }
  fonts: BrandFonts
}

export interface BrandKit {
  id: string
  /** Set for records a team shares. */
  team?: { id: string; user: string; by: string }
  name: string
  description: string
  /** Every colour of the roles below in order, kept up to date for pickers. */
  colors: string[]
  roles: Record<ColorRole, string[]>
  palettes: BrandPalette[]
  fonts: BrandFonts
  weights: Record<FontRole, number>
  /** Ids of library files. A file can belong to several kits. */
  files: Record<BrandSlot, string[]>
  styles: BrandStyle[]
  createdAt: number
  updatedAt: number
}

export interface CommentReply {
  id: string
  author: string
  text: string
  createdAt: number
  editedAt?: number | null
  /** Known in the online workspace. */
  person?: { id: string | null; name: string; username: string; picture: string | null }
  /** Taken back by its author, while the answers to it stay. */
  deleted?: boolean
}

export interface CommentThread extends CommentReply {
  id: string
  designId: string
  pageId: string
  objectId?: string
  /** A spot on the page, for a comment that is not about one element. */
  x?: number
  y?: number
  resolved: boolean
  resolvedBy?: string
  replies: CommentReply[]
}

export interface ActivityItem {
  id: string
  designId: string
  title: string
  action: string
  at: number
}

/* Video */

/** How a picture sits in its frame. Crop values are the shares cut from each side. */
export interface VideoLook {
  crop?: { left: number; top: number; right: number; bottom: number }
  /** 1 is the fitted size. */
  zoom?: number
  offsetX?: number
  offsetY?: number
  angle?: number
  flipX?: boolean
}

/** The edge of a video or picture. */
export interface VideoFrame {
  /** Corner radius as a share of the shorter side. Half of it makes a square picture a circle. */
  round?: number
  /** Width in thousandths of the shorter frame edge, like text sizes. */
  edge?: { width: number; color: string }
  /** How dark the shadow behind it is, from 0 to 1. */
  shade?: number
}

/** A colour that is taken away, such as a green screen. The numbers run from 0 to 1. */
export interface VideoKey { color: string; tolerance: number; softness: number; /** How much of its glow on the subject is taken out. */ spill: number }
/** The same filters and effects as photos have. */
export interface VideoGrade {
  adjust?: Partial<ImageAdjustments>
  look?: string
  lookAmount?: number
  key?: VideoKey
}
export type VideoSide = 'left' | 'right' | 'top' | 'bottom'
export type VideoJoin = TransitionKind | 'blur'

/** A point of the line that raises and lowers the volume. `at` is a moment of the file, so it stays with the sound when a clip is cut or moved. */
export interface VideoPoint { at: number; v: number }
/**
 * A place on the way of something that moves. `at` counts like the clock of the item: moments of the file for a film, and seconds from
 * its start for anything else. `size` is a share of its own size.
 */
export interface VideoStop { at: number; x: number; y: number; size: number; angle: number; opacity: number; /** How it gets here. Gently when missing. */ ease?: 'even' | 'jump' }
/** The part of a picture that shows. Places are shares of the picture, `size` of its shorter side, and `tall` is the height as a share of the width. */
export interface VideoMask { shape: string; x: number; y: number; size: number; tall: number; angle?: number; /** How soft the edge is, from 0 to 1. */ soft?: number; /** Shows what is around the shape instead. */ inside?: boolean }
/** Seconds over which picture and sound come up and go down. */
export interface VideoFade {
  fadeIn?: number
  fadeOut?: number
}

/** What belongs in an empty place, and how far down the invitation stands. */
export interface VideoSlot { hint: string; y?: number }

/** The main track: clips follow each other without gaps. */
export interface VideoClip extends VideoLook, VideoFade, VideoFrame, VideoGrade {
  id: string
  kind: 'video' | 'image' | 'color'
  assetId?: string
  color?: string
  /** An empty place in a template, filled with this colour until you put something in it. */
  slot?: VideoSlot
  name: string
  /** Trim points in source seconds. Stills use in = 0 and out = duration. */
  in: number
  out: number
  sourceDuration: number
  volume: number
  line?: VideoPoint[]
  muted?: boolean
  speed?: number
  /** Speed at moments of the file, instead of one speed for all of it. */
  ramp?: VideoPoint[]
  stops?: VideoStop[]
  mask?: VideoMask
  fit: 'cover' | 'contain'
  /** Plays over the join with the previous clip. */
  transition: { kind: VideoJoin; duration: number; /** Where the new clip comes from. */ from?: VideoSide }
  /** What fills the frame around the picture, or behind a green screen. */
  behind?: { kind: 'blur' } | { kind: 'color'; color: string }
  /** This plays a turned-around copy. Here is what it was made from, to go back. */
  reversed?: { assetId: string; in: number; out: number; sourceDuration: number }
  /** The page of a presentation that was shown while this was recorded. */
  slide?: { page: string }
}

export type VideoEffect = AnimationEffect | 'typewriter' | 'words'

/** Anything placed freely in time over the main track. */
export interface VideoOverlay extends VideoFade, VideoFrame, VideoGrade {
  id: string
  kind: 'text' | 'image' | 'video' | 'shape'
  /** Missing in videos made before tracks; it is added when they open. */
  track?: string
  start: number
  end: number
  /** Centre position and width, as fractions of the frame. */
  x: number
  y: number
  width: number
  opacity: number
  effect: VideoEffect
  exit?: AnimationEffect
  loop?: LoopEffect
  angle?: number
  flipX?: boolean
  crop?: VideoLook['crop']
  text?: string
  role?: 'title' | 'subtitle' | 'lower-third' | 'credits'
  /** Extra room between letters, as a share of the letter size. */
  spacing?: number
  /** Height of a line, as a share of the letter size. */
  leading?: number
  /** A line around the letters. Its width is a share of the letter size. */
  outline?: { width: number; color: string }
  /** Where the background points to, like a speech bubble. */
  tail?: 'left' | 'center' | 'right'
  /** Goes up through the whole frame while it is on screen. */
  roll?: boolean
  fontFamily?: string
  fontWeight?: number
  fontSize?: number
  italic?: boolean
  align?: 'left' | 'center' | 'right'
  color?: string
  background?: string
  assetId?: string
  /** Built-in artwork, used as a sticker. */
  art?: string
  /** An empty place in a template, in the form of this shape. */
  slot?: VideoSlot
  shape?: string
  /** Height of a shape as a share of its width. */
  ratio?: number
  /** Trim start, speed and sound of a video overlay. */
  in?: number
  sourceDuration?: number
  speed?: number
  ramp?: VideoPoint[]
  stops?: VideoStop[]
  mask?: VideoMask
  volume?: number
  line?: VideoPoint[]
  muted?: boolean
  reversed?: VideoClip['reversed']
  name?: string
}

export interface VideoAudio extends VideoFade {
  id: string
  track?: string
  assetId: string
  name: string
  start: number
  in: number
  out: number
  sourceDuration: number
  volume: number
  line?: VideoPoint[]
  muted?: boolean
  speed?: number
  ramp?: VideoPoint[]
  /** How much quieter it gets while there is sound on other rows, from 0 to 1. */
  duck?: number
}

export type TrackKind = 'video' | 'image' | 'text' | 'overlay' | 'audio'

/** Rows above and below the main track. Later picture tracks are drawn on top. */
export interface VideoTrack {
  id: string
  kind: TrackKind
  name: string
  hidden?: boolean
  muted?: boolean
  locked?: boolean
  /** Filled by a recording. A new take of one slide replaces what is here, and leaves other rows alone. */
  take?: 'camera' | 'mic'
  /** Made to hold subtitles, also while it is still empty. */
  subtitles?: boolean
}

export interface VideoDoc {
  background: string
  clips: VideoClip[]
  overlays: VideoOverlay[]
  audio: VideoAudio[]
  tracks?: VideoTrack[]
  /** The presentation this was recorded from, and how it was laid out, for recording one slide again. */
  deck?: { id: string; look: import('@/features/recording/layouts').Look }
}

/* Emails */

/** Text as the editor keeps it: paragraphs, headings, lists and quotes with simple looks. Everything else is dropped. */
export interface RichNode { type: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: RichNode[] }
/** Empty values follow the look of the whole email. */
export interface EmailLook { fontFamily?: string; size?: number; weight?: number; color?: string; line?: number; spacing?: number; align?: 'left' | 'center' | 'right' }
export interface EmailBox { bg?: string; top: number; right: number; bottom: number; left: number; border?: { width: number; color: string; style: 'solid' | 'dashed' | 'dotted' }; radius?: number; /** Space around the block, outside its background. */ outer?: { top: number; side: number; bottom: number } }
export interface EmailPic { assetId: string; alt: string; w: number; h: number; /** Only there to look nice, so it needs no description. */ decor?: boolean }
export interface EmailLink { label: string; href: string }
export type SocialKind = 'facebook' | 'instagram' | 'x' | 'linkedin' | 'youtube' | 'tiktok' | 'pinterest' | 'whatsapp' | 'website' | 'email'
export interface EmailButton { label: string; href: string; bg?: string; color?: string; radius?: number; size?: number; padX?: number; padY?: number; full?: boolean; border?: { width: number; color: string } }
interface EmailBase { id: string; box: EmailBox; hide?: 'phone' | 'computer' }
export type EmailBlock = EmailBase & (
  | { type: 'heading'; level: 1 | 2 | 3; text: RichNode; look: EmailLook }
  | { type: 'text'; text: RichNode; look: EmailLook }
  | { type: 'image'; pic: EmailPic | null; width: number; align: 'left' | 'center' | 'right'; href: string; radius?: number }
  | { type: 'logo'; pic: EmailPic | null; width: number; align: 'left' | 'center' | 'right'; href: string; radius?: number }
  | { type: 'button'; button: EmailButton; look: EmailLook }
  | { type: 'divider'; color: string; thick: number; width: number; style: 'solid' | 'dashed' | 'dotted' }
  | { type: 'spacer'; height: number }
  | { type: 'social'; links: { kind: SocialKind; href: string }[]; size: number; gap: number; align: 'left' | 'center' | 'right'; shape: 'circle' | 'square' | 'plain'; color?: string }
  | { type: 'video'; pic: EmailPic | null; href: string; play: string; radius?: number }
  | { type: 'product'; pic: EmailPic | null; name: string; text: string; price: string; was: string; button: EmailButton; layout: 'top' | 'side'; look: EmailLook }
  | { type: 'gallery'; pics: (EmailPic & { href?: string })[]; columns: 2 | 3 | 4; gap: number; radius?: number }
  | { type: 'nav'; links: EmailLink[]; gap: number; look: EmailLook }
  | { type: 'contact'; company: string; address: string; phone: string; email: string; site: string; look: EmailLook }
  | { type: 'unsubscribe'; note: string; label: string; href: string; prefs: string; online: string; look: EmailLook }
  | { type: 'columns'; name: string; cols: EmailBlock[][]; /** Shares of the width, in percent. */ widths: number[]; gap: number; stack: boolean; valign: 'top' | 'middle' | 'bottom' })
export type EmailBlockType = EmailBlock['type']
export interface EmailField { key: string; label: string; fallback: string; sample: string; custom?: boolean }
export interface EmailStyle {
  width: number; page: string; body: string; text: string; heading: string; link: string; fontFamily: string; headingFont: string; size: number; line: number; headingWeight: number
  button: string; buttonText: string; buttonRadius: number; radius: number
}
export interface EmailDoc {
  subject: string; preview: string; /** Marketing mail needs a way to unsubscribe. */ marketing: boolean; lang: string
  style: EmailStyle; blocks: EmailBlock[]; fields: EmailField[]
  /** Where the pictures can be reached on the web, for services that do not keep them. */
  pictures?: string
  /** A spreadsheet with the people it goes to. The people themselves are never copied into the email. */
  people?: { id: string; sheet: string; match: Record<string, string> }
}

export type * from './play'
export type * from './print'
