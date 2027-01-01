import { Search } from 'lucide-react'
import { Suspense, lazy, useState } from 'react'
import { Button, Modal, Spinner } from '@/components/ui'
import type { FoundType } from './types'
import { useDiscover } from './state'

const Discover = lazy(() => import('./Discover'))

/** The same library for studios that have no room for it in their side panel. */
export function FinderButton({ label, start, className }: { label: string; start?: FoundType; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button icon={Search} className={className} onClick={() => { if (start) useDiscover.setState({ type: start, topic: null }); setOpen(true) }}>{label}</Button>
      {open && <Modal title="Find elements" width={760} onClose={() => setOpen(false)}><div className="min-h-[60dvh]"><Suspense fallback={<Spinner />}><Discover /></Suspense></div></Modal>}
    </>
  )
}
