import { X } from 'lucide-react'
import { IconButton } from '@/components/ui'
import { CommentsPanel } from '@/features/collaboration/CommentsPanel'
import { useComments } from '@/features/collaboration/comments'
import { useLibrary } from '@/stores/library'
import { PeersBar } from './layers'
import { useAround } from './OnlineGate'
import { useCommentLink } from './ProjectViewer'

/* The parts about other people that the document and the video editor share. */

/** Faces of whoever is watching. */
export const Company = () => { const seen = useAround(); return seen && <PeersBar peers={seen.peers} holder={seen.turn?.holder?.id} /> }

export function WholeComments({ id, open, onOpen }: { id: string; open: boolean; onOpen: (o: boolean) => void }) {
  const online = useLibrary((s) => s.designs.find((d) => d.id === id)?.online), threads = useComments(online ? id : null)
  useCommentLink(threads, () => onOpen(true))
  if (!online || !open) return null
  return (
    <aside aria-label="Comments" className="thin-scroll absolute inset-x-0 bottom-0 z-20 max-h-[60dvh] overflow-y-auto border-t border-line bg-white p-4 shadow-pop md:static md:max-h-none md:w-[300px] md:shrink-0 md:border-l md:border-t-0 md:shadow-none">
      <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Comments</h2><IconButton icon={X} size={16} tip="none" label="Close" className="size-8" onClick={() => onOpen(false)} /></div>
      <CommentsPanel designId={id} pages={[]} pageId="" manage={online.level === 'manage'} onJump={() => undefined} />
    </aside>
  )
}
