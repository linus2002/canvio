import { ArrowDown, ArrowUp, Check, ImagePlus, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { canGrade } from '@shared/player.mjs'
import { Button, IconButton, NumberField, Segmented, Slider, Toggle } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { pageName } from '@/editor/pages/layout'
import type { AskOption, BarRow, BlockSpec, FlashCard, PageDoc, QuestionBlock, QuestionType } from '@/types'
import { cx, uid } from '@/utils'
import { QUESTION_TYPES, asType, choosing, gradable, lacks, option, questionsIn } from './ask'
import { FilePick, Row, Typed, useChanging } from './fields'

/* The settings of questions, results, cards, panels, numbers, charts and progress lists. */

type Worded = Exclude<BlockSpec, { kind: 'video' } | { kind: 'audio' }>
type Put<B> = (patch: Partial<B>) => void

/** One line of a list. Its words are kept when leaving it, like in every other field. */
function Line({ label, value, onCommit, placeholder, className }: { label: string; value: string; onCommit: (v: string) => void; placeholder?: string; className?: string }) {
  return <div className={cx('min-w-0 flex-1 [&_span]:sr-only [&_span]:mb-0', className)}><Typed label={label} value={value} placeholder={placeholder} max={500} onCommit={onCommit} /></div>
}
const swap = <T,>(list: T[], i: number, j: number): T[] => { const a = [...list]; [a[i], a[j]] = [a[j], a[i]]; return a }

function Choices({ b, put }: { b: QuestionBlock; put: Put<QuestionBlock> }) {
  const list = b.options ?? [], single = b.type !== 'many', sorting = b.type === 'order', [open, setOpen] = useState<string | null>(null)
  const save = (options: AskOption[]) => put({ options }), patch = (id: string, p: Partial<AskOption>) => save(list.map((o) => (o.id === id ? { ...o, ...p } : o)))
  const mark = (o: AskOption) => save(list.map((x) => ({ ...x, right: single ? x.id === o.id || undefined : (x.id === o.id ? !x.right : !!x.right) || undefined })))
  return <div>
    <p className="mb-1 text-[13px] text-soft">{sorting ? 'In the right order. People get them mixed.' : b.graded ? `Choices. Mark ${single ? 'the right one' : 'all that are right'}.` : 'Choices'}</p>
    <ul className="space-y-1.5">{list.map((o, i) => <li key={o.id}>
      <div className="flex items-center gap-1">
        {!sorting && b.graded && <button type="button" role={single ? 'radio' : 'checkbox'} aria-checked={!!o.right} aria-label={`${o.text || `Choice ${i + 1}`} is right`} title="Right answer" onClick={() => mark(o)} className={cx('grid size-6 shrink-0 place-items-center border', single ? 'rounded-full' : 'rounded-md', o.right ? 'border-good bg-good-tint text-good' : 'border-field text-transparent hover:text-soft')}><Check size={13} strokeWidth={3} /></button>}
        <Line label={`Choice ${i + 1}`} value={o.text} placeholder={`Choice ${i + 1}`} onCommit={(text) => patch(o.id, { text })} />
        {sorting && <><IconButton size={14} icon={ArrowUp} label={`Move choice ${i + 1} up`} tip="none" disabled={!i} onClick={() => save(swap(list, i, i - 1))} /><IconButton size={14} icon={ArrowDown} label={`Move choice ${i + 1} down`} tip="none" disabled={i === list.length - 1} onClick={() => save(swap(list, i, i + 1))} /></>}
        {(b.type === 'one' || b.type === 'many') && <IconButton size={14} icon={ImagePlus} label={o.assetId ? `Picture of choice ${i + 1}` : `Add a picture to choice ${i + 1}`} tip="none" active={!!o.assetId} aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)} />}
        <IconButton size={14} icon={Trash2} label={`Remove choice ${i + 1}`} tip="none" disabled={list.length <= 2} onClick={() => save(list.filter((x) => x.id !== o.id))} />
      </div>
      {open === o.id && <div className="my-2 rounded-lg border border-line p-2.5"><FilePick label={`Picture of choice ${i + 1}`} type="image" value={o.assetId} onPick={(assetId) => patch(o.id, { assetId })} /></div>}
    </li>)}</ul>
    <Button size="sm" icon={Plus} className="mt-2" disabled={list.length >= 20} onClick={() => save([...list, option('')])}>Add a choice</Button>
  </div>
}

