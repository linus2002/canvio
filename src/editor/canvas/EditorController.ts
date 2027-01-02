import {
  ActiveSelection, FabricImage, FabricObject, Gradient, Group, Path, PencilBrush, Point, Rect, Shadow, Textbox,
  util, type RectProps, type TPointerEvent,
} from 'fabric'
import { highlight, makeWire, routeAll, targetAt } from '@/editor/board/route'
import { arrangeCells, cellsOf, fitPhoto, freeCells, photoView, photosOn, placeCell, scatter } from '@/features/collage/collage'
import { COLLAGE_DEFAULTS, collageLayout, layoutFor } from '@/features/collage/layouts'
import { chartObject } from '@/editor/elements/charts'
import { drawBlock, prepareBlock } from '@/features/interactive/block'
import { relinkObjects } from '@/features/interactive/links'
import { SHAPES, linePath, shapePath } from '@/editor/elements/shapes'
import { DesignImage } from '@/editor/images/DesignImage'
import { dragCrop } from '@/editor/background/place'
import { baseOf } from './clipDown'
import { framed } from '@/editor/images/effects'
import { hasCut, loadCut } from '@/editor/images/cut'
import { filtersFor } from '@/editor/images/filters'
import { NEUTRAL } from '@/editor/images/AdjustFilter'
import { combined, photoState } from '@/editor/images/looks'
import { applyList, applyTextEffect, nextListMark, setTextCase } from '@/editor/text/textTools'
import { assetUrl, getAsset, loadImageElement } from '@/services/assets'
import { clearDraft, readDraft, writeDraft } from '@/services/draft'
import { ensureFonts, fontInfo } from '@/services/fonts'
import { saveFailed, saveWorked, stopTrying } from '@/services/saving'
import { blankPage, loadContent, logActivity, patchDesign, saveContent, useLibrary } from '@/stores/library'
import { EDITOR_DEFAULTS, VIEW_DEFAULTS, currentPage, useEditor, type Base, type Paint, type SaveStatus, type SelectionInfo, type Tool, type ViewPrefs } from '@/stores/editor'
import { useProfile } from '@/stores/profile'
import { toast } from '@/stores/ui'
import type {
  Asset, Background, CardSpec, ChartSpec, CollageSpec, ConnectorSpec, DesignMeta, ElementAnimation, ImageAdjustments, LineSpec, ObjectKind, PageDoc, PrintSpec, SerializedObject,
} from '@/types'
import type { SourceInfo } from '@/features/discover/types'
import type { BlockSpec, CustomProps, PlaySpec } from '@/types'
import { canvasToBlob, clamp, debounce, uid } from '@/utils'
import { normalizeHex, toHex, parseColor, withAlpha } from '@/utils/color'
import { CUSTOM_PROPS, kindOf, makeGradient, maskPath, objectName, prepareObject, readGradient, walk, type CObject } from './fabric'
import { marginInset, safeInset } from './areas'
import { linesOf } from '@/features/print/geometry'
import { bleedPx, toPx } from '@/features/print/units'
import { History } from './history'
import { Motion } from './motion'
import { backgroundObject, boardPage, boundsOf, needsMaterialize, renderPage, reviveObjects, toStored } from './render'
import { collectLines, snapMove, snapResize } from './snapping'
import { StageCanvas, type PrintView } from './StageCanvas'
import { PageView } from './pageView'
import { pageName, pageTitle, sizeOf, type Size } from '@/editor/pages/layout'

/** `width` and `height` are the size of the design. */
interface Snapshot extends Base { pages: PageDoc[]; pageId: string }
type TextboxC = Textbox & CObject
type ImageC = FabricImage & CObject

const store = useEditor
const CLIP_MARK = 'canvio/objects:'
/** Copied pages, kept while going from one design to another. */
let pageClip: { pages: PageDoc[]; base: Size } | null = null
export const hasPageClip = (): boolean => !!pageClip

type Draft = Pick<DesignMeta, 'title' | 'width' | 'height'> & { pages: PageDoc[]; print?: PrintSpec | null; play?: PlaySpec | null }

export interface TextProps {
  fontFamily?: string; fontSize?: number; fontWeight?: number; italic?: boolean; underline?: boolean; strike?: boolean
  align?: 'left' | 'center' | 'right' | 'justify'; spacing?: number; lineHeight?: number; paragraph?: number; curve?: number
}

export interface Layer { id: string; name: string; kind: ObjectKind; locked: boolean; visible: boolean; clipped?: boolean; parent: string | null; children?: Layer[] }

/** What the canvas held for an object at the last commit, so unchanged objects can be recognised and shared. */
interface Shown { ref: SerializedObject; json: string }

/**
 * Owns the canvas for one open design. The interface calls methods here and reads results from the
 * editor store; nothing else mutates Fabric objects.
 */
export class EditorController {
  readonly canvas: StageCanvas
  readonly designId: string
  readonly motion: Motion
  readonly pageView: PageView
  /** `tag` marks a run of small changes that belong together, such as typing a note. */
  onLocalChange?: (pages: PageDoc[], pageId: string, tag?: string) => void
  /** Set while the project is edited together. Undo then only takes back this person's own changes. */
  live?: { undo: () => void; redo: () => void; status: () => SaveStatus; keep: () => Promise<void>; leave: () => void }
  private host: HTMLElement
  private history!: History<Snapshot>
  private loadToken = 0
  private loading = true
  private lines: ReturnType<typeof collectLines> | null = null
  private pasteCount = 0
  private clip: SerializedObject[] = []
  private observer: ResizeObserver
  private fitted = true
  private space = false
  private shown: { pageId: string; width: number; height: number; bleed: number; background: Background; items: Map<FabricObject, Shown> } | null = null
  private missed = false
  /** The page whose elements are on the canvas. */
  private onCanvas = ''
  /** A page that could not be loaded. What is on the canvas is not what it holds, so it is never saved over it. */
  private unread = ''
  private drawing: Promise<void> = Promise.resolve()
  private panelsBefore: { panel?: ReturnType<typeof store.getState>['panel']; inspector?: ReturnType<typeof store.getState>['inspector'] } = {}
  private closeGroup: (() => void) | null = null
  private frame = 0
  private disposed = false
  private cleanups: (() => void)[] = []
  private commitSoon = debounce(() => this.commit(), 260)
  private saveSoon = debounce(() => void this.save(), 700)
  private thumbSoon = debounce(() => void this.saveThumbnail(), 2200)

  constructor(el: HTMLCanvasElement, host: HTMLElement, designId: string) {
    this.host = host
    this.designId = designId
    this.canvas = new StageCanvas(el, {
      width: host.clientWidth, height: host.clientHeight, preserveObjectStacking: true, controlsAboveOverlay: true, stopContextMenu: true,
      fireRightClick: true, fireMiddleClick: true, selectionColor: 'rgba(113,0,214,0.08)', selectionBorderColor: '#7100d6', targetFindTolerance: 6,
      uniformScaling: true,
    })
    Object.assign(this.canvas, { pageWidth: 1, pageHeight: 1, pageBackground: null, guides: [], gridSize: 0, margins: null, safeArea: null, print: null, infinite: false, hot: null, others: null, standIn: null })
    this.motion = new Motion(this, bake)
    this.pageView = new PageView(this.canvas, {
      turnTo: (id) => void this.goToPage(id, false),
      busy: () => this.pressed || !!this.transforming || store.getState().editingText || store.getState().playing,
    })
    this.bindCanvas()
    this.bindDom()
    this.observer = new ResizeObserver(() => {
      if (this.disposed) return
      const before = { w: this.canvas.width, h: this.canvas.height }
      this.canvas.setDimensions({ width: host.clientWidth, height: host.clientHeight })
      if (this.canvas.infinite) { if (this.fitted) this.fit(); else this.syncView() }
      else if (this.onCanvas) this.pageView.resized(before, this.fitted ? store.getState().pageId : null)
    })
    this.observer.observe(host)
  }

  /* Lifecycle */

  async open(): Promise<boolean> {
    const meta = useLibrary.getState().designs.find((d) => d.id === this.designId)
    const content = await loadContent(this.designId)
    if (!meta || !content || this.disposed) return false
    const draft = readDraft<Draft>(this.designId)
    const { title, width, height } = draft ?? meta
    const saved = draft?.pages ?? content.pages
    const print = (draft && 'print' in draft ? draft.print : content.print) ?? undefined, play = (draft && 'play' in draft ? draft.play : content.play) ?? undefined
    const pages = saved.length ? saved : [blankPage()]
    store.setState({ ...EDITOR_DEFAULTS, ...VIEW_DEFAULTS, ...useProfile.getState().view, designId: meta.id, title, ...sizeOf(pages[0], { width, height }), base: { width, height, print, play }, pages, pageId: pages[0].id, kind: meta.kind, categoryId: meta.categoryId,
      panel: innerWidth < 900 || meta.categoryId === 'photo' ? null : meta.kind === 'whiteboard' ? 'board' : play ? 'interact' : meta.categoryId === 'collage' ? 'collage' : meta.categoryId === 'infographic' && pages.some((p) => p.objects.length) ? 'infographic' : 'design', timeline: meta.kind === 'animation' })
    this.canvas.infinite = meta.kind === 'whiteboard'
    this.history = new History<Snapshot>({ pages, pageId: pages[0].id, width, height, print, play })
    await this.showPage(pages[0].id)
    this.fit()
    if (meta.categoryId === 'photo' && !draft) this.openPhoto()
    if (draft) this.changed()
    else if (!meta.thumbnail) this.thumbSoon()
    void this.relink()
    void this.offerPhotoWork()
    return true
  }

  /** Work on a photo that stopped before it was put into the design can be taken up again. */
  private async offerPhotoWork(): Promise<void> {
    const k = await (await import('@/editor/photo/kept')).unfinished(this.designId)
    if (!k || this.disposed || this.heldFast()) return
    const has = (list: SerializedObject[]): boolean => list.some((o) => (o.id === k.object && o.assetId === k.asset) || (Array.isArray(o.objects) && has(o.objects as SerializedObject[])))
    const page = store.getState().pages.find((p) => has(p.objects))
    if (!page) return
    const dialog = k.tab === 'background' ? 'cutout' : k.tab === 'retouch' || k.tab === 'size' ? k.tab : 'select'
    toast(`Your work on ${k.name} was interrupted`, 'info', { label: 'Carry on', run: () => void (async () => { if (this.disposed) return; await this.goToPage(page.id); this.select([k.object]); store.setState({ dialog }) })() }, true)
  }

  /** A photo project opens ready for adjusting. */
  private openPhoto(): void {
    const o = this.canvas.getObjects().find((x) => kindOf(x) === 'image') as CObject | undefined
    if (!o) return void store.setState({ panel: innerWidth < 900 ? null : 'uploads' })
    this.select([o.id!])
    if (innerWidth >= 1024) store.setState({ inspector: 'adjust' })
  }

  async dispose(): Promise<void> {
    this.motion.dispose()
    this.flush()
    this.disposed = true
    this.pageView.close()
    stopTrying(this.designId)
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    this.cleanups.forEach((fn) => fn())
    if (this.thumbSoon.pending()) { this.thumbSoon.cancel(); void this.saveThumbnail() }
    // Nothing may point at this canvas any more; the next design starts from a clean slate.
    if (store.getState().designId === this.designId) store.setState(EDITOR_DEFAULTS)
    await this.canvas.dispose()
  }

  /** Writes any pending edits now, for navigation, tab close and exports. */
  flush(): void {
    const active = this.canvas.getActiveObject()
    if (active instanceof Textbox && active.isEditing) active.exitEditing()
    this.commitSoon.flush()
    this.saveSoon.flush()
  }

  /** Runs as the page goes away, when only synchronous work is certain to finish. */
  private leave(): void {
    this.commitText()
    if (this.live) { this.live.leave(); this.saveSoon.flush(); return }
    const { status, pages, title, base: { width, height, print, play } } = store.getState()
    if (status !== 'saved') writeDraft(this.designId, { pages, title, width, height, print: print ?? null, play: play ?? null } satisfies Draft)
    this.saveSoon.flush()
  }

  /** Counts changes, so a save that finishes late does not throw away the draft of a newer one. */
  private edits = 0

  private async save(): Promise<void> {
    const { pages, title, base: { width, height, print, play } } = store.getState(), at = this.edits
    store.setState({ status: 'saving' })
    try {
      await saveContent(this.designId, { pages, ...(print ? { print } : {}), ...(play ? { play } : {}) }, { title, width, height, pageCount: pages.length })
      if (this.live) await this.live.keep()
      else if (at === this.edits) clearDraft(this.designId)
      saveWorked(this.designId)
      if (store.getState().status === 'saving') store.setState({ status: this.live?.status() ?? 'saved' })
      void logActivity({ id: this.designId, title }, 'Edited')
    } catch (e) {
      // Kept aside at once, in case the tab closes before the next try works.
      if (!this.live) writeDraft(this.designId, { pages, title, width, height, print: print ?? null, play: play ?? null } satisfies Draft)
      if (this.disposed) return
      store.setState({ status: 'error' })
      saveFailed(this.designId, e, () => { if (!this.disposed) void this.save() })
    }
  }

  private async saveThumbnail(): Promise<void> {
    const { pages, designId } = store.getState()
    if (!pages[0] || designId !== this.designId) return
    try {
      const { page, width, height } = await this.pictured(pages[0])
      const c = this.snapshot(page, 480) ?? await renderPage(page, width, height, Math.min(1, 480 / Math.max(width, height)), false, { bleed: bleedPx(store.getState().base.print) })
      await patchDesign(this.designId, { thumbnail: await canvasToBlob(c, 'image/webp', 0.86) })
    } catch { /* The preview is a convenience; the next edit tries again. */ }
  }

  /** What a picture of a page shows: all of it, or as much of a whiteboard as is in use. */
  async pictured(page: PageDoc): Promise<{ page: PageDoc; width: number; height: number }> {
    return this.canvas.infinite ? boardPage(page) : { page, ...sizeOf(page, store.getState().base) }
  }

  /** A new name is kept like any other change, so leaving at once does not lose it. */
  rename(title: string): void { store.setState({ title }); this.changed() }

  private changed(): void {
    this.edits++
    store.setState({ status: 'dirty', ...(this.live ? {} : { canUndo: this.history.canUndo, canRedo: this.history.canRedo }) })
    this.saveSoon()
    this.thumbSoon()
  }

  /* Pages */

  /**
   * Draws a page. When it is the page already open, only the objects that differ are rebuilt, which
   * keeps undo quick and still on busy pages.
   */
  private showPage(id: string, reselect: string[] = [], rebuild = false): Promise<void> { return (this.drawing = this.draw(id, reselect, rebuild)) }
  private async draw(id: string, reselect: string[], rebuild: boolean): Promise<void> {
    const token = ++this.loadToken
    const { pages, base } = store.getState()
    const page = pages.find((p) => p.id === id) ?? pages[0]
    const { width, height } = sizeOf(page, base), bleed = bleedPx(base.print)
    if (this.onCanvas !== page.id) this.turnTo(page, width, height)
    const old = this.shown
    const same = !rebuild && old?.pageId === page.id && old.width === width && old.height === height && old.bleed === bleed && !needsMaterialize(page.objects)
    const have = new Map(same ? [...old.items].map(([o, s]) => [s.ref, o]) : [])
    this.loading = true
    store.setState({ pageId: page.id, width, height, view: this.pageView.view, loading: true })
    try {
      const wanted = page.objects.filter((o) => !have.has(o))
      const [made, bg] = await Promise.all([
        reviveObjects(wanted), same && old.background === page.background && this.canvas.pageBackground ? this.canvas.pageBackground : backgroundObject(page.background, width, height, bleed),
      ])
      if (token !== this.loadToken || this.disposed) return
      made.forEach((o) => prepareObject(o))
      const built = new Map(wanted.map((ref, i) => [ref, made[i]]))
      // Work goes on while a page is being drawn, for example when someone else's change comes in.
      const mine = this.sinceDrawn(old, rebuild), items = new Map<FabricObject, Shown>()
      for (const ref of page.objects) {
        if (mine.removed.has(String(ref.id))) continue
        const o = have.get(ref) ?? mine.changed.get(ref) ?? built.get(ref)!
        items.set(o, old?.items.get(o) ?? { ref, json: '' })
      }
      const next = [...items.keys(), ...mine.added]
      const reselected = this.arrangeCanvas(next, reselect)
      routeAll(next)
      Object.assign(this.canvas, { pageWidth: width, pageHeight: height, pageBackground: bg, standIn: null })
      this.unread = ''
      this.applyView()
      ensureIds(next)
      for (const [o, s] of items) if (!s.json) items.set(o, { ref: s.ref, json: JSON.stringify(this.serializeOne(o)) })
      this.shown = { pageId: page.id, width, height, bleed, background: page.background, items }
      this.setTool(store.getState().tool)
      if (reselected && !page.locked) this.select(reselect)
      this.canvas.requestRenderAll()
      this.motion.poser.pose()
      // Template artwork turns into ordinary objects the first time it is shown.
      if (needsMaterialize(page.objects)) this.storePage(this.collect(page.objects).objects)
    } catch {
      if (token === this.loadToken && !this.disposed) { this.unread = page.id; this.shown = null; this.canvas.discardActiveObject(); this.canvas.remove(...this.canvas.getObjects()) }
      if (token === this.loadToken) toast('Part of this page could not be loaded', 'error')
    } finally {
      if (token === this.loadToken && !this.disposed) {
        this.loading = false
        store.setState({ loading: false })
        this.refresh()
        if (this.missed) { this.missed = false; this.commitSoon() }
      }
    }
  }

