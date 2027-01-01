import { Extension, type CommandProps, type Editor } from '@tiptap/core'
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView, type NodeView } from '@tiptap/pm/view'
import type { Node as PmNode } from '@tiptap/pm/model'
import { assetUrl } from '@/services/assets'
import type { DocumentSettings } from '@/types'
import { clamp } from '@/utils'
import { sheetOf } from './geometry'
import { gapElement, paginate, type Break } from './paginate'
import { Picture, cleanPicture, extensions, pictureStyle, type Variant } from './schema'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    canvioDocument: {
      setSettings: (patch: Partial<DocumentSettings>) => ReturnType
      setVariant: (variant: Variant | null) => ReturnType
      insertPageBreak: () => ReturnType
      setBlock: (attrs: { lineHeight?: number | null; spaceAfter?: number | null }) => ReturnType
      indentBy: (step: 1 | -1) => ReturnType
      setTextSize: (points: number | null) => ReturnType
    }
  }
}

export const settingsOf = (state: EditorState): DocumentSettings => state.doc.attrs.settings as DocumentSettings

type Gap = Pick<Break, 'kind' | 'height' | 'columns' | 'inline'> & { pos: number }
const pagingKey = new PluginKey<{ set: DecorationSet; gaps: Gap[] }>('paging')
const same = (a: Gap[], b: Gap[]) => a.length === b.length && a.every((g, i) => g.pos === b[i].pos && g.kind === b[i].kind && Math.abs(g.height - b[i].height) < 0.3 && g.columns === b[i].columns && g.inline === b[i].inline)

/** Keeps the pages on screen in step with the text. Gaps are decorations, so they are never part of the document. */
const Paging = Extension.create<{ onPages: (n: number) => void }, { refresh: () => void }>({
  name: 'paging',
  addOptions: () => ({ onPages: () => undefined }),
  addStorage: () => ({ refresh: () => undefined }),
  addProseMirrorPlugins() {
    const { storage, options } = this
    return [new Plugin({
      key: pagingKey,
      state: {
        init: () => ({ set: DecorationSet.empty, gaps: [] as Gap[] }),
        apply: (tr, old) => {
          const next = tr.getMeta(pagingKey) as { set: DecorationSet; gaps: Gap[] } | undefined
          if (next) return next
          return tr.docChanged ? { set: old.set.map(tr.mapping, tr.doc), gaps: old.gaps.map((g) => ({ ...g, pos: tr.mapping.map(g.pos, -1) })) } : old
        },
      },
      props: { decorations: (state) => pagingKey.getState(state)?.set },
      view: (view) => {
        let frame = 0, gone = false
        const measure = () => {
          frame = 0
          const wrap = view.dom.closest<HTMLElement>('.doc-editor')
          if (gone || !wrap?.isConnected) return
          if (view.composing) { schedule(); return }
          const sheet = sheetOf(settingsOf(view.state))
          wrap.classList.add('doc-measuring')
          const scale = (view.dom.getBoundingClientRect().width || sheet.textWidth) / sheet.textWidth
          const { breaks, pages } = paginate(view.dom, sheet.textHeight, sheet.stride, scale)
          wrap.classList.remove('doc-measuring')
          const gaps: Gap[] = []
          for (const b of breaks) {
            const pos = b.at instanceof Element ? before(view, b.at) : view.posAtDOM(b.at.node, b.at.offset)
            if (pos >= 0) gaps.push({ pos, kind: b.kind, height: Math.round(b.height * 100) / 100, columns: b.columns, inline: b.inline })
          }
          options.onPages(pages)
          if (same(gaps, pagingKey.getState(view.state)!.gaps)) return
          const set = DecorationSet.create(view.state.doc, gaps.map((g) => Decoration.widget(g.pos, () => gapElement(g), { side: -1, ignoreSelection: true, key: `${g.kind}-${g.height}-${g.columns ?? 0}-${g.inline ?? ''}` })))
          view.dispatch(view.state.tr.setMeta(pagingKey, { set, gaps }).setMeta('addToHistory', false))
        }
        const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
        storage.refresh = schedule
        document.fonts.addEventListener('loadingdone', schedule)
        schedule()
        return {
          update: (_v, prev) => { if (prev.doc !== view.state.doc) schedule() },
          destroy: () => { gone = true; cancelAnimationFrame(frame); document.fonts.removeEventListener('loadingdone', schedule) },
        }
      },
      // Columns dragged wider than the page, or a page made narrower, shrink the table to fit.
      appendTransaction: (trs, _old, state) => {
        if (!trs.some((t) => t.docChanged)) return null
        const room = sheetOf(settingsOf(state)).textWidth
        let tr: Transaction | null = null
        state.doc.descendants((node, pos) => {
          if (node.isTextblock) return false
          if (node.type.name !== 'table') return true
          let sum = 0
          node.firstChild?.forEach((c) => { sum += ((c.attrs.colwidth as number[] | null) ?? [0]).reduce((a, b) => a + (b || 0), 0) })
          if (sum <= room + 1) return true
          node.descendants((cell, at) => {
            if (cell.type.name === 'tableRow') return true
            const w = cell.attrs.colwidth as number[] | null
            if (w) (tr ??= state.tr).setNodeMarkup(pos + 1 + at, undefined, { ...cell.attrs, colwidth: w.map((x) => Math.floor((x * room) / sum)) })
            return false
          })
          return false
        })
        return tr
      },
    })]
  },
})
function before(view: EditorView, el: Element): number {
  const desc = (el as Element & { pmViewDesc?: { posBefore: number } }).pmViewDesc
  if (desc) return desc.posBefore
  try { return view.posAtDOM(el, 0) - 1 } catch { return -1 }
}

