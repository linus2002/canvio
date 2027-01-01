import { Eye, Heart } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button, EmptyState, IconButton, Modal } from '@/components/ui'
import { PanelSearch } from '@/editor/sidebar/parts'
import { useNear } from '@/hooks'
import { useProfile } from '@/stores/profile'
import { cx } from '@/utils'
import { MailFrame } from './MailFrame'
import { CATEGORIES, EMAIL_TEMPLATES, type EmailTemplate } from './templates'

/* Templates are shown as what they are: the finished email, drawn small. */

function Face({ t }: { t: EmailTemplate }) {
  const [ref, near] = useNear<HTMLSpanElement>('200px'), [w, setW] = useState(0), doc = useMemo(() => (near ? t.make() : null), [near, t])
  useEffect(() => { const el = ref.current!, ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect() }, [ref])
  return <span ref={ref} aria-hidden className="pointer-events-none block aspect-[4/5] overflow-hidden rounded-xl border border-line bg-white transition group-hover:border-brand group-hover:shadow-lift">{doc && w > 0 && <span className="block" inert style={{ width: 640, zoom: w / 640 }}><MailFrame doc={doc} width={640} label={t.name} className="max-w-none!" /></span>}</span>
}

export function TemplateGrid({ onUse, busy, className }: { onUse: (t: EmailTemplate) => void; busy?: string; className?: string }) {
  const [q, setQ] = useState(''), [group, setGroup] = useState(''), [look, setLook] = useState<EmailTemplate | null>(null), favorites = useProfile((s) => s.favorites), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = EMAIL_TEMPLATES.filter((t) => (!group || (group === 'saved' ? favorites.includes(`email-${t.id}`) : t.category === group)) && words.every((w) => `${t.name} ${t.category} ${t.about} ${t.words}`.toLowerCase().includes(w)))
  return (
    <div className={className}>
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="w-full sm:w-64 [&>*]:mb-0"><PanelSearch value={q} onChange={setQ} placeholder="Search email templates" /></div>
        <label><span className="sr-only">Kind of email</span><select className="field w-auto max-w-full" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All kinds</option><option value="saved">Your favorites</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      </div>
      {shown.length ? <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">{shown.map((t) => { const fav = favorites.includes(`email-${t.id}`); return (
        <li key={t.id} className="group relative">
          <button type="button" disabled={!!busy} onClick={() => onUse(t)} className="block w-full rounded-xl text-left"><Face t={t} /><span className="mt-1.5 block truncate px-0.5 text-[13px] font-medium"><span className="sr-only">Use the template </span>{busy === t.id ? 'Opening' : t.name}</span><span className="block truncate px-0.5 text-xs text-soft">{t.category}</span></button>
          <span className="absolute right-1.5 top-1.5 flex gap-1"><IconButton icon={Eye} size={14} tip="none" label={`Preview ${t.name}`} className="size-8 border border-line bg-white" onClick={() => setLook(t)} /><IconButton icon={({ size }) => <Heart size={size} className={cx(fav && 'fill-danger text-danger')} />} size={14} tip="none" aria-pressed={fav} label={fav ? `Remove ${t.name} from your favorites` : `Save ${t.name} as a favorite`} className="size-8 border border-line bg-white" onClick={() => useProfile.getState().toggleFavorite(`email-${t.id}`)} /></span>
        </li>) })}</ul>
        : <EmptyState icon={Heart} title={group === 'saved' && !q ? 'No favorites yet' : 'No template matches'} body={group === 'saved' && !q ? 'Use the heart on a template to find it here.' : 'Try another word or another kind.'} />}
      {look && <Modal title={look.name} width={720} onClose={() => setLook(null)} footer={<Button variant="primary" disabled={!!busy} onClick={() => { onUse(look); setLook(null) }}>Use this template</Button>}><p className="mb-3 text-[13px] text-soft">{look.about}</p><div className="overflow-hidden rounded-lg bg-stage"><Big t={look} /></div></Modal>}
    </div>
  )
}
function Big({ t }: { t: EmailTemplate }) { const doc = useMemo(() => t.make(), [t]); return <MailFrame doc={doc} width={672} label={`${t.name}, whole email`} className="mx-auto" /> }