  /** Clears the canvas for another page. What that page looked like last stands in until its elements are ready. */
  private turnTo(page: PageDoc, width: number, height: number): void {
    const c = this.canvas, { pages, base } = store.getState(), was = pages.find((p) => p.id === this.onCanvas)
    if (was && !c.infinite) { const k = c.getZoom() * c.getRetinaScaling(), image = this.paint(was, k); if (image) this.pageView.pictures.put(was, sizeOf(was, base), image, k, bleedPx(base.print)) }
    c.discardActiveObject()
    c.remove(...c.getObjects())
    const bg = page.background
    Object.assign(c, { pageWidth: width, pageHeight: height, pageBackground: bg.type === 'color' ? new Rect({ left: 0, top: 0, originX: 'left', originY: 'top', width, height, strokeWidth: 0, fill: bg.color, objectCaching: false }) : null, standIn: this.pageView.pictures.get(page.id) })
    this.pageView.hand(page.id)
    this.shown = null
    this.onCanvas = page.id
    store.setState({ time: null })
    this.pageView.touched()
  }

  /** What this person did to the canvas that is in no stored page yet. It is recorded once the page is drawn. */
  private sinceDrawn(old: EditorController['shown'], rebuild: boolean): { added: FabricObject[]; removed: Set<string>; changed: Map<SerializedObject, FabricObject> } {
    const out = { added: [] as FabricObject[], removed: new Set<string>(), changed: new Map<SerializedObject, FabricObject>() }
    const now = this.canvas.getObjects().filter((o) => !o.excludeFromExport), here = new Set(now)
    out.added = now.filter((o) => !old?.items.has(o))
    for (const [o, s] of old?.items ?? []) {
      if (!here.has(o)) { if (s.ref.id) out.removed.add(String(s.ref.id)) }
      else if (rebuild && JSON.stringify(this.serializeOne(o)) !== s.json) out.changed.set(s.ref, o)
    }
    return out
  }

  /** Puts exactly these objects on the canvas, in this order. Returns whether the selection was lost. */
  private arrangeCanvas(next: FabricObject[], reselect: string[]): boolean {
    const keep = new Set(next)
    const gone = this.canvas.getObjects().filter((o) => !keep.has(o))
    const active = this.canvas.getActiveObject()
    const parts = active instanceof ActiveSelection ? active.getObjects() : active ? [active] : []
    const lost = !active ? reselect.length > 0 : parts.some((o) => gone.includes(o) || gone.some((g) => g instanceof Group && o.isDescendantOf(g)))
    if (lost) this.canvas.discardActiveObject()
    this.canvas.remove(...gone)
    const on = new Set(this.canvas.getObjects())
    if (!on.size) { if (next.length) this.canvas.add(...next) }
    else next.forEach((o, i) => {
      if (this.canvas.item(i) === o) return
      if (on.has(o)) this.canvas.moveObjectTo(o, i)
      else this.canvas.insertAt(i, o)
    })
    return lost && reselect.length > 0
  }

  private storePage(objects: SerializedObject[]): void {
    const { pages, pageId } = store.getState()
    const next = pages.map((p) => (p.id === pageId ? { ...p, objects } : p))
    store.setState({ pages: next })
    this.history.replace({ ...this.history.current, pages: next })
  }

  /** Makes a page the live one. Without `scroll`, everything stays where it is on screen. */
  goToPage(id: string, scroll = true): Promise<void> {
    if (id === store.getState().pageId) { if (scroll) this.pageView.scrollTo(id); return this.drawing }
    this.motion.reset()
    this.commitText()
    // Something was added while this page was being drawn. It belongs to this page, so that comes first.
    if (this.missed) return this.drawing.then(() => { this.commit(); if (!this.disposed) return this.goToPage(id, scroll) })
    const done = this.showPage(id)
    if (scroll) this.pageView.scrollTo(id)
    return done
  }

  private commitText(): void {
    const a = this.canvas.getActiveObject()
    if (a instanceof Textbox && a.isEditing) a.exitEditing()
    this.commitSoon.flush()
  }

  /** Applies a structural change to the page list as one undo step. */
  private setPages(pages: PageDoc[], pageId: string, size?: { width: number; height: number }): void {
    this.motion.reset()
    const now = store.getState().base, base: Base = size ? { ...now, width: size.width, height: size.height } : now
    this.history.push({ pages, pageId, ...base })
    store.setState({ pages, base })
    this.changed()
    this.onLocalChange?.(pages, pageId)
    void this.showPage(pageId)
    this.pageView.reveal(pageId)
  }

  addPage(after = store.getState().pageId, page?: Partial<PageDoc>): void {
    this.commitText()
    const { pages } = store.getState()
    const i = pages.findIndex((p) => p.id === after)
    const fresh = { ...blankPage(pages.length + 1), ...page }
    this.setPages([...pages.slice(0, i + 1), fresh, ...pages.slice(i + 1)], fresh.id)
  }

  addPages(list: PageDoc[], replaceEmpty = true): void {
    this.commitText()
    const { pages, pageId } = store.getState()
    const only = pages.length === 1 && !pages[0].objects.length && replaceEmpty
    const i = pages.findIndex((p) => p.id === pageId)
    this.setPages(only ? list : [...pages.slice(0, i + 1), ...list, ...pages.slice(i + 1)], list[0].id)
  }

  duplicatePage(id: string): void {
    this.commitText()
    const { pages } = store.getState()
    const i = pages.findIndex((p) => p.id === id)
    const copy = copyOfPage(pages[i], pages.length + 1)
    this.setPages([...pages.slice(0, i + 1), copy, ...pages.slice(i + 1)], copy.id)
  }

  /** Copies of several pages, together after the last of them. */
  duplicatePages(ids: string[]): string[] {
    this.commitText()
    const { pages } = store.getState(), chosen = pages.filter((p) => ids.includes(p.id))
    if (!chosen.length) return []
    const copies = chosen.map((p, n) => copyOfPage(p, pages.length + 1 + n)), at = pages.indexOf(chosen[chosen.length - 1]) + 1
    this.setPages([...pages.slice(0, at), ...copies, ...pages.slice(at)], copies[0].id)
    return copies.map((p) => p.id)
  }

  deletePage(id: string): void { this.deletePages([id]) }

  /** A design always keeps one page, and locked pages stay. */
  deletePages(ids: string[]): void {
    this.commitText()
    const { pages, pageId } = store.getState(), locked = pages.some((p) => ids.includes(p.id) && p.locked)
    const rest = pages.filter((p) => !ids.includes(p.id) || p.locked)
    if (locked) toast(ids.length > 1 ? 'Locked pages were kept. Unlock them to delete them.' : 'Unlock this page before deleting it')
    if (!rest.length) return toast('A design needs at least one page')
    if (rest.length === pages.length) return
    const i = pages.findIndex((p) => p.id === pageId), near = pages.slice(i).find((p) => rest.includes(p)) ?? pages.slice(0, i).findLast((p) => rest.includes(p))!
    this.setPages(rest, near.id)
  }

  /** `to` is the place the page has afterwards. */
  movePage(id: string, to: number): void {
    const { pages } = store.getState(), from = pages.findIndex((p) => p.id === id)
    if (from < 0 || to === from || to < 0 || to >= pages.length) return
    this.movePages([id], to > from ? to + 1 : to)
  }

  /** Puts pages, in their present order, in front of the page that is now at `before`. */
  movePages(ids: string[], before: number): void {
    this.commitText()
    const { pages, pageId } = store.getState(), going = pages.filter((p) => ids.includes(p.id))
    const next = [...pages.slice(0, before).filter((p) => !going.includes(p)), ...going, ...pages.slice(before).filter((p) => !going.includes(p))]
    if (!going.length || next.every((p, i) => p === pages[i])) return
    this.setPages(next, ids.length === 1 ? ids[0] : pageId)
  }

  copyPages(ids: string[]): void {
    this.commitText()
    const { pages, base } = store.getState(), list = pages.filter((p) => ids.includes(p.id))
    if (!list.length) return
    pageClip = { pages: list, base }
    toast(list.length > 1 ? `${list.length} pages copied` : 'Page copied', 'success')
  }

  /** Pages from another design keep the size they had there. */
  pastePages(after = store.getState().pageId): void {
    if (!pageClip) return
    this.commitText()
    const { pages, base } = store.getState(), i = pages.findIndex((p) => p.id === after), from = pageClip.base
    const fresh = pageClip.pages.map((p, n) => {
      const size = sizeOf(p, from)
      return { ...copyOfPage(p, pages.length + 1 + n), size: size.width === base.width && size.height === base.height ? undefined : { width: size.width, height: size.height } }
    })
    this.setPages([...pages.slice(0, i + 1), ...fresh, ...pages.slice(i + 1)], fresh[0].id)
  }

  /** Gives one page a size of its own. `next` is that page, already fitted. */
  resizePage(next: PageDoc, size: Size): void {
    this.commitText()
    const { pages, base } = store.getState(), own = size.width === base.width && size.height === base.height ? undefined : { width: size.width, height: size.height }
    this.setPages(pages.map((p) => (p.id === next.id ? { ...next, size: own } : p)), next.id)
    this.pageView.scrollTo(next.id)
  }

  /** Page settings that do not touch the canvas. Quick runs of the same change are one undo step. */
  patchPage(id: string | 'all', patch: Partial<Pick<PageDoc, 'name' | 'notes' | 'transition' | 'transitionDuration' | 'duration' | 'hidden' | 'collage' | 'locked' | 'popup' | 'section'>>): void {
    this.commitSoon.flush()
    const s = store.getState()
    const pages = s.pages.map((p) => (id === 'all' || p.id === id ? { ...p, ...patch } : p))
    store.setState({ pages })
    const tag = `${id}:${Object.keys(patch).join()}`
    this.history.push({ pages, pageId: s.pageId, ...s.base }, tag)
    this.changed()
    this.onLocalChange?.(pages, s.pageId, tag)
    if ('locked' in patch) this.setTool(store.getState().tool)
  }

  /** The same change on several pages, as one step. */
  patchPages(ids: string[], patch: Partial<Pick<PageDoc, 'hidden' | 'locked'>>): void {
    this.commitText()
    const s = store.getState(), pages = s.pages.map((p) => (ids.includes(p.id) ? { ...p, ...patch } : p))
    store.setState({ pages })
    this.history.push({ pages, pageId: s.pageId, ...s.base })
    this.changed()
    this.onLocalChange?.(pages, s.pageId)
    if ('locked' in patch) this.setTool(s.tool)
  }

  /** True, with a word about it, when the open page may not be changed. */
  private heldFast(): boolean {
    if (!currentPage()?.locked) return false
    toast('This page is locked. Unlock it to make changes.')
    return true
  }

  async setBackground(bg: Background, allPages = false): Promise<void> {
    if (!allPages && this.heldFast()) return
    const s = store.getState()
    const pages = s.pages.map((p) => ((allPages || p.id === s.pageId) && !p.locked ? { ...p, background: bg } : p))
    store.setState({ pages })
    const drawn = await backgroundObject(bg, s.width, s.height, bleedPx(s.base.print))
    if (this.disposed || currentPage()?.background !== bg) return
    this.canvas.pageBackground = drawn
    if (this.shown) this.shown.background = bg
    this.canvas.requestRenderAll()
    this.commitSoon()
  }

  /** Replaces the pages. Locked ones stay as they are, unless the whole design gets another size. */
  applyPages(pages: PageDoc[], size?: { width: number; height: number }): void {
    this.commitText()
    const now = store.getState().pages, kept = size ? pages : pages.map((p) => now.find((x) => x.id === p.id && x.locked) ?? p)
    if (kept.some((p, i) => p !== pages[i])) toast('Locked pages were not changed')
    if (kept.length === now.length && kept.every((p, i) => p === now[i]) && !size) return
    this.setPages(kept, (kept.find((p) => p.id === store.getState().pageId) ?? kept[0]).id, size)
    if (size) requestAnimationFrame(() => { if (!this.disposed) this.fit() })
  }

  /** Changes how the design is printed, and with it its size or its pages when those are given. One undo step; quick runs of small changes are merged. */
  setPrint(print: PrintSpec | null, next: { size?: Size; pages?: PageDoc[]; /** Always a step of its own in the history. */ step?: boolean } = {}): void {
    this.commitText()
    const s = store.getState(), base: Base = { width: next.size?.width ?? s.base.width, height: next.size?.height ?? s.base.height, print: print ?? undefined, play: s.base.play }, pages = next.pages ?? s.pages
    const sized = base.width !== s.base.width || base.height !== s.base.height, tag = next.step || next.size || next.pages || !print !== !s.base.print ? undefined : 'print'
    const pageId = pages.some((p) => p.id === s.pageId) ? s.pageId : pages[0].id
    store.setState({ pages, base })
    this.history.push({ pages, pageId, ...base }, tag)
    this.changed()
    this.onLocalChange?.(pages, pageId, tag)
    this.pageView.changed()
    void this.showPage(pageId, s.selection?.ids).then(() => { if (!this.disposed && (sized || !print !== !s.base.print)) this.fit() })
  }

  /** Makes the design interactive, or changes how it behaves. */
  setPlay(play: PlaySpec | null): void {
    this.commitText()
    const s = store.getState(), base: Base = { ...s.base, play: play ?? undefined }, tag = !play !== !s.base.play ? undefined : 'play'
    store.setState({ base })
    this.history.push({ pages: s.pages, pageId: s.pageId, ...base }, tag)
    this.changed()
    this.onLocalChange?.(s.pages, s.pageId, tag)
  }

  /** What an element does in an interactive project. It is named, because a field can be left by selecting something else. */
  setInteractive(id: string, patch: Partial<Pick<CustomProps, 'act' | 'startHidden'>>): void {
    const change = { ...('act' in patch ? { act: patch.act?.length ? patch.act : undefined } : {}), ...('startHidden' in patch ? { startHidden: patch.startHidden || undefined } : {}) }, o = this.find(id)
    if (!o) return this.patchStored(id, (x) => ({ ...x, ...change }))
    Object.assign(o, change)
    this.touch()
  }

  /** Changes an element on a page that is not the one being edited. */
  private patchStored(id: string, change: (o: SerializedObject) => SerializedObject): void {
    const { pages, pageId } = store.getState(), page = pages.find((p) => p.id !== pageId && p.objects.some((o) => o.id === id))
    if (page && !page.locked) this.setPages(pages.map((p) => (p === page ? { ...p, objects: p.objects.map((o) => (o.id === id ? change(o) : o)) } : p)), pageId)
  }

  /** Adds copies of the selection to another page, or to every other page, as one undo step. */
  copyToPage(targetId: string | 'all'): void {
    this.commitText()
    const objects = this.serializeActive()
    if (!objects.length) return
    const { pages, pageId } = store.getState()
    const hits = (p: PageDoc) => (targetId === 'all' ? p.id !== pageId : p.id === targetId) && !p.locked
    const n = pages.filter(hits).length
    if (!n) return toast('That page is locked. Unlock it to add things to it.')
    const next = pages.map((p) => (hits(p) ? { ...p, objects: [...p.objects, ...freshSet(objects)] } : p))
    this.setPages(next, pageId)
    const at = pages.findIndex((p) => p.id === targetId)
    toast(targetId === 'all' ? `Copied to ${n} ${n === 1 ? 'page' : 'pages'}` : `Copied to ${pageName(pages[at], at)}`, 'success')
  }

  /** Moves the selection, which was dropped on another page, over to that page. */
  private sendToPage(id: string): void {
    const { pages, pageId } = store.getState(), page = pages.find((p) => p.id === pageId)!, a = this.pageView.slot(pageId), b = this.pageView.slot(id), z = this.canvas.getZoom()
    if (!a || !b) return
    if (pages.find((p) => p.id === id)?.locked) { toast('That page is locked. Unlock it to move things there.'); return this.revert() }
    const dx = (b.left - a.left) / z, dy = (b.top - a.top) / z
    const list = this.motion.poser.atRest(() => this.serializeList(this.targets())).map((o) => ({ ...o, left: Number(o.left) - dx, top: Number(o.top) - dy }))
    const going = this.targets()
    this.canvas.discardActiveObject()
    for (const o of going) this.take(o)
    const { objects } = this.collect(page.objects)
    const next = pages.map((p) => (p.id === pageId ? { ...p, objects } : p.id === id ? { ...p, objects: [...p.objects, ...list] } : p))
    this.history.push({ pages: next, pageId: id, ...store.getState().base })
    store.setState({ pages: next })
    this.changed()
    this.onLocalChange?.(next, id)
    void this.showPage(id, list.map((o) => o.id!)).then(() => { if (!this.disposed && store.getState().pageId === id) this.select(list.map((o) => o.id!)) })
  }

