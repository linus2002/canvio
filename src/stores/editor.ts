import { create } from 'zustand'
import type { AnimationEffect, Background, CardSpec, ChartSpec, ConnectorSpec, ElementAnimation, GradientStop, ImageAdjustments, Keyframe, LineSpec, LoopAnimation, ObjectKind, OnlineLevel, PageDoc, PrintSpec, ProjectKind } from '@/types'
import type { BlockSpec, Interaction, PlaySpec } from '@/types/play'

export type Tool = 'select' | 'hand' | 'pen' | 'brush' | 'marker' | 'eraser' | 'line' | 'arrow' | 'shape' | 'connector' | 'background'
export type PanelId = 'design' | 'elements' | 'text' | 'brand' | 'uploads' | 'draw' | 'projects' | 'apps' | 'board' | 'collage' | 'infographic' | 'interact'
export type InspectorId = 'layers' | 'position' | 'effects' | 'adjust' | 'animate' | 'chart' | 'comments' | 'notes' | 'background' | 'page' | 'print' | 'interact'
/** `offline`: kept in this browser, and sent as soon as the workspace can be reached. */
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'offline'

export type Paint = { type: 'color'; color: string } | { type: 'gradient'; angle: number; stops: GradientStop[] } | null

/** A plain description of the selection, so the interface never reaches into the canvas. */
export interface SelectionInfo {
  ids: string[]
  kind: ObjectKind | 'multi'
  name: string
  locked: boolean
  left: number
  top: number
  width: number
  height: number
  angle: number
  opacity: number
  /** How it mixes with what is under it. */
  blend: GlobalCompositeOperation
  clipped: boolean
  flipX: boolean
  flipY: boolean
  fill: Paint
  stroke: string | null
  strokeWidth: number
  dash: 'solid' | 'dashed' | 'dotted'
  radius: number | null
  shadow: { color: string; blur: number; x: number; y: number } | null
  /** Distinct colours inside a graphic or group. */
  colors: string[]
  canGroup: boolean
  canUngroup: boolean
  /** Inside a group, picked by double-click or from the layers panel. */
  nested: boolean
  animation: ElementAnimation | null
  exit: ElementAnimation | null
  loop: LoopAnimation | null
  keys: Keyframe[]
  text?: {
    fontFamily: string; fontSize: number; fontWeight: number; italic: boolean; underline: boolean; strike: boolean
    align: string; spacing: number; lineHeight: number; textCase: string | null; list: string | null
    background: string | null; effect: string; paragraph: number; curve: number
  }
  image?: { adjust: ImageAdjustments; preset: string; /** Strength of the filter. */ amount: number; mask: string | null; assetId: string | null; view: { zoom: number; x: number; y: number } }
  chart?: ChartSpec
  line?: LineSpec
  card?: CardSpec
  connector?: ConnectorSpec
  act: Interaction[]
  startHidden: boolean
  block?: BlockSpec
  /** Held in place by a collage layout. */
  inCell?: boolean
}

export interface Peer {
  id: string; name: string; color: string; pageId: string; x: number; y: number; seen: number
  /** Only known in the online workspace. */
  userId?: string | null; picture?: string | null; level?: OnlineLevel; pointer?: boolean; selected?: string[]; editing?: string | null
}

/** The size of a design, and how it is printed if it is made for that. */
export interface Base { width: number; height: number; print?: PrintSpec; play?: PlaySpec }

/** How the workspace is shown. Kept between visits, and never part of a design. */
export interface ViewPrefs {
  rulers: boolean
  grid: boolean
  gridSize: number
  snap: boolean
  margins: boolean
  /** Percentage of the page's short side. */
  marginSize: number
  safeArea: boolean
  /** Only for designs with print settings. */
  printBleed: boolean
  printTrim: boolean
  printSafe: boolean
  printMargins: boolean
  printFolds: boolean
  printMarks: boolean
  printGuides: boolean
}
export const VIEW_DEFAULTS: ViewPrefs = { rulers: false, grid: false, gridSize: 50, snap: true, margins: false, marginSize: 5, safeArea: false, printBleed: true, printTrim: true, printSafe: true, printMargins: false, printFolds: true, printMarks: false, printGuides: true }

interface EditorState extends ViewPrefs {
  designId: string | null
  kind: ProjectKind
  categoryId: string
  title: string
  /** The size of the open page. */
  width: number
  height: number
  /** The size of the design, which every page has unless it was given its own. */
  base: Base
  pages: PageDoc[]
  pageId: string
  loading: boolean
  status: SaveStatus
  selection: SelectionInfo | null
  editingText: boolean
  /** Zoom, and where the open page starts, mirrored from the canvas viewport. `w` and `h` are the size of the workspace. */
  view: { zoom: number; x: number; y: number; w: number; h: number }
  /** All pages as a grid of pictures, over the canvas. */
  overview: boolean
  canUndo: boolean
  canRedo: boolean
  tool: Tool
  brush: { color: string; size: number; opacity: number; shape: string; filled: boolean }
  panel: PanelId | null
  inspector: InspectorId | null
  /** The part of the photo panel that is open. */
  photoTab: 'filters' | 'adjust' | 'effects'
  fullscreen: boolean
  dialog: 'export' | 'resize' | 'resizePage' | 'share' | 'shortcuts' | 'crop' | 'cutout' | 'select' | 'retouch' | 'size' | 'transfer' | 'history' | 'print' | 'play' | 'publish' | 'review' | null
  presenting: boolean
  /** The moment of the animation that is shown, or null for the page as designed. */
  time: number | null
  playing: boolean
  replay: boolean
  timeline: boolean
  /** With `page`, the menu is about that page and not about what is selected. */
  menuAt: { x: number; y: number; page?: string } | null
  peers: Peer[]
  /** The connection of an online project, or null for one that only lives in this browser. */
  link: 'joining' | 'live' | 'offline' | null
}

export const EDITOR_DEFAULTS: EditorState = {
  designId: null, kind: 'design', categoryId: 'custom', time: null, playing: false, replay: true, timeline: false, title: '', width: 1080, height: 1080, base: { width: 1080, height: 1080 }, pages: [], pageId: '', loading: true, status: 'saved', selection: null,
  editingText: false, view: { zoom: 1, x: 0, y: 0, w: 0, h: 0 }, overview: false, canUndo: false, canRedo: false, tool: 'select',
  brush: { color: '#7100d6', size: 8, opacity: 1, shape: 'square', filled: true }, panel: 'design', inspector: null, photoTab: 'filters', ...VIEW_DEFAULTS,
  fullscreen: false, dialog: null, presenting: false, menuAt: null, peers: [], link: null,
}

export const useEditor = create<EditorState>(() => EDITOR_DEFAULTS)

export const currentPage = (): PageDoc | undefined => {
  const s = useEditor.getState()
  return s.pages.find((p) => p.id === s.pageId)
}

export type { AnimationEffect, Background }
