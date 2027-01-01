import { ArrowDown, ArrowUp, BookmarkPlus, Copy, GripVertical, LayoutTemplate, Settings2, SquareDashedMousePointer, Trash2 } from 'lucide-react'
import type { Editor } from '@tiptap/core'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Button, IconButton } from '@/components/ui'
import { droppedAssets, hasAssets, pickAssets } from '@/features/assets/workspace'
import { isPicture } from '@/services/assets'
import { useLibrary } from '@/stores/library'
import { uploadFiles } from '@/stores/uploads'
import type { EmailBlock, EmailStyle } from '@/types'
import { cx } from '@/utils'
import { dragEnd, dragStart, dragged, fits, isSectionDrag, targetAt, type Line } from './drag'
import { renderBlock } from './html'
import { find, isSection, nameOf, piece, spotOf, type Spot } from './model'
import { shown, useShown } from './pictures'
import { saveBlock } from './savedBlocks'
import { add, duplicate, moveTo, patch, remove, select, step, useMail, usePick, putPictures, useTyping } from './store'
import { textEditor, typingCss } from './typing'

/* The email as it will look, drawn by the same writer as the download. Words are typed right in it. */

/** How preflight rules of the app are undone inside the email, and what only the editor shows. */
const CSS = `.mail-canvas{font:16px/normal Arial,sans-serif;text-align:left;color:#000}
.mail-canvas *{box-sizing:content-box}.mail-canvas .col{box-sizing:border-box}
.mail-canvas table{border-collapse:collapse;text-indent:0}.mail-canvas a{cursor:default}
.mail-canvas [data-block]{cursor:pointer}.mail-canvas [data-text]{cursor:text}
.mail-canvas [data-block]:hover:not(:has([data-block]:hover)){outline:1.5px solid #b98ce0;outline-offset:-1px}
.mail-tag{background:#efe3fb;color:#5300a8;border-radius:4px;padding:0 3px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.mail-drop{box-sizing:border-box!important;min-height:56px;padding:18px 8px;border:1.5px dashed #b9a6d3;border-radius:8px;background:#faf7fd;color:#6b6178;font:13px/1.4 Poppins,Arial,sans-serif;text-align:center}
.mail-canvas.is-phone .col{max-width:100%!important}.mail-canvas.is-phone .col+.col{padding-top:16px!important}.mail-canvas.is-phone .col .fill{max-width:100%!important}
.mail-canvas.is-phone .no-phone,.mail-canvas:not(.is-phone) .no-desk{opacity:.35;outline:1.5px dashed #b9a6d3;outline-offset:-1px}
.mail-typing ::selection{background:#d9c2f5}`

let editor: Editor | null = null
let host: HTMLDivElement | null = null
/** Where the pointer went down, so the cursor starts there. */
let press: { x: number; y: number } | null = null
/** Puts the text editor in the place its block has on screen. The block may just have been drawn again. */
function attach(): void {
  const id = useMail.getState().typing, at = id && document.querySelector(`.mail-canvas [data-block="${id}"] [data-text]`)
  if (!at || !host || !editor || host.parentElement === at) return
  at.replaceChildren(host)
  if (document.activeElement === document.body) editor.commands.focus(undefined, { scrollIntoView: false })
}

const holds = (b: EmailBlock, id: string | null): boolean => !!id && (b.id === id || (isSection(b) && b.cols.some((c) => c.some((x) => x.id === id))))
const BlockView = memo(function BlockView({ b, style, typing }: { b: EmailBlock; style: EmailStyle; typing: string | null }) {
  const urls = useShown((s) => s.urls)
  const html = useMemo(() => renderBlock({ ...useMail.getState().doc, style }, b, { picture: shown(urls), edit: { typing } }), [b, style, typing, urls])
  useLayoutEffect(attach, [html])
  // oxlint-disable-next-line react/no-danger -- made by our own writer, which escapes every value (see html.ts)
  return <div dangerouslySetInnerHTML={{ __html: html }} />
})

function useTextEditing(): void {
  const typing = useMail((s) => s.typing), block = useMail((s) => find(s.doc.blocks, s.typing))
  const sent = useRef<unknown>(null)
  useLayoutEffect(() => {
    const b = find(useMail.getState().doc.blocks, typing)
    if (!b || (b.type !== 'heading' && b.type !== 'text')) return
    host = document.createElement('div')
    sent.current = b.text
    const made = (editor = textEditor(host, b, (text) => { sent.current = text; patch(b.id, { text }, `type:${b.id}`) }, `${nameOf(b)} text`))
    attach()
    const at = press && made.view.posAtCoords({ left: press.x, top: press.y })
    press = null
    made.commands.focus(at ? at.pos : 'end', { scrollIntoView: false })
    useTyping.setState({ editor: made })
    return () => { useTyping.setState({ editor: null }); made.destroy(); editor = null; host = null }
  }, [typing])
  // Undo changed the words from outside.
  useEffect(() => { if (editor && block && 'text' in block && block.type !== 'product' && block.text !== sent.current) { sent.current = block.text; editor.commands.setContent(block.text, { emitUpdate: false }) } }, [block])
}