  /** Puts the open page back as it is stored. */
  private revert(): void {
    this.canvas.discardActiveObject()
    this.canvas.remove(...this.canvas.getObjects())
    this.shown = null
    void this.showPage(store.getState().pageId)
  }

  /* History */

  /** One object as stored JSON, in page coordinates even while it is part of a multiple selection. */
  private serializeOne(o: FabricObject): SerializedObject {
    const canvas = this.canvas as unknown as { _toObject(o: FabricObject, method: 'toObject', props: string[]): SerializedObject }
    return toStored([canvas._toObject(o, 'toObject', CUSTOM_PROPS)])[0]
  }

  /** Reads the canvas. Objects that did not change keep their stored value, so `same` is a check of references. */
  private collect(before: SerializedObject[]): { objects: SerializedObject[]; same: boolean } {
    const items = new Map<FabricObject, Shown>()
    const objects = this.canvas.getObjects().filter((o) => !o.excludeFromExport).map((o) => {
      const value = this.serializeOne(o)
      const json = JSON.stringify(value)
      const old = this.shown?.items.get(o)
      const entry = old?.json === json ? old : { ref: value, json }
      items.set(o, entry)
      return entry.ref
    })
    if (this.shown) this.shown.items = items
    return { objects, same: objects.length === before.length && objects.every((o, i) => o === before[i]) }
  }

  /** Records the canvas as one undo step, if anything really changed. */
  commit(): void {
    if (this.disposed) return
    if (this.loading) { this.missed = true; return }
    this.commitSoon.cancel()
    const s = store.getState()
    const page = s.pages.find((p) => p.id === s.pageId)
    if (!page || this.unread === page.id) return
    const { objects, same } = this.motion.poser.atRest(() => { routeAll(this.canvas.getObjects()); return this.collect(page.objects) })
    // Whatever tried to change a locked page, nothing of it is kept.
    if (page.locked && !same) { this.heldFast(); return this.revert() }
    const pages = same ? s.pages : s.pages.map((p) => (p.id === s.pageId ? { ...p, objects } : p))
    if (pages === this.history.current.pages) return
    store.setState({ pages })
    this.history.push({ pages, pageId: s.pageId, ...s.base })
    this.changed()
    this.onLocalChange?.(pages, s.pageId)
    this.refresh()
  }

  /** A small picture of the open page from what is already on the canvas, or null if it has to be rendered. */
  snapshot(page: PageDoc, edge: number): HTMLCanvasElement | null {
    const c = this.canvas, full = currentPage() === page ? this.paint(page, c.getZoom() * c.getRetinaScaling()) : null
    if (!full) return null
    const s = Math.min(1, edge / Math.max(c.pageWidth, c.pageHeight))
    const out = blankCanvas(c.pageWidth * s, c.pageHeight * s), to = out.getContext('2d')!
    to.imageSmoothingQuality = 'high'
    to.drawImage(full, 0, 0, out.width, out.height)
    return out
  }

  /** The page on the canvas as a picture, `k` pixels to a unit, or null when what is there is not the finished page. */
  private paint(page: PageDoc, k: number): HTMLCanvasElement | null {
    const c = this.canvas, w = c.pageWidth * k, h = c.pageHeight * k
    if (this.loading || this.disposed || c.infinite || this.motion.poser.active || this.shown?.pageId !== page.id || store.getState().editingText || Math.max(w, h) > 4000) return null
    const full = blankCanvas(w, h), g = full.getContext('2d')!
    g.scale(k, k)
    const skip = c.skipOffscreen
    c.skipOffscreen = false
    try {
      c.pageBackground?.render(g)
      for (const o of c.getObjects()) if (!o.excludeFromExport) o.render(g)
    } finally { c.skipOffscreen = skip }
    return full
  }

  private restore(snap: Snapshot | null): void {
    if (!snap) return
    const s = store.getState()
    const ids = s.selection?.ids ?? []
    const id = snap.pages.some((p) => p.id === snap.pageId) ? snap.pageId : snap.pages[0].id
    const resized = snap.width !== s.base.width || snap.height !== s.base.height
    store.setState({ pages: snap.pages, base: { width: snap.width, height: snap.height, print: snap.print, play: snap.play } })
    this.changed()
    this.onLocalChange?.(snap.pages, snap.pageId)
    const done = this.showPage(id, ids)
    this.pageView.reveal(id)
    if (resized) void done.then(() => { if (!this.disposed) this.fit() })
  }

  undo(): void { this.commitText(); if (this.live) this.live.undo(); else this.restore(this.history.undo()) }
  redo(): void { this.commitText(); if (this.live) this.live.redo(); else this.restore(this.history.redo()) }

  /** Draws the open page again, for media that arrived after it. */
  redraw(): void {
    const { pageId, selection } = store.getState()
    this.pageView.pictures.clear()
    this.pageView.changed()
    void this.showPage(pageId, selection?.ids, true)
  }

  /** Elements this person is dragging or typing in at this moment. */
  held(): Set<string> {
    const a = this.canvas.getActiveObject(), moving = !!this.transforming
    if (!a || !(moving || (a instanceof Textbox && a.isEditing))) return new Set()
    return new Set((a instanceof ActiveSelection ? a.getObjects() : [a]).map((o) => { let top = o; while (top.parent) top = top.parent; return (top as CObject).id! }))
  }
  private get transforming(): unknown { return (this.canvas as unknown as { _currentTransform: unknown })._currentTransform }
  /** A mouse button is down on the canvas. */
  private pressed = false
  /** Records a change that is still waiting, unless the hand is still moving. */
  settleNow(): void { if (this.commitSoon.pending() && !this.transforming) this.commit() }
  /** Puts finished objects in place of a page's template artwork, if nothing else did meanwhile. */
  finishPage(page: PageDoc, objects: SerializedObject[]): void {
    const { pages, pageId } = store.getState()
    if (pages.find((p) => p.id === page.id)?.objects !== page.objects) return
    const next = pages.map((p) => (p.id === page.id ? { ...p, objects } : p))
    store.setState({ pages: next })
    this.history.replace({ ...this.history.current, pages: next })
    if (page.id === pageId) void this.showPage(pageId)
  }

  /** Shows pages that were changed elsewhere. `page` turns to the page an undone change was on. */
  applyRemote(pages: PageDoc[], size: Base, page?: string): void {
    const s = store.getState()
    if (page && page !== s.pageId && pages.some((p) => p.id === page)) {
      store.setState({ pages, base: size })
      this.history.replace({ pages, pageId: page, ...size })
      void this.showPage(page)
      return this.pageView.reveal(page)
    }
    const before = s.pages.find((p) => p.id === s.pageId)
    store.setState({ pages, base: size })
    this.history.replace({ pages, pageId: s.pageId, ...size })
    const after = pages.find((p) => p.id === s.pageId)
    if (!after) { void this.showPage(pages[Math.min(pages.length - 1, Math.max(0, s.pages.indexOf(before!)))].id); this.pageView.reveal(store.getState().pageId) }
    else if ((after !== before && JSON.stringify(after) !== JSON.stringify(before)) || size.width !== s.base.width || size.height !== s.base.height || bleedPx(size.print) !== bleedPx(s.base.print)) void this.showPage(s.pageId, s.selection?.ids)
    else this.applyView()
  }

  /* View */

  private syncView(): void { this.pageView.changed() }

  /** Shows the whole page, or with `width` as large as the workspace is wide. */
  fit(width = false): void {
    if (this.canvas.infinite) return this.fitBoard()
    this.pageView.fit(store.getState().pageId, width)
    this.fitted = !width
  }

  /** Shows everything on a whiteboard, without blowing up a single note. */
  private fitBoard(): void {
    const c = this.canvas, list = c.getObjects()
    const { x, y, w, h } = list.length ? boundsOf(list) : { x: 0, y: 0, w: 1600, h: 1000 }
    const zoom = clamp(Math.min((c.width - 120) / Math.max(1, w), (c.height - 120) / Math.max(1, h)), 0.05, list.length ? 1.2 : 1)
    c.setViewportTransform([zoom, 0, 0, zoom, c.width / 2 - (x + w / 2) * zoom, c.height / 2 - (y + h / 2) * zoom])
    this.fitted = true
    this.syncView()
  }

  /** Where new things go: the middle of the page, or of what is in view on a whiteboard. */
  centre(): Point {
    const { width, height } = store.getState(), c = this.canvas
    if (!c.infinite) {
      // Up close, the middle of the page can be out of sight. The middle of what can be seen of it is meant then.
      const v = c.viewportTransform, mid = (at: number, len: number, room: number) => (at + len / 2 > 0 && at + len / 2 < room ? len / 2 : clamp((Math.max(0, at) + Math.min(room, at + len)) / 2 - at, 0, len))
      return new Point(mid(v[4], width * v[0], c.width) / v[0], mid(v[5], height * v[0], c.height) / v[0])
    }
    const p = new Point(c.width / 2, c.height / 2).transform(invert(c.viewportTransform))
    // A row of new notes should not hide behind the first one.
    while (c.getObjects().some((o) => { const q = o.getCenterPoint(); return Math.abs(q.x - p.x) < 8 && Math.abs(q.y - p.y) < 8 })) p.setXY(p.x + 28, p.y + 28)
    return p
  }

  /** Free space for a whole diagram: to the right of what is on the board already. */
  clearing(list: SerializedObject[]): Point {
    const here = this.canvas.getObjects()
    if (!this.canvas.infinite || !here.length) return this.centre()
    const b = boundsOf(here), parts = list.filter((o) => typeof o.width === 'number')
    const left = Math.min(...parts.map((o) => Number(o.left))), right = Math.max(...parts.map((o) => Number(o.left) + Number(o.width)))
    return new Point(b.x + b.w + 120 + (right - left) / 2, b.y + b.h / 2)
  }

  zoomTo(zoom: number, at = new Point(this.canvas.width / 2, this.canvas.height / 2)): void {
    this.fitted = false
    if (!this.canvas.infinite) return this.pageView.zoomTo(clamp(zoom, 0.05, 8), at)
    this.canvas.zoomToPoint(at, clamp(zoom, 0.05, 8))
    this.syncView()
  }

  /** `free` is for a hand, which may push the pages out of sight; a wheel stops at the ends. */
  pan(dx: number, dy: number, free = false): void {
    if (!this.canvas.infinite) return this.pageView.scrollBy(dx, dy, free)
    this.canvas.relativePan(new Point(dx, dy))
    this.fitted = false
    this.syncView()
  }

  /** Copies the view settings to the canvas. */
  private applyView(): void {
    const { grid, gridSize, margins, marginSize, safeArea, width, height } = store.getState()
    const categoryId = useLibrary.getState().designs.find((d) => d.id === this.designId)?.categoryId ?? 'custom'
    this.canvas.gridSize = grid ? gridSize : 0
    this.canvas.margins = margins && !store.getState().base.print ? marginInset(width, height, marginSize) : null
    this.canvas.safeArea = safeArea && !store.getState().base.print ? safeInset(categoryId, width, height) : null
    this.canvas.print = this.printView(width, height)
    this.canvas.requestRenderAll()
  }

  /** The production lines of the open page, in design pixels. */
  private printView(width: number, height: number): PrintView | null {
    const s = store.getState(), p = s.base.print
    if (!p) return null
    const px = (mm: number) => toPx(mm, p), all = (v: number) => ({ left: v, top: v, right: v, bottom: v }), back = s.pages.findIndex((x) => x.id === s.pageId) % 2 === 1
    return {
      bleed: px(p.bleed), showBleed: s.printBleed, trim: s.printTrim, safe: s.printSafe && p.safe > 0 ? all(px(p.safe)) : null, margin: s.printMargins && p.margin > 0 ? all(px(p.margin)) : null,
      folds: s.printFolds ? linesOf(p, width, height, back) : [], marks: s.printMarks ? { crop: p.marks.crop, registration: p.marks.registration, mm: px(1) } : null, guides: s.printGuides ? p.guides.map((g) => ({ axis: g.axis, at: px(g.at) })) : [],
    }
  }

  setView(patch: Partial<ViewPrefs>): void {
    store.setState(patch)
    useProfile.setState((s) => ({ view: { ...s.view, ...patch } }))
    this.applyView()
    // The rulers take room from the page, so a fitted page is fitted again.
    if (patch.rulers !== undefined && this.fitted) this.fit()
  }

  /** Brings the selection up close. */
  zoomToSelection(): void {
    const s = store.getState().selection
    if (!s) return this.fit()
    const w = Math.max(1, s.width), h = Math.max(1, s.height)
    const zoom = clamp(Math.min((this.canvas.width * 0.7) / w, (this.canvas.height * 0.7) / h), 0.05, 8)
    this.pageView.free()
    this.canvas.setViewportTransform([zoom, 0, 0, zoom, this.canvas.width / 2 - (s.left + w / 2) * zoom, this.canvas.height / 2 - (s.top + h / 2) * zoom])
    this.fitted = false
    this.syncView()
  }

  /** Fills the screen and puts the side panels away; leaving brings them back. */
  async toggleFullscreen(): Promise<void> {
    if (store.getState().fullscreen) {
      if (document.fullscreenElement) await document.exitFullscreen()
      else this.leaveFullscreen()
      return
    }
    const { panel, inspector } = store.getState()
    this.panelsBefore = { panel, inspector }
    store.setState({ fullscreen: true, panel: null, inspector: null })
    // Some tablets do not offer real fullscreen; the roomier layout still helps there.
    await document.documentElement.requestFullscreen?.().catch(() => undefined)
  }

  private leaveFullscreen(): void {
    store.setState({ fullscreen: false, ...this.panelsBefore })
    this.panelsBefore = {}
  }

  /* Selection */