function When({ id, b, pages, put }: { id: string; b: QuestionBlock; pages: PageDoc[]; put: Put<QuestionBlock> }) {
  // Only questions that come before this one, so nothing can wait for itself.
  const all = questionsIn(pages), others = all.slice(0, Math.max(0, all.findIndex((q) => q.id === id))), on = all.find((q) => q.id === b.when?.id)
  if (!others.length && !b.when) return null
  return <div className="space-y-2">
    <Row label="Ask it"><select className="field" value={on?.id ?? ''} onChange={(e) => put({ when: e.target.value ? { id: e.target.value } : undefined })}><option value="">Always</option>{[...others, ...(on && !others.includes(on) ? [on] : [])].map((q) => <option key={q.id} value={q.id}>{`Only after: ${q.b.title || 'Question'} (${pageName(q.page, pages.indexOf(q.page))})`}</option>)}</select></Row>
    {on && (choosing(on.b.type) ? <Row label="and the answer was"><select className="field" value={b.when?.is ?? ''} onChange={(e) => put({ when: { id: on.id, ...(e.target.value ? { is: e.target.value } : {}) } })}><option value="">Anything</option>{on.b.options?.map((o) => <option key={o.id} value={o.id}>{o.text || 'Picture'}</option>)}</select></Row>
      : ['short', 'number'].includes(on.b.type) ? <Typed label="and the answer was" value={b.when?.is ?? ''} placeholder="Anything" max={200} onCommit={(is) => put({ when: { id: on.id, ...(is ? { is } : {}) } })} /> : null)}
  </div>
}