const Commands = Extension.create({
  name: 'canvioDocument',
  addCommands() {
    const blocks = (fn: (node: PmNode, attrs: Record<string, unknown>) => Record<string, unknown> | null) => ({ state, tr, dispatch }: CommandProps) => {
      let hit = false
      state.selection.ranges.forEach((r) => state.doc.nodesBetween(r.$from.pos, r.$to.pos, (node, pos) => {
        if (!node.isTextblock) return true
        const next = fn(node, node.attrs)
        if (next) { hit = true; if (dispatch) tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...next }) }
        return false
      }))
      return hit
    }
    return {
      setSettings: (patch) => ({ state, tr, dispatch }) => { if (dispatch) tr.setDocAttribute('settings', { ...settingsOf(state), ...patch }); return true },
      setVariant: (variant) => ({ chain }) => chain().setNode('paragraph').updateAttributes('paragraph', { variant }).run(),
      setBlock: (attrs) => blocks(() => attrs),
      indentBy: (step) => blocks((_n, a) => { const next = clamp(Number(a.indent ?? 0) + step, 0, 8); return next === a.indent ? null : { indent: next } }),
      setTextSize: (points) => ({ chain }) => (points ? chain().setMark('textStyle', { fontSize: points }).run() : chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run()),
      insertPageBreak: () => ({ state, tr, dispatch }) => {
        const { pageBreak, paragraph } = state.schema.nodes
        const { $from } = state.selection
        if (!dispatch) return true
        const node = pageBreak.create()
        if ($from.depth === 1 && $from.parent.isTextblock) {
          tr.deleteSelection()
          const $at = tr.doc.resolve(tr.mapping.map($from.pos))
          if ($at.parentOffset > 0 && $at.parentOffset < $at.parent.content.size) { tr.split($at.pos); tr.insert(tr.mapping.map($at.pos, -1) + 1, node); return done(tr, $at.after(1) + 1) }
          if ($at.parentOffset === 0 && $at.parent.content.size) { tr.insert($at.before(1), node); return done(tr, $at.before(1) + 1) }
          const end = $at.after(1)
          tr.insert(end, tr.doc.resolve(end).nodeAfter?.isTextblock ? [node] : [node, paragraph.create()])
          return done(tr, end + 1)
        }
        const end = $from.depth ? $from.after(1) : state.selection.to
        tr.insert(end, tr.doc.resolve(end).nodeAfter ? [node] : [node, paragraph.create()])
        return done(tr, end + 1)
      },
    }
  },
  addKeyboardShortcuts() {
    const indent = (step: 1 | -1) => () => {
      const e = this.editor
      if (e.isActive('table')) return step === 1 ? e.commands.goToNextCell() || e.chain().addRowAfter().goToNextCell().run() : e.commands.goToPreviousCell()
      if (e.isActive('listItem')) { if (step === 1) e.commands.sinkListItem('listItem'); else e.commands.liftListItem('listItem'); return true }
      e.commands.indentBy(step)
      return true
    }
    return {
      'Mod-Enter': () => this.editor.commands.insertPageBreak(),
      Tab: indent(1),
      'Shift-Tab': indent(-1),
      'Mod-Alt-0': () => this.editor.commands.setVariant(null),
      Backspace: () => { const { $from, empty } = this.editor.state.selection; return empty && $from.parentOffset === 0 && $from.depth === 1 && Number($from.parent.attrs.indent) > 0 ? this.editor.commands.indentBy(-1) : false },
      // A new paragraph after a title or caption is body text.
      Enter: () => {
        const { $from, empty } = this.editor.state.selection
        if (!empty || $from.parent.type.name !== 'paragraph' || !$from.parent.attrs.variant || $from.parentOffset < $from.parent.content.size || !$from.parent.content.size) return false
        return this.editor.chain().splitBlock({ keepMarks: false }).updateAttributes('paragraph', { variant: null }).run()
      },
    }
  },
})
function done(tr: Transaction, pos: number): true {
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size)))).scrollIntoView()
  return true
}

