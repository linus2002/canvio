import { useEffect, useMemo, useState } from 'react'
import { Button, Spinner } from '@/components/ui'
import { useEditor } from '@/stores/editor'
import type { PrintSpec } from '@/types/print'
import { errorMessage } from '@/utils'
import { checkColors, inkText, type ColorCheck } from './color'
import { colorsUsed } from './inks'

/** The colours of the design next to what the press makes of them. Worked out only when asked for, because the profile is large. */
export function InkList({ color }: { color: PrintSpec['color'] }) {
  const pages = useEditor((s) => s.pages), [open, setOpen] = useState(false), [list, setList] = useState<ColorCheck[] | null>(null), [error, setError] = useState('')
  const used = useMemo(() => (open ? colorsUsed(pages).slice(0, 40).map((c) => c.hex).join() : ''), [open, pages])
  useEffect(() => {
    if (!open) return
    let live = true
    setError('')
    checkColors(used ? used.split(',') : [], color).then((l) => live && setList(l.sort((a, b) => Number(b.outside) - Number(a.outside))), (e) => live && setError(errorMessage(e)))
    return () => { live = false }
  }, [open, used, color])
  if (!open) return <Button size="sm" className="w-full" onClick={() => setOpen(true)}>Compare screen and print colours</Button>
  const far = list?.filter((c) => c.outside).length ?? 0
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="mb-2 text-[13px] font-medium">Screen and print colours</p>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : !list ? <Spinner label="Working out the inks" /> : !list.length ? <p className="text-xs text-soft">No colours are set in this design yet.</p> : <>
        <p className="mb-2 text-xs text-soft">{far ? `${far} ${far === 1 ? 'colour is' : 'colours are'} brighter than this paper and ink can show.` : 'All of them print close to what you see.'}</p>
        <ul className="thin-scroll max-h-56 space-y-1.5 overflow-y-auto">{list.map((c) => (
          <li key={c.hex} className="flex items-center gap-2 text-xs"><span className="flex shrink-0 overflow-hidden rounded ring-1 ring-ink/15"><span className="size-5" style={{ background: c.hex }} /><span className="size-5" style={{ background: c.printed }} /></span><span className="min-w-0"><span className="block tabular-nums">{c.spot ? `${c.spot}, spot ink` : inkText(c.ink)}</span>{c.outside && !c.spot && <span className="block text-warn">Prints duller</span>}</span><span className="ml-auto shrink-0 uppercase text-soft">{c.hex}</span></li>
        ))}</ul>
        <p className="mt-2 text-xs text-soft">Left is your screen, right is how it is expected to print. Only a printed proof shows the real colour.</p>
      </>}
    </div>
  )
}
