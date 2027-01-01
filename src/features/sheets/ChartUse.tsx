import { Send } from 'lucide-react'
import { Suspense, lazy, useState } from 'react'
import { Button } from '@/components/ui'

const SendDialog = lazy(() => import('./SendDialog'))

/** Takes a chart to a presentation, an infographic, a document or another project. */
export default function ChartUse({ id, chart, before }: { id: string; chart: string; before: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  return <><p className="mb-2 text-xs text-soft">Put it in a presentation, infographic, document or design. It keeps following these cells.</p><Button size="sm" icon={Send} onClick={() => setOpen(true)}>Use in a project</Button>{open && <Suspense><SendDialog id={id} goods={{ chart }} before={before} onClose={() => setOpen(false)} /></Suspense>}</>
}
