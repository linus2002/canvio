import { Upload } from 'lucide-react'
import { useState } from 'react'
import { Button, Modal, Toggle } from '@/components/ui'
import { categoryOf } from '@/features/discover/categories'
import { toast } from '@/stores/ui'
import { errorMessage } from '@/utils'
import { EMPTY, KINDS, LICENCES, addItem, nameFrom, type Facts } from './files'
import type { FoundType, Look, Tier } from '@/features/discover/types'

const LOOKS: [Look | '', string][] = [['', 'Not set'], ['flat', 'Flat'], ['outline', 'Outline'], ['3d', '3D'], ['gradient', 'Gradient'], ['cartoon', 'Cartoon'], ['minimal', 'Minimalist'], ['hand', 'Hand drawn'], ['retro', 'Retro'], ['photo', 'Photo']]
const TIERS: [Tier, string][] = [['free', 'Free'], ['premium', 'Premium'], ['subscription', 'Subscription only'], ['licensed', 'Licensed one by one']]
const ACCEPT: Partial<Record<FoundType, string>> = { video: '.mp4,.webm', audio: '.mp3,.wav', icon: '.svg' }
const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => <label className="block text-[13px]"><span className="mb-1 block font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-soft">{hint}</span>}</label>

/** Adds files to the shared collection, or changes what is said about one that is there. */
export function ItemForm({ start, admin, onClose, onSave }: { start?: Facts; admin: boolean; onClose: () => void; onSave: (changed?: Facts) => void | Promise<void> }) {
  const [f, setF] = useState<Facts>(start ?? EMPTY), [files, setFiles] = useState<File[]>([]), [at, setAt] = useState<number | null>(null), [problems, setProblems] = useState<string[]>([]), [mine, setMine] = useState(false)
  const set = <K extends keyof Facts>(k: K, v: Facts[K]) => setF((s) => ({ ...s, [k]: v }))
  const known = LICENCES.find((l) => l.name === f.licence), other = !known && !!f.licence, many = files.length > 1, topics = categoryOf(f.type).topics.filter((t) => !t.type && !t.look)
  const ready = !!f.licence.trim() && (start ? !!f.name.trim() : files.length > 0) && (admin || mine)
  const save = async () => {
    if (start) { setAt(0); try { await onSave(f) } catch (e) { setProblems([errorMessage(e)]) } finally { setAt(null) } return }
    const failed: string[] = []
    let done = 0
    for (const [i, file] of files.entries()) { setAt(i); try { await addItem(file, { ...f, name: many || !f.name.trim() ? nameFrom(file.name) : f.name }); done++ } catch (e) { failed.push(errorMessage(e)) } }
    setAt(null)
    if (done) { toast(admin ? `${done === 1 ? 'One element' : `${done} elements`} added` : 'Thank you. An administrator will look at it.', 'success'); await onSave() }
    if (failed.length) setProblems(failed); else onClose()
  }
  return (
    <Modal title={start ? 'Edit element' : admin ? 'Add elements' : 'Suggest an element'} width={600} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!ready || at !== null} onClick={() => void save()}>{at !== null ? (many ? `Sending ${at + 1} of ${files.length}` : 'Saving') : start ? 'Save' : admin ? 'Add' : 'Send'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {!start && !admin && <p className="text-[13px] text-soft sm:col-span-2">An administrator looks at it first. After that, everyone who uses this CANVIO can find it.</p>}
        <Field label="Category"><select className="field" value={f.type} onChange={(e) => { setF((s) => ({ ...s, type: e.target.value as FoundType, group: '' })); setFiles([]) }}>{KINDS.map((k) => <option key={k} value={k}>{categoryOf(k).title}</option>)}</select></Field>
        <Field label="Subcategory"><select className="field" value={f.group} onChange={(e) => set('group', e.target.value)}><option value="">None</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
        {!start && <div className="sm:col-span-2"><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-field px-4 py-4 text-[13px] focus-within:outline-2 focus-within:outline-brand hover:bg-ground"><Upload size={18} className="shrink-0 text-brand-deep" /><span className="min-w-0 flex-1 truncate">{files.length ? (many ? `${files.length} files chosen` : files[0].name) : 'Choose files'}</span><input type="file" multiple={admin} className="sr-only" accept={ACCEPT[f.type] ?? '.svg,.png,.jpg,.jpeg,.webp,.gif'} onChange={(e) => { setProblems([]); setFiles([...(e.target.files ?? [])]) }} /></label></div>}
        {!many && <div className="sm:col-span-2"><Field label="Name" hint={start ? undefined : 'Left empty, the name of the file is used.'}><input className="field" maxLength={120} value={f.name} onChange={(e) => set('name', e.target.value)} /></Field></div>}
        <div className="sm:col-span-2"><Field label="Search words" hint="Separate them with spaces."><input className="field" maxLength={500} value={f.tags} onChange={(e) => set('tags', e.target.value)} /></Field></div>
        <Field label="Style"><select className="field" value={f.look} onChange={(e) => set('look', e.target.value as Look | '')}>{LOOKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Made by"><input className="field" maxLength={120} value={f.author} onChange={(e) => set('author', e.target.value)} /></Field>
        <Field label="Licence"><select className="field" value={known ? known.name : other ? 'other' : ''} onChange={(e) => { const l = LICENCES.find((x) => x.name === e.target.value); setF((s) => (l ? { ...s, licence: l.name, licenceUrl: l.url, credit: l.credit } : { ...s, licence: e.target.value ? 'Other licence' : '', licenceUrl: '' })) }}><option value="" disabled>Choose one</option>{LICENCES.map((l) => <option key={l.name}>{l.name}</option>)}<option value="other">Another licence</option></select></Field>
        <Field label="Where it is from"><input className="field" type="url" placeholder="https://" maxLength={500} value={f.page} onChange={(e) => set('page', e.target.value)} /></Field>
        {other && <><Field label="Name of the licence"><input className="field" maxLength={120} value={f.licence} onChange={(e) => set('licence', e.target.value || ' ')} /></Field><Field label="Link to the licence"><input className="field" type="url" placeholder="https://" maxLength={500} value={f.licenceUrl} onChange={(e) => set('licenceUrl', e.target.value)} /></Field></>}
        <div className="space-y-3 sm:col-span-2">
          <Toggle label="The maker has to be named" checked={f.credit} onChange={(v) => set('credit', v)} />
          {admin && <Toggle label="Feature it on the first page" checked={f.featured} onChange={(v) => set('featured', v)} />}
          {!start && !admin && <Toggle label="I made this, or its licence lets me share it" checked={mine} onChange={setMine} />}
        </div>
        {admin && <Field label="Plan" hint="Only a label for now. Nothing is sold, so everyone can use it."><select className="field" value={f.tier} onChange={(e) => set('tier', e.target.value as Tier)}>{TIERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>}
      </div>
      {problems.length > 0 && <ul role="alert" className="mt-4 space-y-1 rounded-lg bg-ground px-3 py-2 text-[13px]">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
    </Modal>
  )
}
