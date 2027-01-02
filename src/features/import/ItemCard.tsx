import { Check, ChevronDown, File as FileIcon, FileText, FolderOpen, Music, RotateCcw, Square, TriangleAlert, Type, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, IconButton, Spinner } from '@/components/ui'
import { showDetails } from '@/features/assets/opened'
import { designPath } from '@/features/projects/actions'
import { useObjectUrl } from '@/hooks'
import { useLibrary } from '@/stores/library'
import { cx, formatBytes, formatTime } from '@/utils'
import { fontNames } from './fonts'
import { CHOICES, type Choice } from './formats'
import { type Item, importItem, pagesTrouble, patchItem, removeItem, stopItem, usesPages } from './store'

/** What is known about a file, in one line. */
function facts(i: Item): string {
  const l = i.look, paper = l?.format?.id === 'pdf'
  return [
    l?.format?.name, l?.pages && `${l.pages} ${l.unit}${l.pages === 1 ? '' : 's'}`, l?.width && l.height && `${l.width} x ${l.height}${paper ? ' mm' : ''}`,
    l?.duration && Number.isFinite(l.duration) && formatTime(l.duration), formatBytes(i.file.size), i.path,
  ].filter(Boolean).join(' \u00b7 ')
}

function Face({ i }: { i: Item }) {
  const url = useObjectUrl(i.look?.preview), group = i.look?.format?.group, Icon = group === 'audio' ? Music : group === 'fonts' ? Type : group === 'documents' ? FileText : FileIcon
  return (
    <span aria-hidden className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-ground text-soft sm:size-24">
      {i.state === 'checking' ? <span className="size-5 animate-spin rounded-full border-2 border-line border-t-brand motion-reduce:animate-none" /> : url ? <img src={url} alt="" className="size-full object-contain" /> : <Icon size={24} />}
    </span>
  )
}

/** Swaps for fonts that are not here. The nearest one is filled in. */
function Swaps({ i }: { i: Item }) {
  const missing = Object.keys(i.fonts)
  if (!missing.length || i.look?.format?.id === 'svg' || i.as !== 'project') return null
  return (
    <fieldset className="mt-3"><legend className="text-xs font-medium">Fonts that are not here</legend>
      <p className="mb-2 text-xs text-soft">Import the font file first to keep the original, or choose what to use.</p>
      <ul className="grid gap-2 sm:grid-cols-2">{missing.map((f) => (
        <li key={f}><label className="block text-xs"><span className="mb-1 block truncate text-soft">{f}</span>
          <select className="field" value={i.fonts[f]} onChange={(e) => patchItem(i.id, { fonts: { ...i.fonts, [f]: e.target.value } })}>{fontNames().map((n) => <option key={n}>{n}</option>)}</select></label></li>))}
      </ul>
    </fieldset>
  )
}

export function ItemCard({ i }: { i: Item }) {
  const go = useNavigate(), [more, setMore] = useState(false), l = i.look, warnings = l?.warnings ?? [], trouble = pagesTrouble(i), busy = i.state === 'working' || i.state === 'waiting'
  const design = useLibrary((s) => s.designs.find((d) => d.id === i.designId)), name = i.file.name, notes = i.state === 'done' ? i.notes : warnings
  return (
    <li className="rounded-xl border border-line bg-card p-3 sm:p-4" aria-label={name}>
      <div className="flex gap-3 sm:gap-4">
        <Face i={i} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1"><h3 className="truncate text-[13px] font-semibold" title={name}>{name}</h3><p className="mt-0.5 truncate text-xs text-soft">{i.state === 'checking' ? 'Looking at the file' : facts(i)}</p></div>
            {busy ? <IconButton icon={Square} size={14} label={`Stop importing ${name}`} className="size-8" onClick={() => stopItem(i.id)} /> : <IconButton icon={X} size={15} label={`Take ${name} off the list`} className="size-8" onClick={() => removeItem(i.id)} />}
          </div>

          {i.state === 'refused' && <p role="alert" className="mt-2 rounded-lg bg-warn-tint px-3 py-2 text-[13px] text-warn">{l?.stop}</p>}
          {i.state === 'failed' && <p role="alert" className="mt-2 rounded-lg bg-bad-tint px-3 py-2 text-[13px] text-danger">{i.note}</p>}
          {l?.sample && i.state === 'ready' && <p className="mt-2 line-clamp-2 text-xs text-soft">{l.sample}</p>}

          {(i.state === 'ready' || i.state === 'failed') && l && !l.stop && <>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="block w-full text-xs sm:w-52"><span className="mb-1 block font-medium">Import as</span>
                <select className="field" value={i.as} onChange={(e) => patchItem(i.id, { as: e.target.value as Choice })}>{l.choices.map((c) => <option key={c} value={c}>{CHOICES[c].name}</option>)}</select></label>
              {usesPages(i) && (l.pages ?? 0) > 1 && <label className="block w-36 text-xs"><span className="mb-1 block font-medium">{l.unit === 'slide' ? 'Slides' : 'Pages'}</span>
                <input className="field" value={i.pages} placeholder={`All ${l.pages}`} aria-invalid={!!trouble} onChange={(e) => patchItem(i.id, { pages: e.target.value })} /></label>}
              <Button variant="primary" disabled={!!trouble} onClick={() => void importItem(i.id)} icon={i.state === 'failed' ? RotateCcw : undefined}>{i.state === 'failed' ? 'Try again' : 'Import'}</Button>
            </div>
            <p className={cx('mt-1.5 text-xs', trouble ? 'text-danger' : 'text-soft')} role={trouble ? 'alert' : undefined}>{trouble ?? (i.as && `${CHOICES[i.as].note}.`)}</p>
            <Swaps i={i} />
          </>}

          {busy && <div className="mt-3"><div role="progressbar" aria-label={`Importing ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(i.share * 100)} className="h-1.5 overflow-hidden rounded-full bg-line"><div className={cx('h-full rounded-full bg-brand transition-[width]', !i.share && 'w-1/4 animate-pulse')} style={i.share ? { width: `${i.share * 100}%` } : undefined} /></div><p className="mt-1.5 text-xs text-soft">{i.step}</p></div>}

          {i.state === 'done' && <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-good-tint px-2 py-0.5 text-xs font-medium text-good"><Check size={13} />{design ? CHOICES[i.as!].name : i.made && i.made > 1 ? `${i.made} pictures added` : 'Added to your library'}</span>
            {design && <Button size="sm" variant="primary" onClick={() => void go(designPath(design))}>Open</Button>}
            {!design && i.assetId && <Button size="sm" icon={FolderOpen} onClick={() => showDetails(i.assetId!)}>Show the file</Button>}
          </div>}

          {notes.length > 0 && i.state !== 'refused' && <div className="mt-3">
            <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="inline-flex items-center gap-1.5 rounded text-xs font-medium text-warn hover:underline"><TriangleAlert size={13} />{notes.length === 1 ? '1 thing to know' : `${notes.length} things to know`}<ChevronDown size={13} className={cx('transition-transform', more && 'rotate-180')} /></button>
            {more && <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-soft">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          </div>}
        </div>
      </div>
      {i.state === 'checking' && <span className="sr-only"><Spinner label={`Looking at ${name}`} /></span>}
    </li>
  )
}