/** A picture with corner grips. Its box is reserved before the file has loaded, so pages do not jump. */
class PictureView implements NodeView {
  dom = document.createElement('figure')
  private frame = this.dom.appendChild(document.createElement('div'))
  private img = document.createElement('img')
  private asset = ''
  constructor(private node: PmNode, private editor: Editor, private getPos: () => number | undefined) {
    this.frame.className = 'frame'
    this.frame.append(this.img)
    for (const side of ['left', 'right'] as const) {
      const grip = this.frame.appendChild(document.createElement('span'))
      grip.className = 'grip'
      grip.dataset.side = side
      grip.addEventListener('pointerdown', (e) => this.resize(e, grip, side))
    }
    this.show()
  }
  private show(): void {
    const a = cleanPicture(this.node.attrs)
    this.dom.dataset.align = a.align
    this.frame.style.cssText = pictureStyle(a)
    this.img.alt = a.alt
    this.img.dataset.asset = a.assetId
    this.img.style.aspectRatio = String(a.ratio)
    if (a.assetId === this.asset) return
    this.asset = a.assetId
    void assetUrl(a.assetId).then((url) => {
      if (this.asset !== a.assetId) return
      this.frame.querySelector('.lost')?.remove()
      this.img.hidden = !url
      if (url) this.img.src = url
      else {
        const lost = document.createElement('div')
        lost.className = 'lost'
        lost.textContent = 'This picture is no longer in your library'
        lost.style.height = '100%'
        this.frame.prepend(lost)
      }
    })
  }
  private resize(e: PointerEvent, grip: HTMLElement, side: 'left' | 'right'): void {
    e.preventDefault()
    e.stopPropagation()
    grip.setPointerCapture(e.pointerId)
    const from = e.clientX, room = this.dom.getBoundingClientRect().width, wide = this.frame.getBoundingClientRect().width
    const a = cleanPicture(this.node.attrs)
    let width = a.width
    const move = (m: PointerEvent) => {
      const by = (m.clientX - from) * (side === 'left' ? -1 : 1) * (a.align === 'center' ? 2 : 1)
      width = Math.round(clamp(((wide + by) / room) * 100, 5, 100))
      this.frame.style.cssText = pictureStyle({ ...a, width })
    }
    const stop = () => {
      grip.removeEventListener('pointermove', move)
      const pos = this.getPos()
      if (pos === undefined || width === this.node.attrs.width) return
      const { tr } = this.editor.state
      tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, width })
      this.editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
    }
    grip.addEventListener('pointermove', move)
    grip.addEventListener('pointerup', stop, { once: true })
    grip.addEventListener('pointercancel', stop, { once: true })
  }
  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false
    this.node = node
    this.show()
    return true
  }
  stopEvent = (e: Event): boolean => (e.target as HTMLElement).classList?.contains('grip')
  ignoreMutation = (): boolean => true
}

export const editingExtensions = (onPages: (n: number) => void) => [
  ...extensions().map((x) => (x.name === 'picture' ? Picture.extend({ addNodeView: () => ({ node, editor, getPos }) => new PictureView(node, editor, getPos as () => number | undefined) }) : x)),
  Paging.configure({ onPages }), Commands,
]
export const refreshPages = (e: Editor): void => (e.storage as unknown as { paging: { refresh: () => void } }).paging.refresh()
