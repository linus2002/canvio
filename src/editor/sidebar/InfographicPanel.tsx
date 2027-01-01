import { useEffect, useState } from 'react'
import { BLOCKS, type Block } from '@/features/infographic/blocks'
import { CHART_KINDS, chartSvg, defaultChart } from '@/editor/elements/charts'
import { dragProps, insert } from '@/editor/elements/insert'
import { blankPage } from '@/stores/library'
import { canvasToBlob } from '@/utils'
import { Group } from './parts'

const previews = new Map<string, Promise<string>>()
const preview = (b: Block) => {
  let p = previews.get(b.id)
  if (!p) previews.set(b.id, p = import('@/editor/canvas/render').then(async ({ renderPage }) => URL.createObjectURL(await canvasToBlob(await renderPage({ ...blankPage(), objects: b.build() }, b.width, b.height, 0.4), 'image/webp', 0.9))))
  return p
}

function Tile({ b }: { b: Block }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => { let live = true; void preview(b).then((u) => live && setUrl(u), () => undefined); return () => { live = false } }, [b])
  return <button type="button" aria-label={`Add ${b.name.toLowerCase()}`} title={b.name} onClick={() => void insert({ type: 'block', id: b.id })} {...dragProps({ type: 'block', id: b.id })} className="block w-full rounded-lg border border-line p-3 text-left hover:border-brand">
    <span className="block" style={{ aspectRatio: `${b.width}/${b.height}` }}>{url && <img src={url} alt="" draggable={false} className="size-full" />}</span><span className="mt-2 block text-xs text-soft">{b.name}</span>
  </button>
}

export default function InfographicPanel() {
  return (
    <>
      <Group title="Charts"><div className="grid grid-cols-4 gap-1.5">{CHART_KINDS.map((c) => <button key={c.value} type="button" aria-label={`Add ${c.label.toLowerCase()} chart`} onClick={() => void insert({ type: 'chart', kind: c.value })} {...dragProps({ type: 'chart', kind: c.value })} className="paper rounded-lg bg-ground p-1.5 text-center text-[11px] hover:bg-stage"><span className="mb-1 grid h-9 place-items-center"><img src={`data:image/svg+xml,${encodeURIComponent(chartSvg({ ...defaultChart(c.value), showValues: false }))}`} alt="" draggable={false} className="max-h-full" /></span>{c.label}</button>)}</div></Group>
      {[...new Set(BLOCKS.map((b) => b.group))].map((g) => <Group key={g} title={g}><div className="space-y-2">{BLOCKS.filter((b) => b.group === g).map((b) => <Tile key={b.id} b={b} />)}</div></Group>)}
    </>
  )
}
