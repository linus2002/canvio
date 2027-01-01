import { useEffect, useRef, useState } from 'react'
import { editor } from '@/editor/canvas/EditorController'
import { UploadButton } from '@/features/uploads/DropZone'
import { useLibrary } from '@/stores/library'
import type { BlockSpec } from '@/types'

/** A block as it is being changed. The canvas draws it a moment later, and the next change must already build on this one. */
export function useChanging<B extends BlockSpec>(given: B, id: string): [B, (patch: Partial<BlockSpec>) => void] {
  const [b, setB] = useState(given)
  useEffect(() => setB(given), [given])
  return [b, (patch) => { setB({ ...b, ...patch } as B); void editor().setBlock(id, patch) }]
}

export const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block text-[13px]"><span className="mb-1 block text-soft">{label}</span>{children}</label>
/** Typed text is kept when leaving the field, so every letter is not a change of its own. */
export function Typed({ label, value, onCommit, placeholder, long, max = 2000, check }: { label: string; value: string; onCommit: (v: string) => void; placeholder?: string; long?: boolean; max?: number; check?: (v: string) => string | null }) {
  const [draft, setDraft] = useState(value), wrong = check?.(draft.trim())
  useEffect(() => setDraft(value), [value])
  // Selecting something else can take the field away before it is left, so what was typed is kept then too.
  const last = useRef({ draft, value, onCommit })
  useEffect(() => { last.current = { draft, value, onCommit } })
  useEffect(() => () => { const l = last.current; if (l.draft.trim() !== l.value) l.onCommit(l.draft.trim()) }, [])
  const shared = { className: `field ${long ? 'min-h-20 resize-y' : ''}`, value: draft, placeholder, maxLength: max, 'aria-invalid': wrong ? true : undefined, onBlur: () => { if (draft.trim() !== value) onCommit(draft.trim()) } }
  return <Row label={label}>{long ? <textarea {...shared} onChange={(e) => setDraft(e.target.value)} /> : <input {...shared} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />}{wrong && <span className="mt-1 block text-xs text-danger">{wrong}</span>}</Row>
}

export function FilePick({ label, type, value, onPick }: { label: string; type: 'audio' | 'video' | 'image'; value?: string; onPick: (id: string | undefined) => void }) {
  const all = useLibrary((s) => s.assets), files = all.filter((a) => a.type === type && !a.trashedAt)
  return <div className="space-y-2">
    <Row label={label}><select className="field" value={files.some((a) => a.id === value) ? value : ''} onChange={(e) => onPick(e.target.value || undefined)}><option value="">{files.length ? 'Choose from your library' : 'Nothing in your library yet'}</option>{files.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Row>
    <UploadButton size="sm" variant="outline" multiple={false} label="Upload a file" accept={type === 'audio' ? 'audio/*' : type === 'image' ? 'image/*' : 'video/mp4,video/webm'} onDone={(a) => { const f = a.find((x) => x.type === type); if (f) onPick(f.id) }} />
  </div>
}
