import { Download, Expand, Globe, Laptop, Link, MapPin, RotateCcw, Smartphone, Tablet, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { play, type PlayHandle, type Show } from '@shared/player.mjs'
import { Button, IconButton, Menu, MenuItem, Spinner } from '@/components/ui'
import { useEditor } from '@/stores/editor'
import type { PageDoc, PlaySpec } from '@/types'
import { toast } from '@/stores/ui'
import { cx, downloadBlob, errorMessage, formatBytes } from '@/utils'
import { compile, type Compiled } from './compile'
import { openEnds } from './ask'

type Screen = 'desktop' | 'tablet' | 'phone'
const SCREENS: { id: Screen; label: string; icon: LucideIcon; w?: number; h?: number }[] = [
  { id: 'desktop', label: 'Computer', icon: Laptop }, { id: 'tablet', label: 'Tablet', icon: Tablet, w: 768, h: 1024 }, { id: 'phone', label: 'Phone', icon: Smartphone, w: 390, h: 844 },
]
const BIG = 25 * 1024 * 1024
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 80) || 'Interactive project'

/** The project as people will use it, at the size of a real screen. It shrinks to fit, so what happens inside is the same. */
function Player({ show, files, screen, start, turn }: { show: Show; files: Record<string, string>; screen: Screen; start?: string; turn: number }) {
  const room = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), [fit, setFit] = useState(1), size = SCREENS.find((s) => s.id === screen)!
  useEffect(() => {
    const el = room.current!, see = () => setFit(size.w ? Math.min(1, (el.clientWidth - 24) / size.w, (el.clientHeight - 24) / size.h!) : 1), eye = new ResizeObserver(see)
    eye.observe(el); see()
    return () => eye.disconnect()
  }, [size])
  // Another screen size starts the player again, on the page it was on.
  const first = useRef(start)
  useEffect(() => {
    const box = host.current!, h: PlayHandle = play(box, show, { files, start: first.current, note: 'This is a preview, so nothing was sent.', on: (kind, d) => { if (kind === 'view' && !d.popup) first.current = d.page as string } })
    const el = box as HTMLElement & { player?: PlayHandle }
    el.player = h
    return () => { h.destroy(); delete el.player }
  }, [show, files, turn, screen])
  return <div ref={room} className="relative grid min-h-0 flex-1 place-items-center overflow-hidden">
    <div data-testid="player" ref={host} className={cx('overflow-hidden', size.w ? 'rounded-2xl ring-4 ring-white/25' : 'size-full')} style={size.w ? { width: size.w, height: size.h, transform: `scale(${fit})`, flexShrink: 0 } : undefined} />
  </div>
}

/** Something to try that is not open in the editor. */
export interface Sample { title: string; pages: PageDoc[]; base: { width: number; height: number; play?: PlaySpec }; /** Without this there is nothing to use: somebody is only looking. */ onUse?: () => void }

