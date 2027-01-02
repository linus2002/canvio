import { useWork } from '@/stores/work'
import { FileUp } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { Button, NumberField, Spinner } from '@/components/ui'
import { startBlank } from '@/features/projects/actions'
import { DesignGrid } from '@/features/projects/DesignCard'
import { EMPTY_QUERY, searchTemplates } from '@/features/templates'
import { MAX_SIZE, MIN_SIZE } from '@/features/templates/categories'
import { TemplateGrid } from '@/features/templates/TemplateCard'
import { useTitle } from '@/hooks'
import { cx } from '@/utils'
import { studio, studioOf, studioPicture, type Starter, type Studio } from './studios'

export function Starters({ s }: { s: Studio }) {
  const go = useNavigate()
  const [list, setList] = useState<Starter[] | null>(null)
  const [group, setGroup] = useState('')
  useEffect(() => { let live = true; void s.starters?.().then((m) => live && setList(m.STARTERS)); return () => { live = false } }, [s])
  if (!s.starters) return null
  const groups = [...new Set(list?.map((x) => x.group))]
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-base font-semibold">Start from a template</h2>
      {groups.length > 1 && <div role="group" aria-label="Kinds of template" className="mb-5 flex flex-wrap gap-2">{['', ...groups].map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} className={cx('h-8 rounded-full border px-3 text-xs', group === g ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{g || 'All'}</button>)}</div>}
      {list ? (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {list.filter((x) => !group || x.group === group).map((x) => (
            <li key={x.id}><button type="button" aria-label={`${x.name}, ${x.group}`} onClick={() => void x.start(go)} className="group w-full rounded-xl text-left">
              <span aria-hidden className="grid h-52 place-items-center overflow-hidden rounded-xl bg-ground p-3 transition-colors group-hover:bg-stage"><x.Preview /></span>
              <span className="mt-2 block truncate px-1 text-sm font-medium">{x.name}</span><span className="block px-1 text-xs text-soft">{x.group}</span>
            </button></li>
          ))}
        </ul>
      ) : <Spinner />}
    </section>
  )
}

function CustomSize({ s }: { s: Studio }) {
  const go = useNavigate()
  const [w, setW] = useState(1200), [h, setH] = useState(s.kind === 'animation' ? 1200 : 1600)
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void startBlank(go, s.categories[0] === 'poster' ? 'custom' : s.categories[0], { width: Math.round(w), height: Math.round(h), name: s.noun, kind: s.kind }) }}>
      <NumberField label="Width" suffix="px" value={w} min={MIN_SIZE} max={MAX_SIZE} className="w-28" onCommit={setW} />
      <NumberField label="Height" suffix="px" value={h} min={MIN_SIZE} max={MAX_SIZE} className="w-28" onCommit={setH} />
      <Button type="submit">Create this size</Button>
    </form>
  )
}

/** Where a studio begins: a blank page, a template, something made earlier, or a file. */
export default function StudioPage() {
  const { id } = useParams()
  const s = studio(id)
  const go = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const { designs } = useWork()
  useTitle(s?.name ?? '')
  const mine = useMemo(() => designs.filter((d) => !d.trashedAt && studioOf(d).id === id), [designs, id])
  const templates = useMemo(() => (s ? searchTemplates(EMPTY_QUERY).filter((t) => s.categories.includes(t.categoryId)) : []), [s])
  if (!s) return <Navigate to="/" replace />
  // Photos and videos have a page of their own, with everything this one has.
  if (s.id === 'photo') return <Navigate to="/photos" replace />
  if (s.id === 'video') return <Navigate to="/videos" replace />
  const bring = async (list: FileList | File[]) => {
    if (busy || !list.length) return
    setBusy(true)
    try { await (await import('./importFiles')).startFromFiles(go, s, [...list]) } finally { setBusy(false) }
  }
  return (
    <div
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); void bring([...e.dataTransfer.files]) } }}
    >
      <header className="flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-ground"><img src={studioPicture(s)} alt="" width={52} height={52} className="size-13" /></span>
        <div><h1 className="text-xl font-semibold">{s.name}</h1><p className="mt-0.5 text-[13px] text-soft">{s.line}</p></div>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_300px]">
        <section>
          <h2 className="mb-4 text-base font-semibold">{s.sizes.length ? 'Start blank' : 'Choose a size'}</h2>
          {s.sizes.length > 0 && (
            <ul className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-5">
              {s.sizes.map((z) => {
                const k = Math.min(112 / z.height, 170 / z.width)
                return (
                  <li key={z.name}><button type="button" onClick={() => void startBlank(go, z.categoryId, { width: z.width, height: z.height, name: s.id === 'graphic' || s.id === 'social' ? z.name : s.noun, kind: s.kind })} className="group flex flex-col items-start rounded-lg">
                    <span aria-hidden className="grid place-items-center rounded-[5px] border border-field bg-card text-2xl font-light text-soft transition group-hover:border-brand group-hover:text-brand group-hover:shadow-lift" style={{ width: z.width * k, height: z.height * k }}>+</span>
                    <span className="mt-2 text-[13px] font-medium">{z.name}</span><span className="text-xs text-soft">{z.note ?? `${z.width} × ${z.height}`}</span>
                  </button></li>
                )
              })}
            </ul>
          )}
          {s.customSize && <CustomSize s={s} />}
        </section>
        <section className={cx('self-start rounded-2xl border border-dashed p-5', over ? 'border-brand bg-brand-tint' : 'border-field')}>
          <h2 className="font-semibold">Import files</h2>
          <p className="mb-4 mt-1 text-[13px] text-soft">{s.importHint}</p>
          <input ref={file} type="file" hidden multiple accept={s.accept} data-testid="studio-import" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void bring(f) }} />
          <Button icon={FileUp} className="w-full" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Opening files' : 'Choose files'}</Button>
        </section>
      </div>

      <Starters s={s} />
      {templates.length > 0 && <section className="mt-12"><h2 className="mb-4 text-base font-semibold">Start from a template</h2><TemplateGrid templates={templates} /></section>}
      <section className="mt-12">
        <h2 className="mb-4 text-base font-semibold">Your {s.plural}</h2>
        {mine.length ? <DesignGrid designs={mine} /> : <p className="rounded-xl border border-dashed border-field p-5 text-sm text-soft">Nothing here yet. The {s.plural} you make are listed here, ready to open again.</p>}
      </section>
    </div>
  )
}