function Question({ id, b, pages, put }: { id: string; b: QuestionBlock; pages: PageDoc[]; put: Put<QuestionBlock> }) {
  const marks = canGrade(b), pairs = b.pairs ?? []
  return <>
    <Row label="Kind of question"><select className="field" value={b.type} onChange={(e) => put(asType(b, e.target.value as QuestionType))}>{(['Choosing', 'Writing', 'Sorting'] as const).map((g) => <optgroup key={g} label={g}>{QUESTION_TYPES.filter((t) => t.group === g).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</optgroup>)}</select></Row>
    <Typed long label="Question" value={b.title} max={500} onCommit={(title) => put({ title })} />
    <Typed label="Small text below it" value={b.hint ?? ''} placeholder="None" max={300} onCommit={(hint) => put({ hint: hint || undefined })} />
    {gradable(b.type) && <Toggle label="Has a right answer" hint="Counts for points in the result" checked={b.graded} onChange={(graded) => put(asType({ ...b, graded }, b.type))} />}
    {(choosing(b.type) || b.type === 'order') && <Choices b={b} put={put} />}
    {b.type === 'match' && <div><p className="mb-1 text-[13px] text-soft">What belongs together</p><ul className="space-y-1.5">{pairs.map((p, i) => <li key={p.id} className="flex items-center gap-1"><Line label={`Left side of pair ${i + 1}`} value={p.left} onCommit={(left) => put({ pairs: pairs.map((x) => (x.id === p.id ? { ...x, left } : x)) })} /><Line label={`Right side of pair ${i + 1}`} value={p.right} onCommit={(right) => put({ pairs: pairs.map((x) => (x.id === p.id ? { ...x, right } : x)) })} /><IconButton size={14} icon={Trash2} label={`Remove pair ${i + 1}`} tip="none" disabled={pairs.length <= 2} onClick={() => put({ pairs: pairs.filter((x) => x.id !== p.id) })} /></li>)}</ul><Button size="sm" icon={Plus} className="mt-2" disabled={pairs.length >= 20} onClick={() => put({ pairs: [...pairs, { id: uid(), left: '', right: '' }] })}>Add a pair</Button></div>}
    {b.type === 'blanks' && <div><Typed long label="Text with gaps" value={b.text ?? ''} max={3000} onCommit={(text) => put({ text })} /><p className="mt-1 text-xs text-soft">Put each missing word in square brackets. Use a line for other right words: [gray|grey].</p></div>}
    {marks && (b.type === 'short' || b.type === 'number') && <div><Typed long label="Right answers, one on each line" value={(b.answers ?? []).join('\n')} max={2000} onCommit={(v) => put({ answers: v.split('\n').map((x) => x.trim()).filter(Boolean) })} />{b.type === 'short' && <p className="mt-1 text-xs text-soft">Capital letters and extra spaces make no difference.</p>}</div>}
    {b.type === 'number' && <div className="grid grid-cols-2 gap-2"><Typed label="Smallest" value={b.min === undefined ? '' : String(b.min)} placeholder="Any" check={(v) => (v && !Number.isFinite(Number(v)) ? 'Write a number' : null)} onCommit={(v) => put({ min: v && Number.isFinite(Number(v)) ? Number(v) : undefined })} /><Typed label="Largest" value={b.max === undefined ? '' : String(b.max)} placeholder="Any" check={(v) => (v && !Number.isFinite(Number(v)) ? 'Write a number' : null)} onCommit={(v) => put({ max: v && Number.isFinite(Number(v)) ? Number(v) : undefined })} /></div>}
    {marks && <><NumberField label="Points" value={b.points} min={0} max={1000} onCommit={(points) => put({ points })} />
      <Toggle label="Say right away if it is right" hint={b.tell ? 'A Check button shows the answer. It then stays as it is.' : 'People see it only in the result'} checked={b.tell} onChange={(tell) => put({ tell })} />
      <Typed label="Said to a right answer" value={b.yes ?? ''} placeholder="That is right." max={300} onCommit={(yes) => put({ yes: yes || undefined })} />
      <Typed label="Said to a wrong answer" value={b.no ?? ''} placeholder="Not quite." max={300} onCommit={(no) => put({ no: no || undefined })} />
      <Typed long label="Explanation" value={b.why ?? ''} max={1000} onCommit={(why) => put({ why: why || undefined })} /></>}
    <Toggle label="Must be answered" checked={b.required} onChange={(required) => put({ required })} />
    {choosing(b.type) && <Toggle label="Mix the choices" hint="In another order for everybody" checked={b.shuffle} onChange={(shuffle) => put({ shuffle })} />}
    <When {...{ id, b, pages, put }} />
  </>
}

function Entries<T extends { id: string }>({ list, one, make, save, children, max = 100 }: { list: T[]; one: string; make: () => T; save: (l: T[]) => void; children: (x: T, n: number, patch: (p: Partial<T>) => void) => React.ReactNode; max?: number }) {
  return <div><ul className="space-y-3">{list.map((x, i) => <li key={x.id} aria-label={`${one} ${i + 1}`} className="space-y-2 rounded-xl border border-line p-3">
    <div className="flex items-center"><span className="mr-auto text-xs font-medium text-soft">{`${one} ${i + 1}`}</span><IconButton size={14} icon={ArrowUp} label={`Move ${one.toLowerCase()} ${i + 1} up`} tip="none" disabled={!i} onClick={() => save(swap(list, i, i - 1))} /><IconButton size={14} icon={ArrowDown} label={`Move ${one.toLowerCase()} ${i + 1} down`} tip="none" disabled={i === list.length - 1} onClick={() => save(swap(list, i, i + 1))} /><IconButton size={14} icon={Trash2} label={`Remove ${one.toLowerCase()} ${i + 1}`} tip="none" disabled={list.length <= 1} onClick={() => save(list.filter((y) => y.id !== x.id))} /></div>
    {children(x, i, (p) => save(list.map((y) => (y.id === x.id ? { ...y, ...p } : y))))}</li>)}</ul>
    <Button size="sm" icon={Plus} className="mt-2" disabled={list.length >= max} onClick={() => save([...list, make()])}>{`Add a ${one.toLowerCase()}`}</Button></div>
}

export function WordedFields({ b: given, id, pages }: { b: Worded; id: string; pages: PageDoc[] }) {
  const [b, put] = useChanging(given, id), missing = lacks(b, pages)
  const names: Record<Worded['kind'], string> = { question: 'Question', finish: 'Finish and result', flash: 'Flashcards', fold: 'Fold-out panels', stat: 'Counting number', chart: 'Chart to explore', path: 'Progress list' }
  return <section className="space-y-4">
    <h3 className="text-[13px] font-medium">{names[b.kind]}</h3>
    {missing && <p role="status" className="flex items-center gap-1.5 rounded-lg bg-warn-tint px-3 py-2 text-xs text-warn"><TriangleAlert size={13} className="shrink-0" />{missing}</p>}
    {b.kind === 'question' ? <Question {...{ id, b, pages }} put={put} /> : <Typed label={b.kind === 'stat' ? 'What the number is about' : 'Title'} value={b.title} max={200} onCommit={(title) => put({ title })} />}
    {b.kind === 'finish' && <>
      <Typed label="Words on the button" value={b.button} max={60} onCommit={(button) => put({ button: button || 'Finish' })} />
      <Typed long label="Said at the end" value={b.thanks} max={500} onCommit={(thanks) => put({ thanks })} />
      <Typed label="Said to people who pass" value={b.passed ?? ''} placeholder="You passed" max={300} onCommit={(passed) => put({ passed: passed || undefined })} />
      <Typed label="Said to people who do not pass" value={b.failed ?? ''} placeholder="What is needed to pass" max={300} onCommit={(failed) => put({ failed: failed || undefined })} />
      <p className="text-xs text-soft">Nothing is selected on the page? Then this panel has the passing score and the time limit.</p>
      <Toggle label="Show the right answers at the end" checked={b.review} onChange={(review) => put({ review })} />
      <Toggle label="People can try again" checked={b.again} onChange={(again) => put({ again })} /></>}
    {b.kind === 'flash' && <><Entries list={b.cards} one="Card" make={(): FlashCard => ({ id: uid(), front: '', back: '' })} save={(cards) => put({ cards })}>{(c, _, patch) => <><Typed label="Front" value={c.front} max={500} onCommit={(front) => patch({ front })} /><Typed label="Back" value={c.back} max={500} onCommit={(back) => patch({ back })} /><details className="text-[13px]"><summary className="cursor-pointer text-soft">Picture on the front</summary><div className="mt-2"><FilePick label="Picture" type="image" value={c.assetId} onPick={(assetId) => patch({ assetId })} /></div></details></>}</Entries>
      <Toggle label="Mix the cards" checked={b.shuffle} onChange={(shuffle) => put({ shuffle })} /></>}
    {b.kind === 'fold' && <><Entries list={b.items} one="Panel" max={30} make={() => ({ id: uid(), title: 'New panel', text: '' })} save={(items) => put({ items })}>{(c, _, patch) => <><Typed label="Always visible" value={c.title} max={300} onCommit={(title) => patch({ title })} /><Typed long label="Shown when it is opened" value={c.text} max={3000} onCommit={(text) => patch({ text })} /></>}</Entries>
      <Toggle label="One open at a time" checked={b.single} onChange={(single) => put({ single })} /></>}
    {b.kind === 'stat' && <><div className="grid grid-cols-2 gap-2"><NumberField label="Number" value={b.value} digits={4} onCommit={(value) => put({ value })} /><NumberField label="Counts from" value={b.from} digits={4} onCommit={(from) => put({ from })} /><Typed label="Before it" value={b.before} placeholder="$" max={12} onCommit={(before) => put({ before })} /><Typed label="After it" value={b.after} placeholder="%" max={12} onCommit={(after) => put({ after })} /></div>
      <Slider label="Decimals" min={0} max={4} value={b.decimals} onChange={(decimals) => put({ decimals })} /><Slider label="Seconds to count" min={0} max={6} step={0.5} value={b.seconds} onChange={(seconds) => put({ seconds })} /></>}
    {b.kind === 'chart' && <><Segmented label="Kind of chart" value={b.shape} onChange={(shape) => put({ shape })} options={[{ value: 'column', label: 'Standing' }, { value: 'bar', label: 'Lying' }]} />
      <Entries list={b.rows} one="Bar" max={12} make={(): BarRow => ({ id: uid(), label: 'New', value: 100 })} save={(rows) => put({ rows })}>{(c, _, patch) => <><div className="grid grid-cols-2 gap-2"><Typed label="Name" value={c.label} max={80} onCommit={(label) => patch({ label })} /><NumberField label="Value" value={c.value} min={0} digits={4} onCommit={(value) => patch({ value })} /></div><Typed long label="Shown when someone points at it" value={c.note ?? ''} max={300} onCommit={(note) => patch({ note: note || undefined })} /></>}</Entries>
      <Typed label="After each value" value={b.unit} placeholder="%" max={12} onCommit={(unit) => put({ unit })} /></>}
    {b.kind === 'path' && <><Segmented label="What it lists" value={b.by} onChange={(by) => put({ by })} options={[{ value: 'section', label: 'Sections' }, { value: 'page', label: 'Pages' }]} /><p className="text-xs text-soft">Something is done when its pages have been seen and their questions answered. Give pages a section in this panel when nothing is selected.</p></>}
    <div className="space-y-3 border-t border-line pt-4"><div className="flex flex-wrap gap-2"><PaintButton solidOnly label="Accent" value={{ type: 'color', color: b.color }} onChange={(p) => p?.type === 'color' && put({ color: p.color })} /><PaintButton solidOnly label="Background" value={{ type: 'color', color: b.fill }} onChange={(p) => p?.type === 'color' && put({ fill: p.color })} /><PaintButton solidOnly label="Text" value={{ type: 'color', color: b.ink }} onChange={(p) => p?.type === 'color' && put({ ink: p.color })} /></div>
      <Slider label="Text size" min={12} max={120} value={b.size} onChange={(size) => put({ size })} /><Slider label="Rounded corners" min={0} max={80} value={Math.round(b.radius)} onChange={(radius) => put({ radius })} /></div>
  </section>
}