  refresh = (): void => {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      if (this.disposed) return
      const active = this.canvas.getActiveObject()
      store.setState({ selection: active ? describe(active, this.canvas.getActiveObjects()) : null })
    })
  }

  select(ids: string[]): void {
    if (ids.length && this.heldFast()) return
    const hits = this.canvas.getObjects().filter((o) => ids.includes((o as CObject).id ?? ''))
    // A part of a group is edited on its own, so it never joins a multiple selection.
    const inner = ids.length && !hits.length ? this.find(ids[ids.length - 1]) : undefined
    this.canvas.discardActiveObject()
    if (inner) { this.openGroups(inner); this.canvas.setActiveObject(inner) }
    else if (hits.length === 1) this.canvas.setActiveObject(hits[0])
    else if (hits.length) this.canvas.setActiveObject(new ActiveSelection(hits, { canvas: this.canvas }))
    this.canvas.requestRenderAll()
    this.refresh()
  }

  /** Lets the pieces of a group be edited in place until the selection moves elsewhere. */
  private openGroups(o: FabricObject): void {
    this.closeGroup?.()
    const open: Group[] = []
    for (let g = o.parent; g; g = g.parent) open.push(g)
    if (!open.length) return
    const outer = open[open.length - 1]
    open.forEach((g) => g.set({ interactive: true, subTargetCheck: true }))
    prepareObject(o as CObject)
    o.setCoords()
    const close = () => {
      off.forEach((fn) => fn())
      open.forEach((g) => g.set({ interactive: false, subTargetCheck: false }))
      if (this.closeGroup === close) this.closeGroup = null
    }
    const check = () => { const a = this.canvas.getActiveObject(); if (!a?.isDescendantOf(outer)) close() }
    const off = [this.canvas.on('selection:updated', check), this.canvas.on('selection:cleared', check)]
    this.closeGroup = close
  }

  selectAll(): void {
    if (this.heldFast()) return
    this.select(this.canvas.getObjects().filter((o) => !(o as CObject).locked && o.visible).map((o) => (o as CObject).id!))
  }

  deselect(): void {
    this.canvas.discardActiveObject()
    this.canvas.requestRenderAll()
  }

  private targets(): CObject[] { return this.canvas.getActiveObjects() as CObject[] }

  /** For the timeline and its panel, which change elements without going through the selection. */
  changedSoon(): void { this.refresh(); this.commitSoon() }
  finishEdits(): void { this.commitText() }
  nameOf(o: CObject): string { return objectName(o) }

  private touch(): void {
    for (const o of this.targets()) {
      o.set('dirty', true)
      o.setCoords()
      this.settle(o.parent)
    }
    this.canvas.getActiveObject()?.setCoords()
    this.canvas.requestRenderAll()
    this.refresh()
    this.commitSoon()
  }

  /** After a part of a group changed: the group's box and picture follow, all the way out. */
  private settle(g: Group | undefined): void {
    for (; g; g = g.parent) {
      g.triggerLayout()
      g.set('dirty', true)
      g.setCoords()
    }
  }

  /** Every element, front to back, with the contents of groups. */
  listObjects(): Layer[] {
    const list = (objects: FabricObject[], parent: string | null): Layer[] => (objects as CObject[]).map((o) => {
      const kind = kindOf(o)
      return { id: (o as CObject).id!, name: objectName(o), kind, locked: !!o.locked, visible: o.visible, clipped: !!(o as CObject).clipTo, parent, ...(o instanceof Group && kind === 'group' ? { children: list(o.getObjects(), (o as CObject).id!) } : {}) }
    }).reverse()
    return list(this.canvas.getObjects().filter((o) => !o.excludeFromExport), null)
  }

  /** The box around an element, in page units. */
  boxOf(id: string): { left: number; top: number; width: number; height: number } | undefined { return this.find(id)?.getBoundingRect() }

  find(id: string): CObject | undefined {
    const look = (list: FabricObject[]): CObject | undefined => {
      for (const o of list as CObject[]) {
        if (o.id === id) return o
        const inner = o instanceof Group && kindOf(o) === 'group' ? look(o.getObjects()) : undefined
        if (inner) return inner
      }
    }
    return look(this.canvas.getObjects())
  }

  private stack(o: FabricObject): StageCanvas | Group { return o.parent ?? this.canvas }

  patchLayer(id: string, patch: { name?: string; visible?: boolean; locked?: boolean }): void {
    const o = this.find(id)
    if (!o) return
    const ids = this.targets().map((t) => t.id!)
    o.set(patch)
    prepareObject(o)
    if (patch.visible === false && ids.includes(id)) this.select(ids.filter((x) => x !== id))
    for (let g = o.parent; g; g = g.parent) g.set('dirty', true)
    this.canvas.requestRenderAll()
    this.refresh()
    this.commit()
  }

  /** Moves layers next to another one, or to the front inside a group. Works in and out of groups. */
  moveLayers(ids: string[], targetId: string, where: 'above' | 'below' | 'inside'): void {
    const target = this.find(targetId)
    if (!target || ids.includes(targetId)) return
    const dest = where === 'inside' ? (target instanceof Group ? target : undefined) : target.parent
    if (where === 'inside' && !dest) return
    const items = ids.map((id) => this.find(id)).filter((o): o is CObject => !!o && !(dest && (o === dest || dest.isDescendantOf(o))))
    if (!items.length) return
    this.motion.poser.release(items)
    const reselect = this.targets().map((t) => t.id!)
    this.canvas.discardActiveObject()
    const home: StageCanvas | Group = dest ?? this.canvas
    // Kept in their present order, back to front.
    const order = new Map<FabricObject, number>()
    walk(this.canvas.getObjects(), (o) => order.set(o, order.size))
    items.sort((a, b) => order.get(a)! - order.get(b)!)
    for (const o of items) this.take(o, home)
    const at = where === 'inside' ? home.size() : home.getObjects().indexOf(target) + (where === 'above' ? 1 : 0)
    home.insertAt(at, ...items)
    items.forEach((o) => { prepareObject(o); o.setCoords(); this.settle(o.parent) })
    this.select(reselect)
    this.commit()
  }

  /** Takes an object out of its stack. A group left empty goes too, unless it is about to be filled. */
  private take(o: FabricObject, keep?: StageCanvas | Group): void {
    const parent = o.parent
    if (!parent) return void this.canvas.remove(o)
    parent.remove(o)
    if (!parent.size() && parent !== keep) this.take(parent, keep)
    else this.settle(parent)
  }

  /** Puts a rebuilt object in the place of an old one, inside a group or not. */
  private swap(old: CObject, next: CObject): boolean {
    const parent = old.parent, home = this.stack(old), chosen = this.targets().map((o) => o.id!)
    const i = home.getObjects().indexOf(old)
    if (i < 0) return false
    if (parent) util.applyTransformToObject(next, util.multiplyTransformMatrices(parent.calcTransformMatrix(), next.calcOwnMatrix()))
    this.motion.poser.release([old])
    this.canvas.discardActiveObject()
    home.remove(old)
    home.insertAt(i, next)
    prepareObject(next)
    this.settle(parent)
    this.select(chosen.length && !chosen.includes(old.id!) ? chosen : [next.id!])
    return true
  }

  /* Adding */

  /** Places a new object at a point, or at the centre of the page. */
  add(o: FabricObject, at?: Point, options: { select?: boolean; keepPosition?: boolean } = {}): void {
    if (this.heldFast()) return
    prepareObject(o as CObject)
    if (!options.keepPosition) {
      o.setPositionByOrigin(at ?? this.centre(), 'center', 'center')
    }
    o.setCoords()
    this.setTool('select')
    this.canvas.add(o)
    if (options.select !== false) this.canvas.setActiveObject(o)
    this.canvas.requestRenderAll()
    this.commit()
  }

  async addSerialized(list: SerializedObject[], at?: Point, commit = true): Promise<string[]> {
    if (this.heldFast()) return []
    const objects = await reviveObjects(freshSet(list))
    if (this.disposed) return []
    objects.forEach((o) => prepareObject(o))
    this.canvas.discardActiveObject()
    this.canvas.add(...objects)
    if (at) {
      const rects = objects.map((o) => o.getBoundingRect())
      const l = Math.min(...rects.map((r) => r.left)), t = Math.min(...rects.map((r) => r.top))
      const r = Math.max(...rects.map((x) => x.left + x.width)), b = Math.max(...rects.map((x) => x.top + x.height))
      objects.forEach((o) => { o.set({ left: o.left + at.x - (l + r) / 2, top: o.top + at.y - (t + b) / 2 }); o.setCoords() })
    }
    const ids = objects.map((o) => (o as CObject).id!)
    this.select(ids)
    if (commit) this.commit()
    return ids
  }

  /** The page under a place in the window, made live if it was not, with the place in that page's units. */
  async pageAt(clientX: number, clientY: number): Promise<Point> {
    const r = this.canvas.upperCanvasEl.getBoundingClientRect(), hit = this.pageView.at(clientX - r.left, clientY - r.top)
    if (hit && hit.id !== store.getState().pageId) await this.goToPage(hit.id, false)
    return hit?.point ?? this.scenePointFrom(clientX, clientY)
  }

  scenePointFrom(clientX: number, clientY: number): Point {
    const r = this.canvas.upperCanvasEl.getBoundingClientRect()
    return new Point(clientX - r.left, clientY - r.top).transform(invert(this.canvas.viewportTransform))
  }

  async addImage(asset: Pick<Asset, 'id' | 'name' | 'origin'>, at?: Point): Promise<void> {
    const under = at ? this.canvas.getObjects().findLast((o) => o.containsPoint(at) && ['frame', 'image'].includes(kindOf(o)) && !(o as CObject).locked) : undefined
    const active = this.canvas.getActiveObject() as CObject | undefined
    const slot = (under as CObject | undefined) ?? (!at && active && kindOf(active) === 'frame' ? active : undefined)
    if (slot) return this.placeInSlot(slot, asset)
    if (!at && currentPage()?.collage) return this.addToCollage(asset)
    if (this.heldFast()) return
    const url = await assetUrl(asset.id)
    if (!url) return toast('This file is no longer in your library', 'error')
    const img = (await DesignImage.fromURL(url)) as ImageC
    const { width, height } = store.getState()
    img.scale(Math.min(1, (width * 0.6) / img.width, (height * 0.6) / img.height))
    img.set({ kind: 'image', assetId: asset.id, name: asset.name.replace(/\.[^.]+$/, ''), ...(asset.origin ? { source: asset.origin } : {}) } as Partial<ImageC>)
    this.add(img, at)
  }

  /** The next empty place takes the photo. When there is none, the layout grows by one. */
  private async addToCollage(asset: Pick<Asset, 'id' | 'name' | 'origin'>): Promise<void> {
    const free = () => cellsOf(this.canvas).find((o) => kindOf(o) === 'frame')
    const spec = currentPage()!.collage!
    if (!free()) {
      const { width, height } = store.getState(), next = layoutFor(photosOn(this.canvas).length + 1, width, height)
      if (!collageLayout(spec.layout) || next.cells.length <= photosOn(this.canvas).length) {
        const url = await assetUrl(asset.id)
        if (!url) return toast('This file is no longer in your library', 'error')
        const img = Object.assign((await DesignImage.fromURL(url)) as ImageC, { kind: 'image' as const, assetId: asset.id, name: asset.name.replace(/\.[^.]+$/, ''), ...(asset.origin ? { source: asset.origin } : {}) })
        img.scale(Math.min(1, (width * 0.4) / img.width, (height * 0.4) / img.height))
        return this.add(img)
      }
      this.setCollage({ layout: next.id })
    }
    const slot = free()
    if (slot) await this.placeInSlot(slot, asset)
  }

  /** Lays out the photos of this page. The page remembers how, so the grid can be changed later. */
  setCollage(patch: Partial<CollageSpec>): void {
    const s = store.getState(), page = currentPage()
    if (!page) return
    const u = Math.min(s.width, s.height) / 1200
    const before = page.collage, first = { ...COLLAGE_DEFAULTS, gap: Math.round(COLLAGE_DEFAULTS.gap * u), margin: Math.round(COLLAGE_DEFAULTS.margin * u) }
    const spec: CollageSpec = { ...(before ?? first), ...patch }
    const chosen = this.targets().map((o) => o.id!)
    this.canvas.discardActiveObject()
    if (spec.layout === 'free') freeCells(this.canvas)
    else arrangeCells(this.canvas, spec, s.width, s.height, spec.layout !== before?.layout)
    store.setState({ pages: s.pages.map((p) => (p === page ? { ...p, collage: spec } : p)) })
    this.select(chosen)
    this.commitSoon()
  }

  scatterPhotos(): void {
    const { width, height, pages } = store.getState(), page = currentPage()
    if (!page) return
    this.canvas.discardActiveObject()
    scatter(this.canvas, width, height)
    store.setState({ pages: pages.map((p) => (p === page ? { ...p, collage: { ...(p.collage ?? COLLAGE_DEFAULTS), layout: 'free' } } : p)) })
    this.canvas.requestRenderAll()
    this.commit()
  }

  /** Zoom and position of a photo inside its box. */
  setPhotoView(view: { zoom: number; x: number; y: number }): void {
    for (const o of this.targets()) {
      if (!(o instanceof FabricImage)) continue
      const round = o.clipPath instanceof Rect ? o.clipPath.rx * o.scaleX : 0
      fitPhoto(o, o.width * o.scaleX, o.height * o.scaleY, view)
      if (round) o.clipPath = roundedClip(o.width, o.height, round / o.scaleX)
      updateMask(o as ImageC)
    }
    this.touch()
  }

  /** After a photo in a grid was dragged: it trades places with the one it was dropped on, or goes back. */
  private dropCell(o: CObject): void {
    const spec = currentPage()?.collage
    if (!o.cell || !spec) return
    const { width, height } = store.getState(), at = o.getCenterPoint()
    const other = cellsOf(this.canvas).find((x) => x !== o && x.containsPoint(at))
    if (other) { const cell = other.cell; other.cell = o.cell; o.cell = cell; placeCell(this.canvas, other, spec, width, height) }
    placeCell(this.canvas, o, spec, width, height)
  }

  /** Fills a frame, or swaps an image, keeping the box, angle and mask. */
  async placeInSlot(slot: CObject, asset: Pick<Asset, 'id' | 'name' | 'origin'>): Promise<void> {
    const url = await assetUrl(asset.id)
    if (!url) return toast('This file is no longer in your library', 'error')
    const img = (await DesignImage.fromURL(url)) as ImageC
    const w = slot.getScaledWidth(), h = slot.getScaledHeight()
    const s = Math.max(w / img.width, h / img.height)
    const cw = w / s, ch = h / s
    const center = slot.getRelativeCenterPoint()
    const border = slot instanceof FabricImage ? { stroke: slot.stroke, strokeWidth: slot.strokeWidth, strokeUniform: slot.strokeUniform, strokeDashArray: slot.strokeDashArray, strokeLineCap: slot.strokeLineCap, shadow: slot.shadow, flipX: slot.flipX, flipY: slot.flipY } : {}
    const round = slot.clipPath instanceof Rect ? slot.clipPath.rx * slot.scaleX : 0
    img.set({
      ...border,
      kind: 'image', assetId: asset.id, id: slot.id, name: asset.name.replace(/\.[^.]+$/, ''), cropX: (img.width - cw) / 2, cropY: (img.height - ch) / 2,
      width: cw, height: ch, scaleX: s, scaleY: s, angle: slot.angle, opacity: slot.opacity, animation: slot.animation, exit: slot.exit, loop: slot.loop, act: slot.act, startHidden: slot.startHidden, keys: slot.keys, cell: slot.cell,
      maskShape: slot.frameShape ?? slot.maskShape, frameShape: slot.frameShape, ...(asset.origin ? { source: asset.origin } : {}),
      // A frame of a template can bring the edit for the photo that goes into it.
      ...(slot.kind === 'frame' && (slot.filterPreset || slot.adjust) ? { adjust: { ...NEUTRAL, ...slot.adjust }, filterPreset: slot.filterPreset, filterAmount: slot.filterAmount } : {}),
    } as Partial<ImageC>)
    if (img.adjust) applyLook(img)
    img.setPositionByOrigin(center, 'center', 'center')
    if (round) img.clipPath = roundedClip(img.width, img.height, round / s)
    updateMask(img)
    if (!this.swap(slot, img)) return
    const spec = currentPage()?.collage, { width, height } = store.getState()
    if (img.cell && spec) placeCell(this.canvas, img, spec, width, height)
    this.commit()
  }

  /**
   * Puts an edited photo in the place of the one it was made from, as one step: its picture, what is cut away, what lies
   * behind it and parts of it on layers of their own. What is left out stays. Returns the layers it made.
   */
  async applyPhoto(id: string, p: { assetId?: string; cut?: string | null; backing?: PhotoBacking | null; layers?: string[]; /** How the old photo lies in the new one, when that has another size. */ lie?: { k: number; x: number; y: number } }): Promise<string[] | null> {
    const first = this.find(id)
    if (!(first instanceof FabricImage) || this.heldFast()) return null
    const url = p.assetId && (await assetUrl(p.assetId)), behind = p.backing && 'assetId' in p.backing ? await assetUrl(p.backing.assetId) : null
    const el = url ? await loadImageElement(url) : null, back = behind ? ((await DesignImage.fromURL(behind)) as ImageC) : null
    await Promise.all([p.cut, ...(p.layers ?? [])].map((c) => c && loadCut(c)))
    // The page may have been drawn again while the pictures were read.
    const img = this.find(id) as ImageC | undefined
    if (!(img instanceof FabricImage)) return null
    let grown: { dx: number; dy: number; width: number; height: number } | null = null
    if (el) {
      const { width: was, height: high } = img.getOriginalSize(), center = img.getRelativeCenterPoint(), { cropX, cropY, width, height, scaleX, scaleY } = img, round = img.clipPath instanceof Rect ? img.clipPath.rx : 0, whole = this.fills(img)
      img.setElement(el)
      const k = p.lie?.k ?? el.naturalWidth / was, more = p.lie && (p.lie.x || p.lie.y || Math.abs(el.naturalWidth - was * k) > 1.5 || Math.abs(el.naturalHeight - high * k) > 1.5) ? p.lie : null
      // With room around it the whole photo shows again, and what was there stays where it is.
      const way = more && util.transformPoint(new Point((el.naturalWidth / 2 - more.x) / k - (cropX + width / 2), (el.naturalHeight / 2 - more.y) / k - (cropY + height / 2)), img.calcOwnMatrix(), true)
      const filled = more && whole ? { left: center.x - (width * scaleX) / 2, top: center.y - (height * scaleY) / 2 } : null
      img.set({ assetId: p.assetId, cropX: cropX * k, cropY: cropY * k, width: width * k, height: height * k, scaleX: scaleX / k, scaleY: scaleY / k, ...(img.strokeUniform ? {} : { strokeWidth: img.strokeWidth * k }) } as Partial<ImageC>)
      if (more) img.set({ cropX: 0, cropY: 0, width: el.naturalWidth, height: el.naturalHeight })
      if (round) img.clipPath = roundedClip(img.width, img.height, round * k)
      img.setPositionByOrigin(way ? center.add(way) : center, 'center', 'center')
      if (filled) { const w = img.width * img.scaleX, h = img.height * img.scaleY, c = img.getRelativeCenterPoint(); grown = { dx: c.x - w / 2 - filled.left, dy: c.y - h / 2 - filled.top, width: Math.round(w), height: Math.round(h) } }
    }
    if (p.cut !== undefined) img.cut = p.cut ? { assetId: p.cut } : undefined
    updateMask(img)
    applyLook(img)
    const home = this.stack(img), parent = img.parent, place = (o: FabricObject, at: number) => { if (parent) util.applyTransformToObject(o, util.multiplyTransformMatrices(parent.calcTransformMatrix(), o.calcOwnMatrix())); home.insertAt(at, o); prepareObject(o as CObject) }
    if (p.backing !== undefined) {
      const old = home.getObjects().find((o) => (o as CObject).backing === id)
      if (old) this.take(old, home)
      if (p.backing) {
        const w = img.getScaledWidth(), h = img.getScaledHeight(), shared = { kind: back ? 'image' : 'shape', name: 'Background', backing: id, angle: img.angle, strokeWidth: 0 } as Partial<CObject>
        const o = back ?? new Rect({ width: w, height: h, rx: 0, ry: 0, fill: 'paint' in p.backing && p.backing.paint ? (p.backing.paint.type === 'color' ? p.backing.paint.color : makeGradient(p.backing.paint.angle, p.backing.paint.stops)) : '#ffffff' })
        if (back) { const s = Math.max(w / back.width, h / back.height); back.set({ assetId: (p.backing as { assetId: string }).assetId, cropX: (back.width - w / s) / 2, cropY: (back.height - h / s) / 2, width: w / s, height: h / s, scaleX: s, scaleY: s } as Partial<ImageC>) }
        o.set(shared)
        const k = img.scaleX / o.scaleX
        if (img.maskShape) o.clipPath = maskPath(shapePath(img.maskShape), o.width, o.height); else if (img.clipPath instanceof Rect) o.clipPath = roundedClip(o.width, o.height, img.clipPath.rx * k)
        if (back && img.maskShape) (o as ImageC).maskShape = img.maskShape
        o.setPositionByOrigin(img.getRelativeCenterPoint(), 'center', 'center')
        place(o, home.getObjects().indexOf(img))
      }
    }
    const made: string[] = []
    for (const cut of p.layers ?? []) {
      const copy = (await img.clone(CUSTOM_PROPS)) as ImageC
      copy.set({ id: uid(), name: `${objectName(img)} (part)`, cut: { assetId: cut }, act: undefined, shadow: null, stroke: null } as Partial<ImageC>)
      applyLook(copy)
      place(copy, home.getObjects().indexOf(img) + 1 + made.length)
      made.push(copy.id!)
    }
    img.set('dirty', true)
    this.settle(parent)
    this.canvas.requestRenderAll()
    const page = grown && currentPage()
    if (!grown || !page) { this.commit(); return made }
    // The page was this photo, so it gets the new size along with it.
    for (const o of this.canvas.getObjects()) if (!o.excludeFromExport) { o.set({ left: o.left - grown.dx, top: o.top - grown.dy }); o.setCoords() }
    const { objects } = this.motion.poser.atRest(() => this.collect(page.objects))
    this.applyPages([{ ...page, objects }], { width: grown.width, height: grown.height })
    await this.drawing
    return made
  }
  /** The selected photo with what lies behind it, straight and by itself, in the pixels it has. */
  photoAlone(square = false): { objects: SerializedObject[]; width: number; height: number; name: string; source?: SourceInfo } | null {
    const img = this.targets().find((o) => o instanceof FabricImage) as ImageC | undefined
    if (!img) return null
    const back = this.stack(img).getObjects().find((o) => (o as CObject).backing === img.id) as CObject | undefined, k = img.scaleX
    // What belongs to its place in the design stays there: the frame around it, the shadow, how it mixes and how it moves.
    const plain = { ...(square && { clipPath: null, maskShape: undefined }), left: 0, top: 0, angle: 0, opacity: 1, stroke: null, strokeWidth: 0, shadow: null, globalCompositeOperation: 'source-over', clipTo: undefined, cell: undefined, animation: undefined, exit: undefined, loop: undefined, keys: undefined, act: undefined, startHidden: undefined, visible: true }
    const one = (o: CObject): SerializedObject => ({ ...this.motion.poser.atRest(() => this.serializeList([o]))[0], ...plain, scaleX: o.scaleX / k, scaleY: o.scaleY / k })
    return { objects: [...(back ? [one(back)] : []), one(img)], width: img.width, height: (img.height * img.scaleY) / k, name: objectName(img), source: img.source }
  }

  /** Whether a photo is the whole of a design with one page. */
  private fills(o: FabricObject): boolean {
    const { pages, base } = store.getState(), c = o.getRelativeCenterPoint()
    return pages.length === 1 && !pages[0].size && !base.print && !o.parent && !o.angle && Math.abs(o.getScaledWidth() - base.width) < 2 && Math.abs(o.getScaledHeight() - base.height) < 2 && Math.abs(c.x - base.width / 2) < 2 && Math.abs(c.y - base.height / 2) < 2
  }

  /* Editing the selection */

  transform(p: { left?: number; top?: number; width?: number; height?: number; angle?: number }): void {
    const o = this.canvas.getActiveObject()
    if (!o || (o as CObject).locked) return
    if (p.angle !== undefined) { o.rotate(p.angle) }
    const k = outerScale(o)
    const r = { w: o.getScaledWidth() * k.x, h: o.getScaledHeight() * k.y }
    if (p.width !== undefined || p.height !== undefined) {
      if (o instanceof Textbox && !(o as CObject).curve) { 
        if (p.width) o.set({ width: p.width / k.x / o.scaleX })
        const card = (o as TextboxC).card
        if (p.height && card) { o.set({ card: { ...card, height: p.height / k.y / o.scaleY } } as Partial<TextboxC>); o.initDimensions() }
      }
      else {
        const kx = p.width !== undefined ? p.width / r.w : undefined, ky = p.height !== undefined ? p.height / r.h : undefined
        const free = kindOf(o) === 'shape' || kindOf(o) === 'block'
        o.set({ scaleX: o.scaleX * (kx ?? (free ? 1 : ky!)), scaleY: o.scaleY * (ky ?? (free ? 1 : kx!)) })
        if (o instanceof ActiveSelection) this.bakeSelection(o)
        else this.bake(o as CObject)
      }
    }
    const now = this.canvas.getActiveObject() ?? o
    now.setCoords()
    const box = now.getBoundingRect()
    shift(now, p.left === undefined ? 0 : p.left - box.left, p.top === undefined ? 0 : p.top - box.top)
    this.touch()
  }

  nudge(dx: number, dy: number): void {
    const o = this.canvas.getActiveObject()
    if (!o || this.targets().some((t) => t.locked)) return
    shift(o, dx, dy)
    this.touch()
  }

  setOpacity(v: number): void { this.targets().forEach((o) => o.set({ opacity: v })); this.touch() }

  /** Quarter turns, measured from the current angle. */
  turn(degrees: number): void {
    const o = this.canvas.getActiveObject()
    if (!o || (o as CObject).locked) return
    o.rotate((((o.angle + degrees) % 360) + 360) % 360)
    this.touch()
  }

  flip(axis: 'x' | 'y'): void {
    const o = this.canvas.getActiveObject()
    if (!o) return
    o.set(axis === 'x' ? { flipX: !o.flipX } : { flipY: !o.flipY })
    this.touch()
  }

  setFill(p: Paint): void {
    const fill = !p ? 'rgba(0,0,0,0)' : p.type === 'color' ? p.color : null
    for (const o of this.targets()) {
      const kind = kindOf(o)
      if (kind === 'line' || kind === 'drawing') { if (fill) o.set({ stroke: fill }); continue }
      if (o instanceof Group || o instanceof FabricImage) continue
      if (o instanceof Textbox) {
        if (fill && o.isEditing && o.selectionStart !== o.selectionEnd) { o.setSelectionStyles({ fill }); continue }
        o.removeStyle('fill')
        if ((o as TextboxC).textEffect === 'hollow' && fill) { o.set({ stroke: fill, fill: withAlpha(fill, 0) }); continue }
        if ((o as TextboxC).textEffect === 'neon' && fill) { o.set({ shadow: new Shadow({ color: fill, blur: o.fontSize * 0.5, offsetX: 0, offsetY: 0 }) }); continue }
      }
      o.set({ fill: fill ?? makeGradient((p as { angle: number }).angle, (p as { stops: { offset: number; color: string }[] }).stops) })
    }
    this.touch()
  }

  setStroke(p: { color?: string | null; width?: number; dash?: 'solid' | 'dashed' | 'dotted' }): void {
    for (const o of this.targets()) {
      if (o instanceof Group) continue
      if (p.color !== undefined) {
        o.set({ stroke: p.color, strokeUniform: true })
        if (p.color && !o.strokeWidth) o.set({ strokeWidth: isText(o) ? Math.max(1, o.fontSize * 0.06) : Math.max(2, store.getState().width / 270) })
        if (!p.color && isText(o)) o.set({ strokeWidth: 0 })
      }
      // An outline drawn behind the letters does not eat into them.
      if (isText(o) && o.textEffect !== 'hollow') o.set({ paintFirst: 'stroke', strokeLineJoin: 'round' })
      if (p.width !== undefined) {
        o.set({ strokeWidth: p.width, strokeUniform: true })
        if (p.width && !o.stroke) o.set({ stroke: '#16211d' })
        if (o.line) rebuildLine(o, o.line)
      }
      if (o.connector) routeAll(this.canvas.getObjects())
      if (p.dash) {
        const w = Math.max(2, o.strokeWidth)
        o.set({ strokeDashArray: p.dash === 'solid' ? null : p.dash === 'dashed' ? [w * 4, w * 3] : [0.1, w * 2.4], strokeLineCap: p.dash === 'dotted' || o.line || o.connector ? 'round' : 'butt' })
      }
    }
    this.touch()
  }

  setRadius(r: number): void {
    for (const o of this.targets()) {
      if (o instanceof Rect) o.set({ rx: r, ry: r })
      else if (o instanceof FabricImage) {
        const s = o.scaleX || 1
        o.set({ clipPath: r > 0 ? roundedClip(o.width, o.height, r / s) : undefined, maskShape: undefined } as Partial<ImageC>)
      }
    }
    this.touch()
  }

  setShadow(s: SelectionInfo['shadow']): void {
    for (const o of this.targets()) o.set({ shadow: s ? new Shadow({ color: s.color, blur: s.blur, offsetX: s.x, offsetY: s.y }) : null })
    this.touch()
  }

  /** Swaps one colour for another everywhere inside the selected graphics. */
  replaceColor(from: string, to: string): void {
    const target = normalizeHex(from)
    walk(this.targets(), (o) => {
      if (typeof o.fill === 'string' && isVisible(o.fill) && normalizeHex(o.fill) === target) o.set({ fill: to })
      if (typeof o.stroke === 'string' && isVisible(o.stroke) && normalizeHex(o.stroke) === target) o.set({ stroke: to })
      o.set('dirty', true)
    })
    this.touch()
  }

  async setText(p: TextProps): Promise<void> {
    const list = this.targets().filter((o): o is TextboxC => o instanceof Textbox)
    if (!list.length) return
    if (p.fontFamily || p.fontWeight || p.italic !== undefined) {
      await ensureFonts(list.map((o) => ({
        family: p.fontFamily ?? o.fontFamily, weight: String(this.weightFor(p.fontFamily ?? o.fontFamily, p.fontWeight ?? Number(o.fontWeight))),
        style: (p.italic ?? o.fontStyle === 'italic') ? 'italic' : 'normal', text: o.text,
      })))
    }
    for (const o of list) {
      const centre = o.getRelativeCenterPoint()
      const inline: Record<string, unknown> = {}
      if (p.fontFamily) Object.assign(inline, { fontFamily: p.fontFamily, fontWeight: this.weightFor(p.fontFamily, Number(o.fontWeight) || 400) })
      if (p.fontWeight) inline.fontWeight = this.weightFor(p.fontFamily ?? o.fontFamily, p.fontWeight)
      if (p.fontSize) inline.fontSize = p.fontSize
      if (p.italic !== undefined) inline.fontStyle = p.italic ? 'italic' : 'normal'
      if (p.underline !== undefined) inline.underline = p.underline
      if (p.strike !== undefined) inline.linethrough = p.strike
      const ranged = o.isEditing && o.selectionStart !== o.selectionEnd
      if (ranged) o.setSelectionStyles(inline)
      else {
        for (const k of Object.keys(inline)) o.removeStyle(k as 'fontFamily')
        o.set(inline)
      }
      if (p.align) o.set({ textAlign: p.align })
      if (p.spacing !== undefined) o.set({ charSpacing: p.spacing })
      if (p.lineHeight !== undefined) o.set({ lineHeight: p.lineHeight })
      if (p.paragraph !== undefined) o.set({ paragraphSpacing: p.paragraph || undefined } as Partial<TextboxC>)
      const wasCurved = !!o.curve
      if (p.curve !== undefined && (p.curve || o.curve)) {
        o.set({ curve: Math.round(p.curve) || undefined } as Partial<TextboxC>)
        if (!o.curve) { o.set({ width: 1e6 }); o.set({ width: o.calcTextWidth() + o.fontSize * 0.3 }) }
        prepareObject(o)
      }
      o.initDimensions()
      // An arc grows from its middle; plain text keeps its top left corner.
      if (wasCurved || o.curve) o.setPositionByOrigin(centre, 'center', 'center')
    }
    this.touch()
  }

  /** Replaces the words but keeps the list marks and letter case the text was set to. */
  replaceText(text: string): void {
    for (const o of this.targets()) {
      if (!(o instanceof Textbox)) continue
      const t = o as TextboxC
      const { textCase, list } = t
      const centre = t.getRelativeCenterPoint()
      t.set({ text: list ? applyList(text, list) : text, styles: {}, textCase: undefined, plainText: undefined } as Partial<TextboxC>)
      if (textCase) setTextCase(t, textCase)
      t.initDimensions()
      if (t.curve) t.setPositionByOrigin(centre, 'center', 'center')
    }
    this.touch()
  }

  private weightFor(family: string, wanted: number): number {
    const weights = fontInfo(family)?.weights ?? [400]
    return weights.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a))
  }

  setTextOption(p: { effect?: string; textCase?: 'upper' | 'lower' | 'title' | null; list?: 'bullet' | 'number' | null; background?: string | null }): void {
    for (const o of this.targets()) {
      if (!(o instanceof Textbox)) continue
      const t = o as TextboxC
      if (p.effect) applyTextEffect(t, p.effect)
      if (p.textCase !== undefined) setTextCase(t, p.textCase)
      if (p.list !== undefined) { t.set({ list: p.list ?? undefined, text: applyList(t.text, p.list ?? undefined) } as Partial<TextboxC>); if (p.list) t.set({ textAlign: 'left' }) }
      if (p.background !== undefined) t.set({ textBackgroundColor: p.background ?? '' })
      t.initDimensions()
    }
    this.touch()
  }

  /** The person's own settings, and the filter on top of them with its strength from 0 to 1. What is left out stays as it was. */
  setAdjust(adjust: ImageAdjustments, preset?: string, amount?: number): void {
    for (const o of this.targets()) {
      if (!(o instanceof FabricImage)) continue
      const img = o as ImageC, was = photoState(img)
      Object.assign(img, { adjust, filterPreset: preset ?? was.look, filterAmount: amount ?? (preset && preset !== was.look ? 1 : was.amount) })
      applyLook(img)
    }
    this.touch()
  }

  /** Shows the selected photos without their edits for as long as somebody is looking. Nothing is changed or saved. */
  compare(on: boolean): void {
    for (const o of this.targets()) {
      if (!(o instanceof FabricImage)) continue
      // What was cut away stays away: this is about the colours and effects.
      if (on) { const { filters } = o; o.filters = filters.filter((f) => f.type === 'CanvioCut'); o.applyFilters(); o.filters = filters } else o.applyFilters()
      o.set('dirty', true)
      for (let g = o.group; g; g = g.group) g.set('dirty', true)
    }
    this.canvas.requestRenderAll()
  }

  setBlend(mode: GlobalCompositeOperation): void {
    this.targets().forEach((o) => o.set({ globalCompositeOperation: mode }))
    this.touch()
  }

  setMask(shape: string | null): void {
    for (const o of this.targets()) {
      if (!(o instanceof FabricImage)) continue
      ;(o as ImageC).maskShape = shape ?? undefined
      updateMask(o as ImageC)
    }
    this.touch()
  }

  /** `crop` is in source pixels. The visible scale is unchanged. */
  crop(crop: { x: number; y: number; width: number; height: number }): void {
    const o = this.canvas.getActiveObject()
    if (!(o instanceof FabricImage)) return
    const c = o.getRelativeCenterPoint()
    o.set({ cropX: crop.x, cropY: crop.y, width: crop.width, height: crop.height })
    o.setPositionByOrigin(c, 'center', 'center')
    updateMask(o as ImageC)
    this.touch()
  }

  /** Turns the selected photo into the page background. */
  async useAsBackground(): Promise<void> {
    const o = this.canvas.getActiveObject() as ImageC | undefined
    if (!o?.assetId || o.locked) return
    // A background is a plain picture, so a photo with edits first becomes one that looks the same.
    const p = this.photoAlone(), a = o.adjust, { width, height } = o.getOriginalSize()
    const edited = !!o.cut || (!!p && p.objects.length > 1) || (!!o.filterPreset && o.filterPreset !== 'none') || o.flipX || o.flipY || o.width < width - 1 || o.height < height - 1 || (!!a && Object.values(a).some((v) => typeof v === 'number' && v !== 0))
    const assetId = edited ? ((await (await import('@/editor/images/save')).savePhoto(true))?.id ?? o.assetId) : o.assetId
    if (!this.canvas.contains(o, true)) return
    const back = this.stack(o).getObjects().filter((b) => (b as CObject).backing && (b as CObject).backing === o.id)
    this.canvas.discardActiveObject()
    for (const b of back) this.take(b as CObject)
    this.take(o)
    await this.setBackground({ type: 'image', assetId, opacity: o.opacity })
    this.commit()
  }

  setLine(patch: Partial<LineSpec>): void {
    for (const o of this.targets()) if (o.line) rebuildLine(o, { ...o.line, ...patch })
    this.touch()
  }

  setConnector(patch: Partial<Pick<ConnectorSpec, 'route' | 'start' | 'end'>>): void {
    for (const o of this.targets()) if (o.connector) o.connector = { ...o.connector, ...patch }
    routeAll(this.canvas.getObjects())
    this.touch()
  }

  /** The shape behind a note, topic or flowchart step. */
  setCard(patch: Partial<CardSpec>): void {
    for (const o of this.targets()) {
      if (!(o instanceof Textbox) || !(o as TextboxC).card) continue
      o.set({ card: { ...(o as TextboxC).card!, ...patch } } as Partial<TextboxC>)
      o.initDimensions()
    }
    this.touch()
  }

  /** Grows a map or flowchart from the selected card. The words are ready to be typed. */
  async branch(to: 'child' | 'sibling'): Promise<void> {
    const from = this.canvas.getActiveObject() as TextboxC | undefined
    if (!from?.card || from.locked) return
    this.commitText()
    const wires = () => (this.canvas.getObjects() as CObject[]).filter((o) => o.connector)
    const parentOf = (id: string) => wires().find((w) => w.connector!.to.id === id)?.connector!.from.id
    const up = parentOf(from.id!)
    // A topic without a parent has no siblings, so it gets a child.
    const parent = (to === 'sibling' && up ? this.find(up) : from) as TextboxC
    if (!parent?.card) return
    const childrenOf = (id: string) => wires().filter((w) => w.connector!.from.id === id).map((w) => this.find(w.connector!.to.id ?? '')).filter((o): o is CObject => !!o)
    const kids = childrenOf(parent.id!), above = parentOf(parent.id!), grand = above ? this.find(above) : undefined
    const box = parent.getBoundingRect(), model = (kids[0] as TextboxC | undefined)?.card ? (kids[0] as TextboxC) : to === 'sibling' ? from : parent
    const root = !up && model === parent
    const size = root ? 0.8 : 1
    const wide = model.width * size
    const left = grand ? grand.getCenterPoint().x > parent.getCenterPoint().x : false
    const gap = 26, step = 110
    const { width: _w, ...data } = this.serializeOne(model) as SerializedObject & { width: number }
    const next = { ...data, text: '', styles: [], width: wide, fontSize: model.fontSize * size, card: { ...model.card!, height: model.card!.height * size, pad: model.card!.pad * size, ...(root ? { fill: '#f2e6ff', stroke: '#7100d6', strokeWidth: 2 } : {}) }, ...(root ? { fill: '#16211d', fontWeight: 500 } : {}), name: undefined, locked: undefined } as unknown as SerializedObject
    const [made] = await reviveObjects(freshSet([next])) as TextboxC[]
    if (this.disposed) return
    this.canvas.discardActiveObject()
    prepareObject(made)
    // Brothers and sisters move up as one, with everything that hangs from them, so the parent stays in the middle.
    const grow = made.height + gap, seen = new Set<string>()
    const lift = (o: CObject) => { if (seen.has(o.id!)) return; seen.add(o.id!); if (!o.locked) { o.set({ top: o.top - grow / 2 }); o.setCoords() } childrenOf(o.id!).forEach(lift) }
    seen.add(parent.id!)
    const low = kids.length ? Math.max(...kids.map((o) => { const r = o.getBoundingRect(); return r.top + r.height })) : 0
    kids.forEach(lift)
    const y = kids.length ? low - grow / 2 + gap + made.height / 2 : box.top + box.height / 2
    made.setPositionByOrigin(new Point(left ? box.left - step - wide / 2 : box.left + box.width + step + wide / 2, y), 'center', 'center')
    const like = wires().find((w) => w.connector!.from.id === parent.id)
    const wire = makeWire({ id: parent.id, x: 0, y: 0 }, { id: made.id, x: 0, y: 0 }, like ? { ...like.connector, stroke: String(like.stroke), strokeWidth: like.strokeWidth } : { route: 'curved', end: 'none', stroke: '#7100d6', strokeWidth: 3 })
    prepareObject(wire)
    this.canvas.add(made)
    this.canvas.insertAt(0, wire)
    routeAll(this.canvas.getObjects())
    this.canvas.setActiveObject(made)
    this.reveal(made)
    this.commit()
    made.enterEditing()
  }

  /** Scrolls just enough to bring an element into view. */
  private reveal(o: FabricObject): void {
    const r = o.getBoundingRect(), v = this.canvas.viewportTransform, m = 40
    const l = r.left * v[0] + v[4], t = r.top * v[3] + v[5], w = r.width * v[0], h = r.height * v[3]
    const dx = l < m ? m - l : l + w > this.canvas.width - m ? this.canvas.width - m - l - w : 0
    const dy = t < m ? m - t : t + h > this.canvas.height - m ? this.canvas.height - m - t - h : 0
    if (dx || dy) this.pan(dx, dy)
    else this.canvas.requestRenderAll()
  }

  /** Charts that come from a spreadsheet are drawn again when its numbers changed. `asked` also says so when nothing did. */
  async relink(asked = false): Promise<void> {
    this.commitText()
    const { hasLinks, relink } = await import('@/features/sheets/links')
    for (let go = 0; go < 3; go++) {
      const { pages, pageId } = store.getState()
      if (this.disposed || !hasLinks(pages)) return
      const got = await relink(pages).catch(() => null)
      if (this.disposed) return
      if (!got) { if (asked) toast('The spreadsheet could not be read. Try again.', 'error'); return }
      this.commitText()
      // Something else was edited meanwhile, so it starts from that.
      if (store.getState().pages !== pages) continue
      if (got.changed) { this.setPages(got.pages, pageId); toast(got.changed === 1 ? 'One chart now shows the latest numbers' : `${got.changed} charts now show the latest numbers`, 'success') }
      else if (asked) toast(got.gone ? 'The chart was deleted from its spreadsheet, or you cannot open that spreadsheet. The numbers here stay as they are.' : 'This chart already shows the latest numbers')
      return
    }
  }

  async setChart(spec: ChartSpec): Promise<void> {
    const old = this.canvas.getActiveObject() as CObject | undefined
    if (!old || kindOf(old) !== 'chart') return
    const next = (await chartObject(spec)) as CObject
    const c = old.getRelativeCenterPoint()
    this.motion.poser.release([old])
    next.set({ id: old.id, name: old.name, animation: old.animation, exit: old.exit, loop: old.loop, keys: old.keys, act: old.act, startHidden: old.startHidden, scaleX: old.scaleX, scaleY: old.scaleY, angle: old.angle, opacity: old.opacity })
    next.setPositionByOrigin(c, 'center', 'center')
    if (this.swap(old, next)) this.commitSoon()
  }

  async addBlock(spec: BlockSpec, at?: Point): Promise<void> {
    await prepareBlock(spec)
    if (!this.disposed) this.add(drawBlock(spec), at)
  }

  async setBlock(id: string, patch: Partial<BlockSpec>): Promise<void> {
    const merged = (now: BlockSpec) => ({ ...now, ...patch }) as BlockSpec, stored = () => store.getState().pages.flatMap((p) => p.objects).find((o) => o.id === id)
    const first = this.find(id)?.block ?? (stored()?.block as BlockSpec | undefined)
    if (!first) return
    await prepareBlock(merged(first))
    if (this.disposed) return
    // Another change may have come in between, so this one is laid over what is there now.
    const old = this.find(id)
    if (old?.block) { this.redrawBlock(old, merged(old.block)); return this.commitSoon() }
    const json = stored(), [o] = json?.block ? (await reviveObjects([json])) as CObject[] : []
    if (this.disposed || !o?.block) return
    const next = this.redrawn(o, merged(o.block)), made = this.serializeOne(next)
    this.patchStored(id, () => made)
  }

  /** A block is drawn again for its new size, so its words keep their shape. */
  private redrawBlock(old: CObject, spec: BlockSpec): void { this.swap(old, this.redrawn(old, spec)) }
  private redrawn(old: CObject, spec: BlockSpec): CObject {
    const next = drawBlock(spec), c = old.getRelativeCenterPoint()
    next.set({ id: old.id, name: old.name === old.block?.title ? spec.title : old.name, animation: old.animation, exit: old.exit, loop: old.loop, keys: old.keys, act: old.act, startHidden: old.startHidden, angle: old.angle, opacity: old.opacity })
    // Words that need more room than asked push the lower edge down; the upper one stays where it is.
    const more = (next.height - spec.h) / 2, a = util.degreesToRadians(old.angle)
    next.setPositionByOrigin(new Point(c.x - Math.sin(a) * more, c.y + Math.cos(a) * more), 'center', 'center')
    return next
  }

  setAnimation(animation: ElementAnimation | null): void {
    this.targets().forEach((o, i) => { o.animation = animation && animation.effect !== 'none' ? { ...animation, delay: animation.delay + i * 0.12 } : undefined })
    this.motion.poser.pose()
    this.touch()
  }

  /** Staggers one entrance over the page, top to bottom. */
  animatePage(effect: ElementAnimation['effect']): void {
    this.motion.reset()
    const list = (this.canvas.getObjects() as CObject[]).filter((o) => effect === 'none' || o.getScaledWidth() < store.getState().width * 0.95)
    list.sort((a, b) => a.getBoundingRect().top - b.getBoundingRect().top).forEach((o, i) => {
      o.animation = effect === 'none' ? undefined : { effect, delay: Math.round(Math.min(i * 0.12, 1.4) * 100) / 100, duration: 0.6 }
    })
    this.refresh()
    this.commit()
  }

  /** Runs visible changes across every object, for palette swaps and design fixes. */
  editAll(fn: (o: CObject) => void): void {
    this.motion.reset()
    this.canvas.discardActiveObject()
    walk(this.canvas.getObjects(), (o) => { fn(o); o.set('dirty', true); if (o instanceof Textbox) o.initDimensions(); o.setCoords() })
    this.canvas.requestRenderAll()
    this.commit()
  }

  /** Shows the selected elements only where the element under them is, or whole again. */
  toggleClip(): void {
    const list = this.targets(), on = !list.every((o) => o.clipTo)
    list.forEach((o) => o.set({ clipTo: on || undefined } as Partial<CObject>))
    if (on && !list.some((o) => baseOf(o))) { list.forEach((o) => o.set({ clipTo: undefined } as Partial<CObject>)); return toast('There is no element under this one to clip it to') }
    this.touch()
    this.commit()
  }

  toggleLock(): void {
    const list = this.targets()
    const locked = !list.every((o) => o.locked)
    const ids = list.map((o) => o.id!)
    this.canvas.discardActiveObject()
    list.forEach((o) => { o.locked = locked; prepareObject(o) })
    this.select(ids)
    this.commit()
  }

  group(): void {
    const active = this.canvas.getActiveObject()
    if (!(active instanceof ActiveSelection)) return
    const all = this.canvas.getObjects()
    const items = active.getObjects().slice().sort((a, b) => all.indexOf(a) - all.indexOf(b))
    const top = all.indexOf(items[items.length - 1]) - items.length + 1
    this.motion.poser.release(items)
    this.canvas.discardActiveObject()
    this.canvas.remove(...items)
    const g = new Group(items, { kind: 'group' } as object)
    prepareObject(g)
    this.canvas.insertAt(top, g)
    this.canvas.setActiveObject(g)
    this.canvas.requestRenderAll()
    this.commit()
  }

  ungroup(): void {
    const g = this.canvas.getActiveObject()
    if (!(g instanceof Group) || g instanceof ActiveSelection) return
    const home = this.stack(g), parent = g.parent
    const i = home.getObjects().indexOf(g)
    this.motion.poser.release([g])
    this.canvas.discardActiveObject()
    home.remove(g)
    const items = g.removeAll()
    home.insertAt(i, ...items)
    ensureIds(items)
    items.forEach((o) => prepareObject(o))
    this.settle(parent)
    this.select(items.map((o) => (o as CObject).id!))
    this.commit()
  }

  arrange(dir: 'front' | 'back' | 'forward' | 'backward'): void {
    const first = this.targets()[0]
    if (!first) return
    const home = this.stack(first), all = home.getObjects()
    const list = this.targets().filter((o) => all.includes(o)).sort((a, b) => all.indexOf(a) - all.indexOf(b))
    if (dir === 'front') list.forEach((o) => home.bringObjectToFront(o))
    if (dir === 'back') list.reverse().forEach((o) => home.sendObjectToBack(o))
    if (dir === 'forward') list.reverse().forEach((o) => home.bringObjectForward(o))
    if (dir === 'backward') list.forEach((o) => home.sendObjectBackwards(o))
    this.settle(first.parent)
    this.canvas.requestRenderAll()
    this.commit()
  }

  /** One object aligns to the page; several align to each other. */
  align(to: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'): void {
    const list = this.targets().filter((o) => !o.locked)
    const ids = list.map((o) => o.id!)
    const { width, height } = store.getState()
    this.canvas.discardActiveObject()
    const rects = list.map((o) => { o.setCoords(); return o.getBoundingRect() })
    const many = list.length > 1
    const l = many ? Math.min(...rects.map((r) => r.left)) : 0, t = many ? Math.min(...rects.map((r) => r.top)) : 0
    const r = many ? Math.max(...rects.map((x) => x.left + x.width)) : width, b = many ? Math.max(...rects.map((x) => x.top + x.height)) : height
    list.forEach((o, i) => {
      const box = rects[i]
      const x = { left: l, center: (l + r - box.width) / 2, right: r - box.width }[to as 'left']
      const y = { top: t, middle: (t + b - box.height) / 2, bottom: b - box.height }[to as 'top']
      shift(o, x === undefined ? 0 : x - box.left, y === undefined ? 0 : y - box.top)
      o.setCoords()
      this.settle(o.parent)
    })
    this.select(ids)
    this.commit()
  }

  distribute(axis: 'x' | 'y'): void {
    const list = this.targets()
    if (list.length < 3) return
    const ids = list.map((o) => o.id!)
    this.canvas.discardActiveObject()
    const items = list.map((o) => { o.setCoords(); return { o, r: o.getBoundingRect() } })
    const start = axis === 'x' ? 'left' : 'top', size = axis === 'x' ? 'width' : 'height'
    items.sort((a, b) => a.r[start] - b.r[start])
    const last = items[items.length - 1].r
    const gap = (last[start] + last[size] - items[0].r[start] - items.reduce((s, i) => s + i.r[size], 0)) / (items.length - 1)
    let at = items[0].r[start]
    for (const { o, r } of items) { o.set(start, o[start] + at - r[start]); o.setCoords(); at += r[size] + gap }
    this.select(ids)
    this.commit()
  }

  remove(): void {
    const list = this.targets()
    if (!list.length) return
    if (list.some((o) => o.locked)) return toast('Unlock this element before deleting it')
    this.canvas.discardActiveObject()
    for (const o of list) this.take(o)
    this.canvas.requestRenderAll()
    this.commit()
  }

  /* Clipboard */

  serializeActive(): SerializedObject[] {
    const list = this.targets()
    return this.motion.poser.atRest(() => this.serializeList(list))
  }

  private serializeList(list: CObject[]): SerializedObject[] {
    if (list[0]?.parent) return list.map((o) => this.serializeFree(o))
    const chosen = new Set<FabricObject>(list)
    return this.canvas.getObjects().filter((o) => chosen.has(o)).map((o) => this.serializeOne(o))
  }

  /** A part of a group as it would be on its own, in page coordinates. */
  private serializeFree(o: FabricObject): SerializedObject {
    const saved = util.saveObjectTransform(o), { group } = o
    const matrix = o.calcTransformMatrix()
    o.group = undefined
    try {
      util.applyTransformToObject(o, matrix)
      return this.serializeOne(o)
    } finally {
      o.group = group
      o.set(saved)
      o.setCoords()
    }
  }

  copy(): string | null {
    const list = this.serializeActive()
    if (!list.length) return null
    this.clip = list
    this.pasteCount = 0
    return CLIP_MARK + JSON.stringify(list)
  }

  async paste(text?: string): Promise<boolean> {
    if (text?.startsWith(CLIP_MARK)) {
      try { this.clip = JSON.parse(text.slice(CLIP_MARK.length)) } catch { return false }
    } else if (text) return false
    if (!this.clip.length) return false
    const step = ++this.pasteCount * store.getState().width * 0.02
    await this.addSerialized(this.clip.map((o) => ({ ...o, left: Number(o.left) + step, top: Number(o.top) + step })))
    return true
  }

  async duplicate(): Promise<void> {
    const step = store.getState().width * 0.02
    const list = this.serializeActive()
    if (!list.length) return
    const source = this.targets()[0]
    const ids = await this.addSerialized(list.map((o) => ({ ...o, left: Number(o.left) + step, top: Number(o.top) + step })), undefined, !source.parent)
    // A copy of something inside a group stays in that group.
    if (source.parent && ids.length) this.moveLayers(ids, source.id!, 'above')
  }

  /* Tools */

  setTool(tool: Tool): void {
    const { brush, inspector } = store.getState(), locked = !!currentPage()?.locked
    if (locked && tool !== 'select' && tool !== 'hand') {
      if (store.getState().tool !== tool) this.heldFast()
      tool = 'select'
    }
    store.setState({ tool, ...(inspector === 'background' && tool !== 'background' ? { inspector: null } : {}) })
    const draws = tool === 'pen' || tool === 'brush' || tool === 'marker'
    this.canvas.isDrawingMode = draws
    this.canvas.selection = tool === 'select' && !locked
    this.canvas.skipTargetFind = tool !== 'select' || locked
    this.canvas.defaultCursor = tool === 'hand' ? 'grab' : tool === 'select' ? 'default' : tool === 'background' ? 'move' : 'crosshair'
    if (tool !== 'select' || locked) this.canvas.discardActiveObject()
    this.canvas.hot = null
    if (draws) {
      const b = new PencilBrush(this.canvas)
      const width = tool === 'pen' ? brush.size : tool === 'brush' ? brush.size * 2.2 : brush.size * 4
      b.width = (width * store.getState().width) / 1000
      b.color = withAlpha(brush.color, tool === 'marker' ? brush.opacity * 0.45 : brush.opacity)
      b.decimate = 2 / this.canvas.getZoom()
      b.strokeLineCap = tool === 'marker' ? 'square' : 'round'
      this.canvas.freeDrawingBrush = b
      this.canvas.freeDrawingCursor = 'crosshair'
    }
    this.canvas.requestRenderAll()
  }

  setBrush(patch: Partial<ReturnType<typeof store.getState>['brush']>): void {
    store.setState((s) => ({ brush: { ...s.brush, ...patch } }))
    this.setTool(store.getState().tool)
  }

  /** Opens the background panel. Until it closes, nothing on the page can be picked by accident. */
  editBackground(): void {
    if (this.heldFast()) return
    this.setTool('background')
    store.setState({ inspector: 'background' })
  }

  /* Events */

  private bindCanvas(): void {
    const c = this.canvas
    c.on('selection:created', this.refresh)
    c.on('selection:updated', this.refresh)
    c.on('selection:cleared', this.refresh)
    c.on('object:rotating', () => { this.refresh(); routeAll(c.getObjects()) })

    // Holding Ctrl or Command places things freely.
    const snapping = (target: FabricObject, e: TPointerEvent) => {
      const { snap, grid, gridSize } = store.getState()
      c.guides = []
      if (target.group || !(snap || grid) || e.ctrlKey || e.metaKey) return null
      this.lines ??= collectLines(c, target)
      return { lines: this.lines, options: { guides: snap, grid: grid ? gridSize : 0 } }
    }
    c.on('object:moving', ({ target, e }) => {
      const s = snapping(target, e)
      if (s) c.guides = snapMove(c, target, s.lines, s.options)
      routeAll(c.getObjects())
      this.refresh()
    })
    for (const event of ['object:scaling', 'object:resizing'] as const) {
      c.on(event, ({ target, e, transform }) => {
        const s = snapping(target, e)
        // Alt resizes from the centre, where both edges move at once.
        if (s && transform && !e.altKey) c.guides = snapResize(c, target, transform.corner, s.lines, s.options)
        routeAll(c.getObjects())
        this.refresh()
      })
    }
    c.on('mouse:up', () => {
      this.lines = null
      if (c.hot) { c.hot = null; c.requestRenderAll() }
      if (c.guides.length) { c.guides = []; c.requestRenderAll() }
    })
    c.on('object:modified', ({ target, e, transform }) => {
      // Dropped on another page: it goes to live there.
      const p = e && transform?.action === 'drag' && !target.group && !(target as CObject).cell ? c.getViewportPoint(e) : null
      const to = p && this.pageView.at(p.x, p.y)
      if (to && to.id !== store.getState().pageId && !store.getState().pages.some((x) => x.id === to.id && x.collage)) return queueMicrotask(() => { if (!this.disposed) this.sendToPage(to.id) })
      if (target instanceof ActiveSelection) {
        // Fabric is still finishing the drag here, and the selection has to be rebuilt.
        if (target.scaleX !== 1 || target.scaleY !== 1 || target.getObjects().some((o) => (o as CObject).connector)) return queueMicrotask(() => { if (!this.disposed) { this.bakeSelection(target); this.commit() } })
      } else {
        if ((target as CObject).block && (target.scaleX !== 1 || target.scaleY !== 1)) return queueMicrotask(() => { if (!this.disposed) { this.bake(target as CObject); this.commit() } })
        this.bake(target as CObject)
        if ((target as CObject).cell) this.dropCell(target as CObject)
        this.settle(target.parent)
      }
      this.commit()
    })

    const straighten = (t: TextboxC) => {
      if (!t.curve) return
      const centre = t.getRelativeCenterPoint()
      t.initDimensions()
      t.setPositionByOrigin(centre, 'center', 'center')
      t.setCoords()
      c.requestRenderAll()
    }
    c.on('text:editing:entered', ({ target }) => { store.setState({ editingText: true }); straighten(target as TextboxC) })
    c.on('text:editing:exited', ({ target }) => {
      store.setState({ editingText: false })
      const t = target as TextboxC
      if (t.list) t.set({ text: applyList(t.text, t.list) })
      straighten(t)
      if (!t.text.trim() && !t.card) { c.discardActiveObject(); this.take(t) }
      else this.settle(t.parent)
      this.commit()
    })
    c.on('text:selection:changed', this.refresh)
    c.on('text:changed', ({ target }) => {
      const t = target as TextboxC
      const caret = t.selectionStart
      if (t.list && t.text[caret - 1] === '\n' && !/^(?:•|\d+\.)/.test(t.text.slice(caret))) {
        const mark = nextListMark(t.text, caret, t.list)
        t.insertChars(mark, undefined, caret)
        t.selectionStart = t.selectionEnd = caret + mark.length
        if (t.hiddenTextarea) { t.hiddenTextarea.value = t.text; t.hiddenTextarea.selectionStart = t.hiddenTextarea.selectionEnd = t.selectionStart }
      }
      this.refresh()
      if (t.card) routeAll(c.getObjects())
      // Curved text is straight while it is typed, so it is recorded once it bends again.
      if (!t.curve) this.commitSoon()
    })

    c.on('path:created', ({ path }) => {
      prepareObject(Object.assign(path, { kind: 'drawing' as const, id: uid() }))
      this.commit()
    })

    c.on('mouse:dblclick', ({ target, e }) => {
      if (!target || (target as CObject).locked) return
      const kind = kindOf(target)
      if (kind === 'image') store.setState({ dialog: 'crop' })
      else if (kind === 'chart') store.setState({ inspector: 'chart' })
      else if (kind === 'block') store.setState({ inspector: 'interact' })
      else if (kind === 'group' && target instanceof Group) this.enterGroup(target, e)
    })

    c.on('contextmenu', ({ target, e }) => {
      if (target && !c.getActiveObjects().includes(target) && target !== c.getActiveObject()) c.setActiveObject(target)
      const m = e as MouseEvent
      store.setState({ menuAt: { x: m.clientX, y: m.clientY } })
    })

    this.bindPointerTools()
  }

  /** Picks the piece of a group under the pointer. */
  private enterGroup(g: Group, e: TPointerEvent): void {
    const p = this.canvas.getScenePoint(e)
    const hit = g.getObjects().findLast((o) => { o.setCoords(); return o.visible && o.containsPoint(p) }) as CObject | undefined
    if (!hit) return
    hit.id ??= uid()
    this.openGroups(hit)
    this.canvas.setActiveObject(hit)
    this.canvas.requestRenderAll()
  }

  /** Folds the scale of a multiple selection into its members, so text and corners stay true to size. */
  private bakeSelection(active: ActiveSelection): void {
    if (this.canvas.getActiveObject() !== active) return
    const items = active.getObjects() as CObject[]
    this.canvas.discardActiveObject()
    items.forEach((o) => { if (Math.abs(o.skewX) < 0.01 && Math.abs(o.skewY) < 0.01) this.bake(o); o.setCoords() })
    this.select(items.map((o) => o.id!))
  }

  /** A posed element keeps its scale, which the poser reads as a keyframe or folds in at rest. */
  private bake(o: CObject): void {
    if (this.motion.poser.has(o)) return
    if (!o.block) return bake(o)
    if (o.scaleX !== 1 || o.scaleY !== 1) this.redrawBlock(o, { ...o.block, w: Math.round(o.block.w * o.scaleX), h: Math.round(o.block.h * o.scaleY) })
  }

  private bindPointerTools(): void {
    const c = this.canvas
    let mode: 'pan' | 'line' | 'connector' | 'shape' | 'erase' | 'background' | null = null
    let from = new Point(0, 0)
    let last = { x: 0, y: 0 }
    let made: (FabricObject & CObject) | null = null
    let erased = false
    let picture: { bg: Extract<Background, { type: 'image' }>; w: number; h: number } | null = null

    const eraseAt = (e: TPointerEvent) => {
      const p = c.getScenePoint(e), v = c.getViewportPoint(e)
      for (const o of c.getObjects().slice().reverse()) {
        if (kindOf(o) !== 'drawing' || (o as CObject).locked || !o.visible) continue
        if (o.containsPoint(p) && !c.isTargetTransparent(o, v.x, v.y)) { c.remove(o); erased = true }
      }
    }
    /** Previews are left out of saves until the pointer is released. */
    const start = (o: CObject) => {
      made = o
      o.set({ visible: false, excludeFromExport: true })
      c.add(o)
    }

    c.on('mouse:down', ({ e }) => {
      const m = e as MouseEvent
      const { tool, brush, width: pageWidth } = store.getState()
      if (store.getState().playing) this.motion.pause()
      const color = withAlpha(brush.color, brush.opacity), weight = (brush.size * pageWidth) / 1000
      from = c.getScenePoint(e)
      if (m.button === 1 || this.space || tool === 'hand') {
        mode = 'pan'
        last = { x: m.clientX, y: m.clientY }
        c.setCursor('grabbing')
      } else if (m.button) return
      else if (tool === 'eraser') {
        mode = 'erase'
        eraseAt(e)
      } else if (tool === 'line' || tool === 'arrow') {
        mode = 'line'
        const line: LineSpec = { length: 1, start: 'none', end: tool === 'arrow' ? 'arrow' : 'none' }
        start(Object.assign(new Path('M0 0L1 0', { stroke: color, strokeWidth: weight, strokeUniform: true, fill: '', strokeLineCap: 'round', strokeLineJoin: 'round' }), { kind: 'line' as const, line }))
      } else if (tool === 'connector') {
        mode = 'connector'
        const hit = targetAt(c, from)
        start(makeWire({ ...(hit?.id ? { id: hit.id } : {}), x: from.x, y: from.y }, { x: from.x, y: from.y }))
      } else if (tool === 'shape') {
        mode = 'shape'
        const def = SHAPES.find((s) => s.id === brush.shape) ?? SHAPES[0]
        const paint: Partial<RectProps> = brush.filled ? { fill: color, strokeWidth: 0 } : { fill: 'rgba(0,0,0,0)', stroke: color, strokeWidth: weight, strokeUniform: true, strokeLineJoin: 'round' as const }
        const o = def.id === 'square' || def.id === 'rounded' ? new Rect({ width: 1, height: 1, ...paint }) : new Path(def.path, paint)
        start(Object.assign(o, { kind: 'shape' as const, name: def.name }))
      } else if (tool === 'background') {
        const bg = currentPage()?.background
        if (bg?.type !== 'image') return
        void getAsset(bg.assetId).then((a) => { if (a?.width && a.height) picture = { bg, w: a.width, h: a.height } })
        mode = 'background'
      }
    })
    c.on('mouse:move', ({ e }) => {
      const m = e as MouseEvent
      if (store.getState().tool === 'connector' && mode !== 'pan') {
        const p = c.getScenePoint(e), hit = targetAt(c, p, made ?? undefined), wire = mode === 'connector' ? made : null
        const own = !!hit?.id && hit.id === wire?.connector?.from.id
        highlight(c, own ? undefined : hit)
        if (wire?.connector) {
          wire.connector = { ...wire.connector, to: hit?.id && !own ? { id: hit.id, x: p.x, y: p.y } : { x: p.x, y: p.y } }
          wire.set({ visible: Math.hypot(p.x - from.x, p.y - from.y) * c.getZoom() > 8 && !own })
          routeAll(c.getObjects())
        }
        c.requestRenderAll()
      }
      if (mode === 'pan') {
        this.pan(m.clientX - last.x, m.clientY - last.y, true)
        last = { x: m.clientX, y: m.clientY }
      } else if (mode === 'erase') eraseAt(e)
      else if (mode === 'background' && picture) {
        const p = c.getScenePoint(e)
        const { width, height } = store.getState()
        void this.setBackground({ ...picture.bg, ...dragCrop(picture.w, picture.h, width, height, picture.bg, p.x - from.x, p.y - from.y) })
      } else if (mode === 'line' && made) {
        const p = c.getScenePoint(e)
        let angle = (Math.atan2(p.y - from.y, p.x - from.x) * 180) / Math.PI
        if (m.shiftKey) angle = Math.round(angle / 45) * 45
        const length = Math.max(1, Math.hypot(p.x - from.x, p.y - from.y))
        const a = (angle * Math.PI) / 180
        rebuildLine(made, { ...made.line!, length })
        made.set({ visible: true, angle })
        // The line's own middle, which arrow heads do not move.
        const middle = new Point(from.x + (Math.cos(a) * length) / 2, from.y + (Math.sin(a) * length) / 2)
        made.setPositionByOrigin(middle, 'center', 'center')
        c.requestRenderAll()
      } else if (mode === 'shape' && made) {
        const p = c.getScenePoint(e)
        let w = Math.abs(p.x - from.x), h = Math.abs(p.y - from.y)
        if (m.shiftKey) w = h = Math.max(w, h)
        if (w < 1 || h < 1) return
        if (made instanceof Rect) made.set({ width: w, height: h, rx: store.getState().brush.shape === 'rounded' ? Math.min(w, h) * 0.14 : 0, ry: store.getState().brush.shape === 'rounded' ? Math.min(w, h) * 0.14 : 0 })
        else made.set({ scaleX: w / made.width, scaleY: h / made.height })
        made.set({ visible: true })
        made.setPositionByOrigin(new Point(from.x + ((p.x < from.x ? -1 : 1) * w) / 2, from.y + ((p.y < from.y ? -1 : 1) * h) / 2), 'center', 'center')
        c.requestRenderAll()
      }
    })
    c.on('mouse:up', () => {
      if (made) {
        const o: CObject = made
        made = null
        if (o.visible) {
          o.excludeFromExport = false
          prepareObject(o)
          o.setCoords()
          // A connector is usually followed by typing or moving, so the pointer goes back to selecting.
          if (o.connector) { this.setTool('select'); c.setActiveObject(o) }
          this.commit()
        } else c.remove(o)
      }
      if (mode === 'erase' && erased) { erased = false; this.commit() }
      if (mode === 'pan') c.setCursor(c.defaultCursor)
      picture = null
      mode = null
    })
  }

  private bindDom(): void {
    const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void) => {
      addEventListener(type, fn)
      this.cleanups.push(() => removeEventListener(type, fn))
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        const r = this.host.getBoundingClientRect()
        this.zoomTo(this.canvas.getZoom() * 0.998 ** clamp(e.deltaY, -120, 120), new Point(e.clientX - r.left, e.clientY - r.top))
      } else if (e.shiftKey && !e.deltaX) this.pan(-e.deltaY, 0)
      else this.pan(-e.deltaX, -e.deltaY)
    }
    this.host.addEventListener('wheel', wheel, { passive: false })
    this.cleanups.push(() => this.host.removeEventListener('wheel', wheel))
    this.bindPages()
    this.bindTouch()
    this.cleanups.push(store.subscribe((s, was) => { if (s.designId === this.designId && s.view === was.view && (s.pages !== was.pages || s.base !== was.base)) this.pageView.changed() }))
    on('keyup', (e) => { if (e.code === 'Space') this.holdSpace(false) })
    on('blur', () => this.holdSpace(false))
    on('pagehide', () => this.leave())
    const full = () => { if (!document.fullscreenElement && store.getState().fullscreen) this.leaveFullscreen() }
    document.addEventListener('fullscreenchange', full)
    this.cleanups.push(() => document.removeEventListener('fullscreenchange', full))
    // The background tool and its panel open and close together.
    this.cleanups.push(store.subscribe((s, was) => { if (was.inspector === 'background' && s.inspector !== 'background' && s.tool === 'background') this.setTool('select') }))
    const hidden = () => { if (document.visibilityState === 'hidden') { this.commitSoon.flush(); this.saveSoon.flush() } }
    document.addEventListener('visibilitychange', hidden)
    this.cleanups.push(() => document.removeEventListener('visibilitychange', hidden))
  }

  /** A press on another page makes that page live and then counts there, as if it had been live all along. */
  private bindPages(): void {
    const down = (e: MouseEvent) => {
      this.pageView.stop()
      const c = this.canvas, el = c.upperCanvasEl
      if (c.infinite || e.target !== el) return
      this.pressed = true
      const { tool, pageId } = store.getState(), v = c.getViewportPoint(e), hit = this.pageView.at(v.x, v.y)
      if (!e.isTrusted || e.button === 1 || this.space || tool === 'hand' || !hit || hit.id === pageId) return
      // The handles of what is selected can reach over the next page.
      if (c.getActiveObject()?.findControl(v)) return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      const init: MouseEventInit = { clientX: e.clientX, clientY: e.clientY, button: e.button, buttons: e.buttons, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, detail: e.detail, bubbles: true, cancelable: true }
      let up: MouseEvent | null = null
      const lift = (m: MouseEvent) => { up = m }
      addEventListener('mouseup', lift, { once: true, capture: true })
      void this.goToPage(hit.id, false).then(() => {
        removeEventListener('mouseup', lift, { capture: true })
        if (this.disposed || store.getState().pageId !== hit.id) return
        el.dispatchEvent(new MouseEvent('mousedown', init))
        if (up) el.ownerDocument.dispatchEvent(new MouseEvent('mouseup', { ...init, clientX: up.clientX, clientY: up.clientY, buttons: 0 }))
        if (e.button === 2) el.dispatchEvent(new MouseEvent('contextmenu', init))
      })
    }
    // The menu of the page that is coming opens once it is there.
    const menu = (e: MouseEvent) => {
      if (!e.isTrusted || this.canvas.infinite || e.target !== this.canvas.upperCanvasEl) return
      const v = this.canvas.getViewportPoint(e), hit = this.pageView.at(v.x, v.y)
      if ((hit && hit.id !== store.getState().pageId) || this.loading) { e.preventDefault(); e.stopImmediatePropagation() }
    }
    const up = () => { this.pressed = false }
    this.host.addEventListener('mousedown', down, true)
    this.host.addEventListener('contextmenu', menu, true)
    addEventListener('mouseup', up, true)
    this.cleanups.push(() => { this.host.removeEventListener('mousedown', down, true); this.host.removeEventListener('contextmenu', menu, true); removeEventListener('mouseup', up, true) })
  }

  /** On a touch screen, one finger beside the elements scrolls, and two fingers move and zoom. */
  private bindTouch(): void {
    const c = this.canvas, el = c.upperCanvasEl
    let mode: 'scroll' | 'pinch' | null = null, last = { x: 0, y: 0, gap: 0 }, moved = false
    const read = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1] ?? e.touches[0]]
      return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }
    }
    const start = (e: TouchEvent) => {
      if (e.target !== el) return
      this.pageView.stop()
      const two = e.touches.length === 2
      if (!two && (e.touches.length > 1 || store.getState().tool !== 'select')) { mode = null; return }
      if (!two) {
        const r = el.getBoundingClientRect(), t = e.touches[0], v = new Point(t.clientX - r.left, t.clientY - r.top), p = this.scenePointFrom(t.clientX, t.clientY)
        const other = this.pageView.at(v.x, v.y), here = !other || other.id === store.getState().pageId
        if (here && (c.getActiveObject()?.findControl(v, true) || c.getActiveObject()?.containsPoint(p) || (!currentPage()?.locked && c.getObjects().some((o) => o.visible && !(o as CObject).locked && o.containsPoint(p))))) { mode = null; return }
      }
      mode = two ? 'pinch' : 'scroll'
      moved = false
      last = read(e)
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const move = (e: TouchEvent) => {
      if (!mode || !e.touches.length || (mode === 'pinch' && e.touches.length < 2)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const now = read(e)
      if (!moved && Math.hypot(now.x - last.x, now.y - last.y) < 6 && Math.abs(now.gap - last.gap) < 6) return
      moved = true
      this.pan(now.x - last.x, now.y - last.y)
      if (mode === 'pinch' && last.gap > 0) { const r = el.getBoundingClientRect(); this.zoomTo(c.getZoom() * (now.gap / last.gap), new Point(now.x - r.left, now.y - r.top)) }
      last = now
    }
    const end = (e: TouchEvent) => {
      if (!mode) return
      e.stopImmediatePropagation()
      if (e.touches.length) { mode = null; return }
      // A tap beside the elements lets go of them, and turns to the page that was tapped.
      if (mode === 'scroll' && !moved) { this.deselect(); void this.pageAt(last.x, last.y) }
      mode = null
    }
    const opts = { capture: true, passive: false }
    this.host.addEventListener('touchstart', start, opts)
    addEventListener('touchmove', move, opts)
    addEventListener('touchend', end, opts)
    addEventListener('touchcancel', end, opts)
    this.cleanups.push(() => { this.host.removeEventListener('touchstart', start, opts); removeEventListener('touchmove', move, opts); removeEventListener('touchend', end, opts); removeEventListener('touchcancel', end, opts) })
  }

  holdSpace(down: boolean): void {
    if (this.space === down) return
    this.space = down
    const idle = !down && store.getState().tool === 'select'
    this.canvas.skipTargetFind = !idle
    this.canvas.selection = idle
    this.canvas.setCursor(down ? 'grab' : 'default')
    this.canvas.defaultCursor = down ? 'grab' : 'default'
    if (!down) this.setTool(store.getState().tool)
  }
}

