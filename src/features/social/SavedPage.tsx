import { Copy, Library, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PLATFORMS, formatOf } from '../../../shared/social.mjs'
import { Strip } from '@/components/Strip'
import { Button, EmptyState, IconButton, Modal, Segmented } from '@/components/ui'
import { copyText, useAct } from '@/features/online/parts'
import { askConfirm } from '@/stores/ui'
import { cx } from '@/utils'
import { Label, PageHead, PlatformMark } from './parts'
import { send, useSocial } from './store'
import type { Saved, SavedData, SavedType } from './types'

const TYPES: Record<SavedType, { tab: string; one: string; note: string }> = {
  hashtags: { tab: 'Hashtags', one: 'hashtag group', note: 'Groups you can put into a post with one click. Collections keep related groups together.' },
  caption: { tab: 'Captions', one: 'caption', note: 'Texts to use again.' },
  template: { tab: 'Post templates', one: 'post template', note: 'A text with its link, labels and settings for each platform. Save any post as a template from its menu.' },
  category: { tab: 'Categories', one: 'category', note: 'What kind of content a post is. A post has one.' },
  label: { tab: 'Labels', one: 'label', note: 'Free marks for finding posts. A post can have several.' },
}
const COLORS = ['#7100D6', '#1F8FC4', '#2E9A5B', '#C77700', '#D9449A', '#5F5570'], tagsOf = (s: string) => [...new Set(s.split(/[\s,]+/).map((t) => t.replace(/^#+/, '')).filter(Boolean))]

function Edit({ type, item, onClose }: { type: SavedType; item?: Saved; onClose: () => void }) {
  const { teamId, reload, saved } = useSocial(), [busy, act] = useAct(), d = item?.data ?? {}
  const [name, setName] = useState(item?.name ?? ''), [text, setText] = useState(type === 'hashtags' ? (d.tags ?? []).map((t) => `#${t}`).join(' ') : d.text ?? ''), [group, setGroup] = useState(d.group ?? ''), [link, setLink] = useState(d.link ?? ''), [color, setColor] = useState(d.color ?? COLORS[0])
  const data: SavedData = type === 'hashtags' ? { tags: tagsOf(text), group: group.trim() } : type === 'caption' ? { text } : type === 'template' ? { ...d, text, link } : { color }, ok = !!name.trim() && (type === 'hashtags' ? !!data.tags!.length : type === 'caption' ? !!text.trim() : true)
  const save = () => void act(() => (item ? send('PATCH', `/social/saved/${item.id}`, { name: name.trim(), data }) : send('POST', '/social/saved', { team: teamId, type, name: name.trim(), data })), 'Saved').then((yes) => { if (yes) { reload(); onClose() } })
  return (
    <Modal title={`${item ? 'Edit' : 'New'} ${TYPES[type].one}`} width={480} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !ok} onClick={save}>Save</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) save() }}>
        <Label text="Name"><input autoFocus className="field h-9 font-normal" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Label>
        {type === 'hashtags' && <><Label text="Hashtags" hint={`${data.tags!.length} in this group. Instagram allows 30 per post.`}><textarea className="field min-h-24 font-normal" placeholder="#design #small_business" value={text} onChange={(e) => setText(e.target.value)} /></Label><Label text="Collection (optional)"><input list="tag-collections" className="field h-9 font-normal" maxLength={60} value={group} onChange={(e) => setGroup(e.target.value)} /><datalist id="tag-collections">{[...new Set(saved.map((s) => s.data.group).filter(Boolean))].map((g) => <option key={g} value={g} />)}</datalist></Label></>}
        {(type === 'caption' || type === 'template') && <Label text="Text"><textarea className="field min-h-36 font-normal" value={text} onChange={(e) => setText(e.target.value)} /></Label>}
        {type === 'template' && <Label text="Link (optional)"><input type="url" className="field h-9 font-normal" value={link} onChange={(e) => setLink(e.target.value)} /></Label>}
        {(type === 'category' || type === 'label') && <fieldset><legend className="mb-1.5 text-[13px] font-medium">Colour</legend><div className="flex gap-2">{COLORS.map((c, i) => <button key={c} type="button" aria-label={`Colour ${i + 1}`} aria-pressed={color === c} onClick={() => setColor(c)} className={cx('size-8 rounded-full', color === c && 'outline-2 outline-offset-2 outline-brand')} style={{ background: c }} />)}</div></fieldset>}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

export default function SavedPage() {
  const { saved, may, reload } = useSocial(), [q, setQ] = useSearchParams(), type = (Object.keys(TYPES) as SavedType[]).find((t) => t === q.get('type')) ?? 'hashtags', [edit, setEdit] = useState<Saved | 'new' | null>(null), [, act] = useAct(), t = TYPES[type]
  const list = saved.filter((s) => s.type === type).sort((a, b) => (a.data.group || '\uffff').localeCompare(b.data.group || '\uffff') || a.name.localeCompare(b.name)), groups = type === 'hashtags' ? [...new Set(list.map((s) => s.data.group ?? ''))] : ['']
  const remove = async (s: Saved) => { if (await askConfirm({ title: `Delete "${s.name}"?`, body: 'Posts that use it keep their text.', confirmLabel: 'Delete', danger: true })) void act(() => send('DELETE', `/social/saved/${s.id}`), 'Deleted').then(reload) }
  return (
    <div>
      <PageHead title="Saved items" note={t.note}>{may('create') && <Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>New {t.one}</Button>}</PageHead>
      <Strip className="mb-5 flex"><div className="min-w-[520px] max-w-2xl grow"><Segmented label="Kind" value={type} onChange={(v) => setQ({ type: v }, { replace: true })} options={(Object.keys(TYPES) as SavedType[]).map((k) => ({ value: k, label: TYPES[k].tab }))} /></div></Strip>
      {list.length ? groups.map((g) => (
        <section key={g} className="mb-6">{groups.length > 1 && <h2 className="mb-2 text-sm font-semibold">{g || 'Not in a collection'}</h2>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.filter((s) => type !== 'hashtags' || (s.data.group ?? '') === g).map((s) => (
            <li key={s.id} data-saved={s.name} className="flex flex-col rounded-2xl border border-line bg-card p-4 text-[13px]"><div className="flex items-center gap-2">{s.data.color && <span className="size-3 rounded-full" style={{ background: s.data.color }} />}<h3 className="min-w-0 flex-1 truncate font-medium">{s.name}</h3>{(type === 'hashtags' || type === 'caption') && <IconButton icon={Copy} size={15} className="size-7" label={`Copy ${s.name}`} onClick={() => void copyText(type === 'caption' ? s.data.text ?? '' : (s.data.tags ?? []).map((x) => `#${x}`).join(' '))} />}{may('create') && <><IconButton icon={Pencil} size={15} className="size-7" label={`Edit ${s.name}`} onClick={() => setEdit(s)} /><IconButton icon={Trash2} size={15} className="size-7" label={`Delete ${s.name}`} onClick={() => void remove(s)} /></>}</div>
              {(s.data.text || s.data.tags) && <p className="mt-1 line-clamp-4 flex-1 whitespace-pre-wrap break-words text-soft">{s.data.text ?? s.data.tags!.map((x) => `#${x}`).join(' ')}</p>}
              {type === 'template' && <div className="mt-3 flex items-center justify-between"><span className="flex gap-1">{s.data.targets?.map((x, i) => <span key={i} title={`${PLATFORMS[x.platform].name}, ${formatOf(x.platform, x.format).name}`}><PlatformMark platform={x.platform} size={18} named /></span>)}</span>{may('create') && <Link to={`/social/new?template=${s.id}`} className="rounded font-medium text-brand-deep hover:underline">Use this template</Link>}</div>}
            </li>))}</ul></section>
      )) : <EmptyState icon={Library} title={`No ${t.one === 'category' ? 'categories' : `${t.one}s`} yet`} body={t.note} action={may('create') ? <Button onClick={() => setEdit('new')}>New {t.one}</Button> : undefined} />}
      {edit && <Edit type={type} item={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
