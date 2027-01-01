export type PrintUnit = 'mm' | 'cm' | 'in' | 'px'
/** A line across the page, in millimetres from its left or top edge. */
export interface PrintLine { axis: 'x' | 'y'; at: number }
export interface SpotColor { name: string; color: string }

/** How a design is made into a printed piece. Lengths are in millimetres, whatever unit is shown. */
export interface PrintSpec {
  product: string
  unit: PrintUnit
  /** Design pixels to an inch of paper. */
  ppi: number
  /** The sharpness asked for, in dots per inch. */
  dpi: number
  bleed: number
  safe: number
  margin: number
  /** On the first page. Every second page is the back, where they are mirrored. */
  folds: PrintLine[]
  /** The width of a cover's spine, which sits in the middle. */
  spine: number
  /** Lines placed by hand. */
  guides: PrintLine[]
  /** What the finished piece is, for the preview. */
  look: 'flat' | 'sides' | 'folded' | 'booklet' | 'cover' | 'box'
  box: { w: number; h: number; d: number } | null
  color: {
    mode: 'cmyk' | 'rgb'
    /** One of the profiles that come with CANVIO, or `asset:` and the id of an uploaded one. */
    profile: string
    profileName: string
    intent: 'relative' | 'perceptual'
    /** What pure black is printed with. */
    black: 'k' | 'rich' | 'profile'
    spots: SpotColor[]
  }
  marks: { crop: boolean; registration: boolean; bars: boolean; info: boolean }
}