/* Helpers */

/** A copy can be changed at once, and a page nobody has named gets the next number. */
const copyOfPage = (p: PageDoc, n: number): PageDoc => ({ ...structuredClone(p), id: uid(), locked: undefined, name: pageTitle(p) ? `${p.name} copy` : `Page ${n}` })

const blankCanvas = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) })

const isText = (o: CObject): o is CObject & TextboxC => o instanceof Textbox

const isVisible = (c: string): boolean => (parseColor(c)?.a ?? 0) > 0

/** Copies with their own ids. Connectors between copied elements hold on to the copies. */
function freshSet(list: SerializedObject[]): SerializedObject[] {
  const ids = new Map<string, string>()
  const made = list.map((o) => { const next = freshIds(o); if (o.id) ids.set(o.id, next.id!); return next })
  const follow = <T extends { id?: string }>(end: T): T => (end.id && ids.has(end.id) ? { ...end, id: ids.get(end.id) } : end)
  return relinkObjects(made, ids).map((o) => {
    const c = o.connector as ConnectorSpec | undefined
    if (c) return { ...o, connector: { ...c, from: follow(c.from), to: follow(c.to) } }
    return o.type === 'Link' ? { ...o, from: ids.get(String(o.from)) ?? o.from, to: ids.get(String(o.to)) ?? o.to } : o
  })
}