const T = (p: Parameters<typeof IconButton>[0]) => <IconButton tip="none" size={15} {...p} className="size-7.5" />
/** The frame around what is selected, with the things you can do with it. */
function Selected({ canvas, id, phone }: { canvas: React.RefObject<HTMLDivElement | null>; id: string; phone: boolean }) {
  const doc = useMail((s) => s.doc), typing = useMail((s) => s.typing), urls = useShown((s) => s.urls)
  const [r, setR] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const host = canvas.current!, measure = () => {
      const el = host.querySelector(`[data-block="${id}"]`)
      if (!el) return setR(null)
      const a = host.getBoundingClientRect(), b = el.getBoundingClientRect(), next = { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height }
      setR((was) => (was && was.x === next.x && was.y === next.y && was.w === next.w && was.h === next.h ? was : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(host)
    return () => ro.disconnect()
  }, [canvas, id, doc, urls, phone])
  const b = find(doc.blocks, id), at = b && spotOf(doc.blocks, id)
  if (!r || !b || !at) return null
  const last = (at.parent ? find(doc.blocks, at.parent) : null), count = last && isSection(last) ? last.cols[at.col].length : doc.blocks.length
  return (
    <>
      <div aria-hidden className={cx('pointer-events-none absolute z-10 border-2 border-brand', typing === id && 'border-dashed')} style={{ left: r.x - 1, top: r.y - 1, width: r.w + 2, height: r.h + 2 }} />
      <div role="toolbar" aria-label={`${nameOf(b)} block`} className="absolute z-20 flex items-center gap-0.5 rounded-lg border border-line bg-card p-0.5 shadow-lift" style={{ top: r.y - 40, right: Math.max(-8, (canvas.current?.clientWidth ?? 0) - r.x - r.w - 1) }}>
        <span className="max-w-28 truncate pl-2 pr-1 text-xs font-medium">{nameOf(b)}</span>
        <button type="button" draggable aria-label="Drag to move" title="Drag to move" onDragStart={dragStart({ kind: 'move', block: b })} onDragEnd={dragEnd} className="grid size-7.5 cursor-grab place-items-center rounded-lg hover:bg-ground max-md:hidden"><GripVertical size={15} /></button>
        <T icon={ArrowUp} label="Move up" disabled={at.index === 0} onClick={() => step(id, -1)} />
        <T icon={ArrowDown} label="Move down" disabled={at.index >= count - 1} onClick={() => step(id, 1)} />
        {at.parent && <T icon={SquareDashedMousePointer} label="Select the section" onClick={() => select(at.parent)} />}
        <T icon={Copy} label="Duplicate" onClick={() => duplicate(id)} />
        <T icon={BookmarkPlus} label="Save for reuse" onClick={() => void saveBlock(b)} />
        <span className="xl:hidden"><T icon={Settings2} label="Block settings" onClick={() => useMail.setState({ settings: true })} /></span>
        <T icon={Trash2} label="Delete" onClick={() => remove(id)} />
      </div>
    </>
  )
}

/** Opens the library for the block that shows a picture. */
export function choosePicture(id: string): void {
  const b = find(useMail.getState().doc.blocks, id), many = b?.type === 'gallery'
  pickAssets({ title: many ? 'Choose pictures' : 'Choose a picture', accepts: isPicture, multiple: many, onPick: (l) => putPictures(l, undefined, id) })
}
const takesPicture = (b?: EmailBlock): boolean => !!b && ('pic' in b || b.type === 'gallery')

export function Canvas({ onTemplates }: { onTemplates: () => void }) {
  const { blocks, style, selected, typing, device } = usePick((s) => ({ blocks: s.doc.blocks, style: s.doc.style, selected: s.selected, typing: s.typing, device: s.device }))
  const canvas = useRef<HTMLDivElement>(null), phone = device === 'phone', width = phone ? 375 : style.width
  const [line, setLine] = useState<Line | null>(null), [into, setInto] = useState<Line & { h: number } | null>(null)
  const drop = useRef<{ spot?: Spot; into?: string }>({})
  useTextEditing()
  const typed = typing ? find(blocks, typing) : undefined
  const clear = () => { setLine(null); setInto(null); drop.current = {} }

  const over = (e: React.DragEvent) => {
    const d = dragged(), files = e.dataTransfer.types.includes('Files'), media = hasAssets(e) || files
    if (!d && !media) return
    const el = e.target as Element, c = canvas.current!, hit = media ? el.closest<HTMLElement>('[data-block]') : null, b = hit && c.contains(hit) ? find(blocks, hit.dataset.block!) : undefined
    if (!d && takesPicture(b)) {
      const r = hit!.getBoundingClientRect(), box = c.getBoundingClientRect()
      // The middle of a picture replaces it; near its edge the new one goes beside it.
      if (e.clientY > r.top + 12 && e.clientY < r.bottom - 12) { e.preventDefault(); setLine(null); setInto({ x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height }); drop.current = { into: b!.id }; return }
    }
    const t = targetAt(c, blocks, e.clientY, c.contains(el) ? el : null, isSectionDrag(d))
    if (d && !fits(d, t)) return clear()
    e.preventDefault()
    e.dataTransfer.dropEffect = d?.kind === 'move' ? 'move' : 'copy'
    setInto(null)
    setLine((was) => (was && was.x === t.line.x && was.y === t.line.y && was.w === t.line.w ? was : t.line))
    drop.current = { spot: t.spot }
  }
  const onDrop = (e: React.DragEvent) => {
    const d = dragged(), at = drop.current, list = droppedAssets(e, useLibrary.getState().assets), files = e.dataTransfer.files
    if (!d && !list.length && !files.length) return
    e.preventDefault()
    clear(); dragEnd()
    if (d?.kind === 'move') { if (at.spot) moveTo(d.block.id, at.spot) }
    else if (d) add(d.make(), at.spot)
    else if (list.length) putPictures(list, at.spot, at.into)
    else void uploadFiles(files).then((made) => putPictures(made, at.spot, at.into))
  }
  const click = (e: React.MouseEvent) => {
    const el = e.target as HTMLElement
    if (el.closest('a')) e.preventDefault()
    if (host?.contains(el)) return
    const hit = el.closest<HTMLElement>('[data-block]')
    if (!hit || !canvas.current?.contains(hit)) return
    const b = find(blocks, hit.dataset.block!)
    if (!b) return
    if (b.id === selected && el.closest('[data-empty]')) return choosePicture(b.id)
    press = { x: e.clientX, y: e.clientY }
    select(b.id, (b.type === 'heading' || b.type === 'text') && !!el.closest('[data-text]'))
  }
  return (
    <div className="pb-24" onDragOver={over} onDrop={onDrop} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) clear() }}>
      <style>{CSS}{typed && (typed.type === 'heading' || typed.type === 'text') ? typingCss(useMail.getState().doc, typed) : ''}</style>
      <div className="relative mx-auto" style={{ width, maxWidth: '100%' }}>
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the Order panel does the same with the keyboard */}
        <div ref={canvas} data-testid="mail-canvas" role="region" aria-label="Email" onClick={click} onDoubleClick={(e) => { const hit = (e.target as Element).closest<HTMLElement>('[data-block]'), b = hit && find(blocks, hit.dataset.block!); if (takesPicture(b ?? undefined) && (e.target as Element).closest('img')) choosePicture(b!.id) }}
          className={cx('paper mail-canvas min-h-40 shadow-sm', phone && 'is-phone')} style={{ background: style.body, borderRadius: style.radius } as CSSProperties}>
          {blocks.map((b) => <BlockView key={b.id} b={b} style={style} typing={holds(b, typing) ? typing : null} />)}
          {!blocks.length && <div className="grid min-h-80 place-items-center p-8 text-center font-sans text-ink"><div>
            <p className="font-medium">This email is empty</p>
            <p className="mx-auto mt-1 max-w-72 text-[13px] text-soft">Drag a block here from the left, or start with one of these.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">{['heading', 'paragraph', 'image', 'button'].map((id) => <Button key={id} size="sm" onClick={() => add(piece(id)!.make())}>{piece(id)!.name}</Button>)}</div>
            <Button size="sm" variant="primary" icon={LayoutTemplate} className="mt-3" onClick={onTemplates}>Choose a template</Button>
          </div></div>}
        </div>
        {selected && <Selected canvas={canvas} id={selected} phone={phone} />}
        {line && <div aria-hidden className="pointer-events-none absolute z-20 h-1 -translate-y-0.5 rounded-full bg-brand" style={{ left: line.x, top: line.y, width: line.w }} />}
        {into && <div aria-hidden className="pointer-events-none absolute z-20 grid place-items-center border-2 border-brand bg-brand-tint/70 text-[13px] font-medium text-brand-deep" style={{ left: into.x, top: into.y, width: into.w, height: into.h }}>Use here</div>}
      </div>
    </div>
  )
}
