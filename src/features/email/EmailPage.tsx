import { ClipboardCheck, CopyPlus, Download, Eye, FileDown, FilePlus2, History, LayoutTemplate, Menu as MenuIcon, MessageSquare, Redo2, Send, Share2, Trash2, Undo2 } from 'lucide-react'
import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { Button, IconButton, Logo, Menu, MenuDivider, MenuItem, Modal, PageLoader } from '@/components/ui'
import { ThemeItems } from '@/components/ui/ThemePicker'
import { SaveState, TitleField } from '@/editor/toolbar/TopBar'
import { joinWorkspace } from '@/features/assets/workspace'
import { MissingProject, OnlineGate } from '@/features/online/OnlineGate'
import { Company, WholeComments } from '@/features/online/WholeParts'
import { useWhole, windowLeft } from '@/features/online/whole'
import { designPath } from '@/features/projects/actions'
import { CreateDialog } from '@/features/projects/CreateDialog'
import { useAgain, useTitle } from '@/hooks'
import { isPicture } from '@/services/assets'
import { loadDesignFonts } from '@/services/fonts'
import { downloadPackage } from '@/services/packageFile'
import { holdProject } from '@/stores/cloud'
import { duplicateDesign, trashDesign, useLibrary } from '@/stores/library'
import { useProfile } from '@/stores/profile'
import { askConfirm, toast, useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { cx, errorMessage, isControl, isTyping } from '@/utils'
import { Canvas } from './Canvas'
import { Inspector } from './Inspector'
import { Panels } from './Panels'
import { ReviewButton, ReviewDialog } from './Review'
import { MailBar } from './TextTools'
import { FieldMenu } from './controls'
import { useIssues } from './issues'
import { settleArt } from './pictures'
import { closeEmail, copyBlock, duplicate, leaveEmail, openEmail, pasteBlock, redo, remove, rename, saveNow, select, setDoc, step, undo, useMail, usePick, putPictures } from './store'
import type { EmailTemplate } from './templates'

const HistoryDialog = lazy(() => import('@/features/online/HistoryDialog'))
const ShareDialog = lazy(() => import('@/features/collaboration/ShareDialog').then((m) => ({ default: m.ShareDialog })))
const PreviewDialog = lazy(() => import('./PreviewDialog').then((m) => ({ default: m.PreviewDialog })))
const DownloadDialog = lazy(() => import('./DownloadDialog').then((m) => ({ default: m.DownloadDialog })))
const SendDialog = lazy(() => import('./SendDialog').then((m) => ({ default: m.SendDialog })))
const TemplateGrid = lazy(() => import('./TemplateGrid').then((m) => ({ default: m.TemplateGrid })))

/** What an inbox shows before the email is opened. */
function Envelope() {
  const { subject, preview } = usePick((s) => ({ subject: s.doc.subject, preview: s.doc.preview })), rows = { subject: useRef<HTMLInputElement>(null), preview: useRef<HTMLInputElement>(null) }
  const put = (k: 'subject' | 'preview', v: string) => setDoc({ [k]: v }, k)
  const insert = (k: 'subject' | 'preview', tag: string) => { const el = rows[k].current!, from = el.selectionStart ?? el.value.length, to = el.selectionEnd ?? from, v = el.value; put(k, `${v.slice(0, from)}${tag}${v.slice(to)}`); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(from + tag.length, from + tag.length) }) }
  return (
    <div className="mx-auto mb-14 w-full max-w-[680px] rounded-xl border border-line bg-card text-[13px]">
      {([['subject', 'Subject', subject, 'What the email is about', 200], ['preview', 'Preview text', preview, 'The line an inbox shows after the subject', 200]] as const).map(([k, label, v, hint, max], i) => (
        <div key={k} className={cx('flex items-center gap-2 py-0.5 pl-4 pr-1', i > 0 && 'border-t border-line')}><label htmlFor={`mail-${k}`} className="w-22 shrink-0 text-soft">{label}</label><input ref={rows[k]} id={`mail-${k}`} className="h-9 min-w-0 flex-1 rounded bg-transparent px-1 font-medium" placeholder={hint} maxLength={max} value={v} onFocus={() => select(null)} onChange={(e) => put(k, e.target.value)} /><FieldMenu compact label={`Insert a field in the ${label.toLowerCase()}`} onPick={(t) => insert(k, t)} /></div>))}
    </div>
  )
}