const freshIds = (o: SerializedObject): SerializedObject => ({ ...o, id: uid(), locked: undefined, cell: undefined, ...(o.objects ? { objects: o.objects.map(renewInner) } : {}) })
const renewInner = (o: SerializedObject): SerializedObject => ({ ...o, ...(o.id ? { id: uid() } : {}), ...(o.objects ? { objects: o.objects.map(renewInner) } : {}) })

/** Gives every layer its own id, for groups made or copied before their contents were listed. */
function ensureIds(list: FabricObject[], seen = new Set<string>()): void {
  for (const o of list as CObject[]) {
    if (!o.id || seen.has(o.id)) o.id = uid()
    seen.add(o.id)
    if (o instanceof Group && kindOf(o) === 'group') ensureIds(o.getObjects(), seen)
  }
}

/** The scale an object gets from the groups around it. */
function outerScale(o: FabricObject): { x: number; y: number } {
  if (!o.group) return { x: 1, y: 1 }
  const s = o.getObjectScaling()
  return { x: Math.abs(s.x / o.scaleX) || 1, y: Math.abs(s.y / o.scaleY) || 1 }
}

/** Moves by a distance on the page, whatever groups the object is in. */
function shift(o: FabricObject, dx: number, dy: number): void {
  if (!o.group) return void o.set({ left: o.left + dx, top: o.top + dy })
  const p = o.getXY()
  o.setXY(new Point(p.x + dx, p.y + dy))
}