export default function PlayDialog({ onClose, sample }: { onClose: () => void; sample?: Sample }) {
  const [{ title, pages, pageId, base }] = useState(() => (sample ? { ...sample, pageId: null } : useEditor.getState())), [screen, setScreen] = useState<Screen>('desktop'), [busy, setBusy] = useState(''), [done, setDone] = useState(0), [bad, setBad] = useState<string | null>(null)
  const [work, setWork] = useState<(Compiled & { missing: string[] }) | null>(null), [from, setFrom] = useState<{ start?: string; turn: number }>({ turn: 0 }), dialog = useRef<HTMLDivElement>(null)
  const open = useMemo(() => openEnds(pages).length, [pages])
  useEffect(() => {
    const stop = new AbortController()
    compile(pages, { title, width: base.width, height: base.height, play: base.play, signal: stop.signal, onProgress: (f) => setDone(f) }).then((c) => { if (!stop.signal.aborted) setWork(c) }, (e) => { if (!stop.signal.aborted) setBad(errorMessage(e)) })
    return () => stop.abort()
  }, [pages, title, base])
  const files = useMemo(() => Object.fromEntries([...(work?.files ?? [])].map(([k, b]) => [k, URL.createObjectURL(b)])), [work])
  useEffect(() => () => { for (const u of Object.values(files)) URL.revokeObjectURL(u) }, [files])
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, el = dialog.current!
    el.focus()
    // The editor is still behind this, so its shortcuts must not hear these keys.
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement && !e.defaultPrevented) { e.preventDefault(); onClose() }
      if (e.key !== 'Tab') return
      const all = [...el.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')].filter((x) => x.offsetParent), inside = el.querySelector('[data-testid="player"]')?.contains(document.activeElement)
      if (!inside && !e.shiftKey && document.activeElement === all.at(-1) && !el.querySelector('[data-testid="player"]')) { e.preventDefault(); all[0]?.focus() }
    }
    const quiet = (e: KeyboardEvent) => e.stopPropagation()
    el.addEventListener('keydown', keys); el.addEventListener('keydown', quiet)
    return () => { el.removeEventListener('keydown', keys); el.removeEventListener('keydown', quiet); before?.focus?.() }
  }, [onClose])
  const save = async (kind: 'html' | 'zip') => {
    if (!work) return
    setBusy('Preparing the file')
    try { const { asHtml, asZip } = await import('./exportHtml'); downloadBlob(await (kind === 'html' ? asHtml(work) : asZip(work)), `${safeName(title)}.${kind}`) } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy('') }
  }
  const weight = work ? [...work.files.values()].reduce((n, b) => n + b.size, 0) : 0, here = pages.find((p) => p.id === pageId)
  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-label="Preview" tabIndex={-1} className="fixed inset-0 z-50 flex flex-col bg-[#150a1c] text-white outline-none">
      <header className="brand-bar flex h-12 shrink-0 items-center gap-1 px-2 sm:px-3">
        <span className="mr-auto truncate pl-1 text-sm font-medium">{title}</span>
        <div role="radiogroup" aria-label="Screen" className="flex gap-0.5">{SCREENS.map((s) => <button key={s.id} type="button" role="radio" aria-checked={screen === s.id} aria-label={s.label} title={s.label} onClick={() => setScreen(s.id)} className={cx('grid size-9 place-items-center rounded-lg', screen === s.id && 'bg-brand-tint')}><s.icon size={17} /></button>)}</div>
        <span aria-hidden className="mx-1 h-5 w-px bg-white/40" />
        <IconButton icon={RotateCcw} label="Start again" disabled={!work} onClick={() => setFrom((f) => ({ start: undefined, turn: f.turn + 1 }))} />
        {here && !here.popup && <IconButton icon={MapPin} label="Start from the page you are on" disabled={!work} className="hidden sm:inline-grid" onClick={() => setFrom((f) => ({ start: pageId!, turn: f.turn + 1 }))} />}
        <IconButton icon={Expand} label="Full screen" className="hidden sm:inline-grid" onClick={() => void dialog.current!.requestFullscreen?.().catch(() => toast('This browser cannot fill the screen', 'error'))} />
        {sample ? sample.onUse && <Button size="sm" variant="primary" className="h-9" onClick={sample.onUse}>Use<span className="-ml-0.5 hidden sm:inline">this template</span></Button> : <>
        <Menu width={270} trigger={({ open: o, toggle }) => <Button size="sm" className="h-9" icon={Download} aria-label="Download" aria-expanded={o} disabled={!work || !!busy} onClick={toggle}><span className="hidden sm:inline">Download</span></Button>}>
          <MenuItem icon={Download} onSelect={() => void save('html')}>{`One web page (.html${work ? `, ${formatBytes(Math.round(weight * 1.34))}` : ''})`}</MenuItem>
          <MenuItem icon={Link} onSelect={() => void save('zip')}>{`For a website (.zip${work ? `, ${formatBytes(weight)}` : ''})`}</MenuItem>
        </Menu>
        <Button size="sm" variant="primary" className="h-9" icon={Globe} aria-label="Publish" onClick={() => useEditor.setState({ dialog: 'publish' })}><span className="hidden sm:inline">Publish</span></Button>
        </>}
        <IconButton icon={X} label="Close preview" onClick={onClose} />
      </header>
      {(open > 0 || !!work?.missing.length || weight > BIG) && <p role="status" className="flex items-center gap-2 bg-[#3a2300] px-4 py-2 text-[13px] text-[#ffdf9e]"><TriangleAlert size={15} className="shrink-0" />{[open > 0 && `${open} ${open === 1 ? 'interaction is' : 'interactions are'} not finished and will do nothing.`, work?.missing.length && `Missing from your library: ${work.missing.join(', ')}.`, weight > BIG && 'This is a lot to load on a phone. Shorter videos or fewer pages help.'].filter(Boolean).join(' ')}</p>}
      {bad ? <p role="alert" className="m-auto max-w-sm p-6 text-center text-sm">The preview could not be made. {bad}</p> : work ? <Player key={from.turn} show={work.show} files={files} screen={screen} start={from.start} turn={from.turn} /> : <div role="status" className="m-auto flex items-center gap-3 text-sm"><Spinner />Preparing {Math.round(done * 100)}%</div>}
      {busy && <p role="status" className="absolute bottom-6 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-[#1f1029] px-4 py-2 text-[13px]">{busy}</p>}
    </div>, document.body)
}