export default function EmailPage() {
  const { id = '' } = useParams(), design = useLibrary((s) => s.designs.find((d) => d.id === id))
  const [missing, setMissing] = useState(false), again = useAgain(id, () => useMail.getState().status === 'saved')
  useEffect(() => setMissing(false), [id])
  if (design && design.kind !== 'email') return <Navigate to={designPath(design)} replace />
  if (!design || missing) return <MissingProject id={id} what="email" />
  return <OnlineGate design={design}><Studio key={again} id={id} setMissing={setMissing} /></OnlineGate>
}

type Dialog = 'export' | 'share' | 'review' | 'history' | 'preview' | 'send' | 'templates' | null
function Studio({ id, setMissing }: { id: string; setMissing: (m: boolean) => void }) {
  const go = useNavigate(), design = useLibrary((s) => s.designs.find((d) => d.id === id)), { title, status, open, doc, past, future, settings } = usePick((s) => ({ title: s.title, status: s.status, open: s.id, doc: s.doc, past: s.past.length > 0, future: s.future.length > 0, settings: s.settings }))
  const createOpen = useUi((s) => s.createOpen), account = useWorkspace((s) => s.phase !== 'off' && s.phase !== 'checking'), sent = useWhole((s) => s.sent)
  const [dialog, setDialog] = useState<Dialog>(() => windowLeft(id)), [comments, setComments] = useState(false), [busy, setBusy] = useState(''), issues = useIssues(doc), close = () => setDialog(null)
  useEffect(() => { if (sent && useMail.getState().status === 'offline') useMail.setState({ status: 'saved' }) }, [sent])
  useTitle(title || 'Email')
  useEffect(() => holdProject(id), [id])
  useEffect(() => joinWorkspace({ label: 'Add to email', accepts: isPicture, insert: (l) => putPictures(l) }), [])
  useEffect(() => {
    let live = true
    setMissing(false)
    void loadDesignFonts().catch(() => undefined).then(() => (live ? openEmail(id) : true)).then((ok) => { if (live && !ok) setMissing(true) }, () => live && setMissing(true))
    addEventListener('pagehide', leaveEmail)
    return () => { live = false; removeEventListener('pagehide', leaveEmail); closeEmail() }
  }, [id, setMissing])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, { selected, typing } = useMail.getState(), run = (fn: () => void) => { e.preventDefault(); fn() }
      const inMail = !!(e.target as Element).closest?.('.mail-canvas')
      if (mod && k === 's') return run(() => void saveNow())
      if (mod && e.shiftKey && k === 'e') return run(() => setDialog('export'))
      if (mod && k === 'k' && typing) return run(() => document.getElementById('mail-link')?.click())
      // Words share the undo of the email, also while typing them.
      if (mod && (k === 'z' || k === 'y') && (inMail || !isTyping(e.target) || isControl(e.target))) return run(k === 'y' || e.shiftKey ? redo : undo)
      if (k === 'escape' && (inMail || !isTyping(e.target) || isControl(e.target))) return typing ? select(typing) : select(null)
      if (isTyping(e.target) || inMail && typing) return
      if (mod && k === 'v') return run(pasteBlock)
      if (!selected) return
      // Keys on a button or a menu belong to that control.
      if (mod && k === 'd') run(() => duplicate(selected))
      else if (mod && k === 'c' && !String(getSelection())) run(() => copyBlock(selected))
      else if (k === 'delete' || k === 'backspace') run(() => remove(selected))
      else if (e.altKey && (k === 'arrowup' || k === 'arrowdown')) run(() => step(selected, k === 'arrowup' ? -1 : 1))
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  if (open !== id) return <PageLoader label="Opening email" />
  const copy = async () => { await saveNow(); const d = await duplicateDesign(id); if (d) { void go(designPath(d)); toast('You are now editing the copy', 'success') } }
  const pack = async () => { await saveNow(); const d = useLibrary.getState().designs.find((x) => x.id === id); if (d) await downloadPackage(d).catch((e) => toast(errorMessage(e), 'error')) }
  const template = async (t: EmailTemplate) => {
    if (doc.blocks.length && !(await askConfirm({ title: 'Replace this email?', body: `"${t.name}" takes the place of what is here now. You can undo it.`, confirmLabel: 'Use the template' }))) return
    setBusy(t.id)
    try { const next = await settleArt(t.make()); setDoc({ ...next, people: doc.people, pictures: doc.pictures }, ''); select(null); useProfile.getState().countUse(t.id); close() } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy('') }
  }
  const errors = issues.filter((i) => i.level === 'error').length, warnings = issues.filter((i) => i.level === 'warning').length
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="brand-bar relative z-30 flex h-14 shrink-0 items-center gap-1 px-2 sm:gap-1.5 sm:px-3">
        <Link to="/" aria-label="CANVIO home" className="mr-1 rounded-lg"><Logo compact /></Link>
        <Menu width={252} trigger={({ open: o, toggle }) => <IconButton icon={MenuIcon} label="File menu" aria-expanded={o} onClick={toggle} />}>
          <MenuItem icon={FilePlus2} onSelect={() => useUi.getState().setCreateOpen(true)}>New design</MenuItem>
          <MenuItem icon={LayoutTemplate} onSelect={() => setDialog('templates')}>Choose a template</MenuItem>
          <MenuItem icon={CopyPlus} onSelect={() => void copy()}>Make a copy</MenuItem>
          <MenuItem icon={FileDown} onSelect={() => void pack()}>Save as .canvio file</MenuItem>
          <MenuItem icon={Download} hint="Ctrl Shift E" onSelect={() => setDialog('export')}>Download</MenuItem>
          <MenuItem icon={Send} onSelect={() => setDialog('send')}>Send to a service</MenuItem>
          <MenuItem icon={Share2} onSelect={() => setDialog('share')}>Share</MenuItem>
          {design?.online && <MenuItem icon={ClipboardCheck} onSelect={() => setDialog('review')}>Review</MenuItem>}
          {account && <MenuItem icon={History} onSelect={() => void saveNow().then(() => setDialog('history'))}>History</MenuItem>}
          <MenuDivider />
          {(!design?.online || design.online.level === 'manage') && <MenuItem icon={Trash2} danger onSelect={() => void saveNow().then(() => trashDesign(id)).then(() => go('/emails'))}>Delete email</MenuItem>}
          <ThemeItems />
        </Menu>
        <TitleField value={title} onCommit={rename} />
        <IconButton icon={Undo2} label="Undo" disabled={!past} onClick={undo} /><IconButton icon={Redo2} label="Redo" disabled={!future} onClick={redo} />
        <SaveState status={status} />
        <div className="ml-auto flex items-center gap-1.5">
          <Company />
          {design?.online && <IconButton icon={MessageSquare} label="Comments" active={comments} onClick={() => setComments(!comments)} />}
          <span className="max-sm:hidden"><ReviewButton id={id} before={saveNow} /></span>
          <Button size="sm" className="h-9 max-lg:px-2.5" aria-label="Preview" onClick={() => setDialog('preview')}><Eye size={15} /><span className="hidden lg:inline">Preview</span></Button>
          <Button size="sm" className="h-9 max-lg:px-2.5 max-sm:hidden" aria-label="Share" onClick={() => setDialog('share')}><Share2 size={15} /><span className="hidden lg:inline">Share</span></Button>
          <Button size="sm" variant="primary" className="h-9 max-sm:px-2.5" aria-label="Download" onClick={() => setDialog('export')}><Download size={15} /><span className="hidden sm:inline">Download</span></Button>
        </div>
      </header>
      <MailBar errors={errors} warnings={warnings} />
      <div className="relative flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <Panels issues={issues} />
        {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- Escape does the same */}
        <main className="thin-scroll min-h-0 min-w-0 flex-1 overflow-auto p-4 md:p-6" style={{ background: doc.style.page }} onClick={(e) => { if (!(e.target as Element).closest('.mail-canvas,[role=toolbar],input,button,label')) select(null) }}><Envelope /><Canvas onTemplates={() => setDialog('templates')} /></main>
        <div className={cx('max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-20 max-xl:shadow-pop', !settings && 'max-xl:hidden')}><Inspector /></div>
        <WholeComments id={id} open={comments} onOpen={setComments} />
      </div>
      <Suspense>
        {dialog === 'export' && <DownloadDialog issues={issues} onClose={close} onSend={() => setDialog('send')} />}
        {dialog === 'send' && <SendDialog issues={issues} onClose={close} />}
        {dialog === 'preview' && <PreviewDialog doc={doc} title={title} onClose={close} />}
        {dialog === 'templates' && <Modal title="Choose a template" width={1000} onClose={close}><TemplateGrid busy={busy} onUse={(t) => void template(t)} /></Modal>}
        {dialog === 'share' && <ShareDialog designId={id} onClose={close} beforeExport={saveNow} />}
        {dialog === 'review' && <ReviewDialog id={id} before={saveNow} onClose={close} />}
        {dialog === 'history' && <HistoryDialog designId={id} before={saveNow} onClose={close} />}
      </Suspense>
      {createOpen && <CreateDialog onClose={() => useUi.getState().setCreateOpen(false)} />}
    </div>
  )
}