const roundedClip = (width: number, height: number, r: number) => new Rect({ originX: 'center', originY: 'center', left: 0, top: 0, width, height, rx: r, ry: r, strokeWidth: 0 })

const invert = (m: number[]): [number, number, number, number, number, number] => [1 / m[0], 0, 0, 1 / m[3], -m[4] / m[0], -m[5] / m[3]]

/** What an edited photo gets behind it. */
export type PhotoBacking = { assetId: string } | { paint: Paint }

/** Draws a photo again with its settings, its filter and the part of it that can be seen. */
function applyLook(img: ImageC): void {
  const s = photoState(img), size = img.getOriginalSize(), cut = img.cut?.assetId
  if (cut && !hasCut(cut)) void loadCut(cut).then((ok) => { if (ok && img.canvas && img.cut?.assetId === cut) { applyLook(img); img.set('dirty', true); img.canvas.requestRenderAll() } })
  img.filters = filtersFor(combined(s.adjust, s.look, s.amount), size, { x: img.cropX / size.width, y: img.cropY / size.height, w: img.width / size.width, h: img.height / size.height }, cut)
  img.applyFilters()
}

function updateMask(img: ImageC): void {
  // Dark corners and colour blends follow the part that can be seen, so a new crop needs them drawn again.
  if (img.adjust) { const s = photoState(img); if (framed(combined(s.adjust, s.look, s.amount))) applyLook(img) }
  // Rounded corners are a clip without a mask name; they are cut again for the new size.
  const round = img.clipPath instanceof Rect ? img.clipPath.rx : 0
  img.clipPath = img.maskShape ? maskPath(shapePath(img.maskShape), img.width, img.height) : round ? roundedClip(img.width, img.height, round) : undefined
}

