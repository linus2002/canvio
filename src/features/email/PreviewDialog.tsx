import { ChevronLeft, ChevronRight, Code2, Copy, ExternalLink, Eye, Monitor, Smartphone, Tablet } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton, Modal, Segmented, Spinner } from '@/components/ui'
import { copyText } from '@/features/online/parts'
import type { EmailDoc } from '@/types'
import { errorMessage, formatBytes } from '@/utils'
import { MailFrame } from './MailFrame'
import { build, htmlFile, htmlSource } from './export'
import { asWritten, fill, forPerson, samplePerson } from './merge'
import { nameOfPerson, readPeople } from './people'

/** Widths of real screens. The email itself decides how it fits in them. */
const SCREENS = { computer: 1000, tablet: 768, phone: 375 }
type Screen = keyof typeof SCREENS | 'content'

export function PreviewDialog({ doc, title, onClose }: { doc: EmailDoc; title: string; onClose: () => void }) {
  const [screen, setScreen] = useState<Screen>(() => (innerWidth < 700 ? 'phone' : 'computer')), [view, setView] = useState<'look' | 'html' | 'text'>('look')
  const [people, setPeople] = useState<Awaited<ReturnType<typeof readPeople>> | undefined>(), [who, setWho] = useState(-1), [source, setSource] = useState(''), [bad, setBad] = useState('')
  const box = useRef<HTMLDivElement>(null), [room, setRoom] = useState(0)
  useEffect(() => { let live = true; if (doc.people) void readPeople(doc).then((p) => live && setPeople(p), () => live && setPeople(null)); return () => { live = false } }, [doc])
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setRoom(el.clientWidth)); ro.observe(el); return () => ro.disconnect() }, [view])
  useEffect(() => {
    if (view !== 'html') return
    const stop = new AbortController()
    void htmlSource({ doc, title, tags: 'written', where: 'folder', signal: stop.signal, onProgress: () => undefined }).then(setSource, (e) => { if (!stop.signal.aborted) setBad(errorMessage(e)) })
    return () => stop.abort()
  }, [view, doc, title])
  const person = useMemo(() => (who >= 0 && people ? people.people[who] : samplePerson(doc)), [who, people, doc]), tag = forPerson(person), width = screen === 'content' ? doc.style.width : SCREENS[screen], zoom = room ? Math.min(1, room / width) : 1
  const plain = useMemo(() => (view === 'text' ? build(doc, asWritten, () => '').text : ''), [view, doc])
  const alone = async () => {
    // Opened at once, because a browser blocks windows that appear later.
    const w = window.open('', '_blank')
    try {
      const blob = await htmlFile({ doc, title, tags: 'written', where: 'inside', signal: new AbortController().signal, onProgress: () => undefined }), url = URL.createObjectURL(blob)
      if (w) w.location.href = url; else window.open(url, '_blank')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) { w?.close(); setBad(errorMessage(e)) }
  }
  const total = people?.people.length ?? 0
  return (
    <Modal title="Preview" width={1100} onClose={onClose}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="w-64"><Segmented label="Show" value={view} options={[{ value: 'look', label: 'Email', icon: Eye }, { value: 'html', label: 'HTML', icon: Code2 }, { value: 'text', label: 'Plain text' }]} onChange={setView} /></div>
        {view === 'look' && <label className="text-[13px]"><span className="sr-only">Screen</span><select className="field w-auto" value={screen} onChange={(e) => setScreen(e.target.value as Screen)}><option value="computer">Computer</option><option value="tablet">Tablet (768 pixels)</option><option value="phone">Phone (375 pixels)</option><option value="content">Width of the email ({doc.style.width} pixels)</option></select></label>}
        {view === 'look' && <div className="flex items-center gap-1 text-[13px]">
          {people ? <><IconButton icon={ChevronLeft} label="Previous person" tip="none" disabled={who < 0} onClick={() => setWho(who - 1)} /><label><span className="sr-only">Person</span><select className="field w-44" value={who} onChange={(e) => setWho(Number(e.target.value))}><option value={-1}>Sample person</option>{people.people.slice(0, 500).map((p, i) => <option key={i} value={i}>{nameOfPerson(p, i)}</option>)}{who >= 500 && <option value={who}>{nameOfPerson(people.people[who], who)}</option>}</select></label><IconButton icon={ChevronRight} label="Next person" tip="none" disabled={who >= total - 1} onClick={() => setWho(who + 1)} /></>
            : doc.people && people === undefined ? <Spinner label="Reading the people" /> : <span className="text-soft">For {person.full_name || 'a sample person'}</span>}
        </div>}
        <Button size="sm" icon={ExternalLink} className="ml-auto" onClick={() => void alone()}>Open in a browser tab</Button>
      </div>
      {bad && <p role="alert" className="mb-3 text-[13px] text-danger">{bad}</p>}
      {view === 'look' && <>
        <dl className="mb-3 rounded-lg border border-line px-3 py-2 text-[13px]"><div className="flex gap-2"><dt className="text-soft">Subject</dt><dd className="min-w-0 truncate font-medium" data-testid="preview-subject">{fill(doc, doc.subject, tag, 'subject') || 'No subject'}</dd></div><div className="flex gap-2"><dt className="text-soft">Preview text</dt><dd className="min-w-0 truncate">{fill(doc, doc.preview, tag, 'text') || 'None'}</dd></div></dl>
        <div ref={box} className="overflow-hidden rounded-lg bg-stage">
          {/* The frame keeps the width of the real screen and is only drawn smaller, so the layout is the one readers get. */}
          <div className="mx-auto" style={{ width: width * zoom }}><div style={{ width, zoom }}><MailFrame doc={doc} width={width} person={person} label="Preview of the email" className="max-w-none!" /></div></div>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-soft">{screen === 'phone' ? <Smartphone size={13} /> : screen === 'tablet' ? <Tablet size={13} /> : <Monitor size={13} />}{width} pixels wide{zoom < 1 && `, shown at ${Math.round(zoom * 100)}%`}. Email programs differ a little, so send yourself a test too.</p>
      </>}
      {view === 'html' && (source ? <><div className="mb-2 flex items-center justify-between text-[13px] text-soft"><span>{formatBytes(new TextEncoder().encode(source).length)} without pictures</span><Button size="sm" icon={Copy} onClick={() => void copyText(source, 'HTML copied')}>Copy</Button></div><pre tabIndex={0} aria-label="HTML of the email" className="thin-scroll max-h-[60dvh] overflow-auto rounded-lg bg-[#1d1428] p-4 font-mono text-xs leading-relaxed text-[#efe6f8]">{source}</pre></> : !bad && <Spinner label="Writing the HTML" />)}
      {view === 'text' && <pre tabIndex={0} aria-label="Plain text of the email" className="thin-scroll max-h-[60dvh] overflow-auto whitespace-pre-wrap rounded-lg border border-line p-4 font-mono text-xs leading-relaxed">{plain}</pre>}
    </Modal>
  )
}