function rebuildLine(o: CObject, line: LineSpec): void {
  const c = o.getRelativeCenterPoint()
  const next = new Path(linePath(line, o.strokeWidth))
  const p = o as Path & CObject
  p.set({ path: next.path, width: next.width, height: next.height, pathOffset: next.pathOffset, scaleX: 1, scaleY: 1, line } as Partial<Path & CObject>)
  p.setPositionByOrigin(c, 'center', 'center')
}

/** Folds a finished resize into real dimensions, so font sizes, corners and lines stay true. */
function bake(o: CObject): void {
  const { scaleX: sx, scaleY: sy } = o
  if (sx === 1 && sy === 1) return
  const c = o.getRelativeCenterPoint()
  if (o instanceof Textbox) {
    for (const row of Object.values(o.styles)) for (const s of Object.values(row)) if (s.fontSize) s.fontSize *= sy
    if (o.shadow) Object.assign(o.shadow, { blur: o.shadow.blur * sy, offsetX: o.shadow.offsetX * sy, offsetY: o.shadow.offsetY * sy })
    const card = (o as TextboxC).card
    if (card) o.set({ card: { ...card, pad: card.pad * sy, height: card.height * sy, ...(card.corner ? { corner: card.corner * sy } : {}), ...(card.strokeWidth ? { strokeWidth: card.strokeWidth * sy } : {}) } } as Partial<TextboxC>)
    o.set({ fontSize: Math.round(o.fontSize * sy * 100) / 100, width: o.width * sx, strokeWidth: o.strokeWidth * sy, scaleX: 1, scaleY: 1 })
    o.initDimensions()
  } else if (o instanceof Rect) o.set({ width: o.width * sx, height: o.height * sy, scaleX: 1, scaleY: 1 })
  else if (o.line) return rebuildLine(o, { ...o.line, length: o.line.length * sx })
  else return
  o.setPositionByOrigin(c, 'center', 'center')
  o.setCoords()
}

function describe(active: FabricObject, list: FabricObject[]): SelectionInfo {
  const o = active as CObject
  const first = (list[0] ?? active) as CObject
  const { animation, exit, loop, keys, card, connector, cell, chart, line, act, startHidden, block } = first
  const multi = active instanceof ActiveSelection
  const sameKind = multi && list.every((x) => kindOf(x) === kindOf(first))
  const kind = multi && !(sameKind && kindOf(first) === 'text') ? 'multi' : kindOf(first)
  const box = active.getBoundingRect()
  const outer = outerScale(active)
  const colors = new Set<string>()
  if (first instanceof Group || multi) {
    walk(multi ? list : [active], (x) => {
      for (const v of [x.fill, x.strokeWidth ? x.stroke : null]) {
        const p = typeof v === 'string' ? parseColor(v) : null
        if (p && p.a > 0 && !(x instanceof Group) && !(x instanceof FabricImage)) colors.add(toHex(p))
      }
    })
  }
  const paintFrom = kind === 'line' || kind === 'drawing' ? first.stroke : first.fill
  const p = typeof paintFrom === 'string' ? parseColor(paintFrom) : null
  const fill: Paint = paintFrom instanceof Gradient ? { type: 'gradient', ...readGradient(paintFrom as Gradient<'linear'>) } : p && p.a > 0 ? { type: 'color', color: toHex(p) } : null
  const dash = first.strokeDashArray?.length ? (first.strokeDashArray[0] < 1 ? 'dotted' : 'dashed') : 'solid'
  const info: SelectionInfo = {
    ids: list.map((x) => (x as CObject).id!), kind, name: multi ? `${list.length} elements` : objectName(o), locked: list.every((x) => (x as CObject).locked),
    left: box.left, top: box.top, width: active.getScaledWidth() * outer.x, height: active.getScaledHeight() * outer.y, angle: active.angle, opacity: first.opacity,
    flipX: active.flipX, flipY: active.flipY, fill, stroke: typeof first.stroke === 'string' && isVisible(first.stroke) ? (normalizeHex(first.stroke) ?? null) : null, strokeWidth: first.stroke ? first.strokeWidth : 0, dash,
    blend: first.globalCompositeOperation, clipped: !!(first as CObject).clipTo, radius: first instanceof Rect ? first.rx : first instanceof FabricImage ? (first.clipPath instanceof Rect ? first.clipPath.rx * first.scaleX : 0) : null,
    shadow: first.shadow ? { color: first.shadow.color, blur: first.shadow.blur, x: first.shadow.offsetX, y: first.shadow.offsetY } : null,
    colors: [...colors].slice(0, 8), canGroup: multi, canUngroup: !multi && active instanceof Group && kindOf(o) !== 'chart' && kindOf(o) !== 'frame' && kindOf(o) !== 'block',
    nested: !!active.parent, animation: animation ?? null, exit: exit ?? null, loop: loop ?? null, keys: keys ?? [], card, connector, inCell: !!cell, act: act ?? [], startHidden: !!startHidden, block,
  }
  if (first instanceof Textbox && kind === 'text') {
    const t = first as TextboxC
    const ranged = t.isEditing && t.selectionStart !== t.selectionEnd ? t.getSelectionStyles(t.selectionStart, t.selectionStart + 1, true)[0] : undefined
    const g = <K extends 'fontFamily' | 'fontSize' | 'fontWeight' | 'fontStyle' | 'underline' | 'linethrough'>(k: K) => ranged?.[k] ?? t[k]
    if (t.textEffect === 'hollow' && typeof t.stroke === 'string') info.fill = { type: 'color', color: normalizeHex(t.stroke) ?? '#16211d' }
    if (t.textEffect === 'neon' && t.shadow) info.fill = { type: 'color', color: normalizeHex(t.shadow.color) ?? '#16211d' }
    if (typeof ranged?.fill === 'string') info.fill = { type: 'color', color: normalizeHex(ranged.fill) ?? '#16211d' }
    info.text = {
      fontFamily: String(g('fontFamily')), fontSize: Number(g('fontSize')), fontWeight: Number(String(g('fontWeight')).replace('normal', '400').replace('bold', '700')),
      italic: g('fontStyle') === 'italic', underline: !!g('underline'), strike: !!g('linethrough'), align: t.textAlign, spacing: t.charSpacing, lineHeight: t.lineHeight,
      textCase: t.textCase ?? null, list: t.list ?? null, background: t.textBackgroundColor || null, effect: t.textEffect ?? 'none', paragraph: t.paragraphSpacing ?? 0, curve: t.curve ?? 0,
    }
  }
  if (first instanceof FabricImage && kind === 'image') {
    const img = first as ImageC, { adjust, look, amount } = photoState(img)
    info.image = { adjust, preset: look, amount, mask: img.maskShape ?? null, assetId: img.assetId ?? null, view: photoView(img) }
  }
  if (kind === 'chart') info.chart = chart
  if (kind === 'line') info.line = line
  return info
}

/* The open editor, for the panels and dialogs that act on it. */
let active: EditorController | null = null
export const setEditor = (c: EditorController | null): void => { active = c }
export const editor = (): EditorController => {
  if (!active) throw new Error('No design is open')
  return active
}
export const editorOrNull = (): EditorController | null => active
