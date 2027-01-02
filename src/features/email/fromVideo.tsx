import { Clapperboard } from 'lucide-react'
import { useState } from 'react'
import { Button, EmptyState, Modal, Spinner } from '@/components/ui'
import { addressOf, onlyHere, type PlayCard } from '@/features/interactive/page'
import { useListed } from '@/features/interactive/listed'
import { useObjectUrl } from '@/hooks'
import { createImageAsset } from '@/services/assets'
import { api } from '@/services/workspace/api'
import { addAssets, readProject } from '@/stores/library'
import { toast } from '@/stores/ui'
import { useWork } from '@/stores/work'
import type { DesignMeta } from '@/types'
import { canvasToBlob, errorMessage, formatTime } from '@/utils'
import { patch, putPictures } from './store'

function Row({ d, live, busy, onPick }: { d: DesignMeta; live: boolean; busy: boolean; onPick: () => void }) {
  const url = useObjectUrl(d.thumbnail)
  return <li><button type="button" disabled={busy} onClick={onPick} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-ground">
    <span className="grid h-12 w-20 shrink-0 place-items-center overflow-hidden rounded bg-stage">{url && <img src={url} alt="" className="max-h-full max-w-full" />}</span>
    <span className="min-w-0"><span className="block truncate text-sm font-medium">{d.title}</span><span className="block text-xs text-soft">{live ? 'Published, so its address comes along' : 'Not published yet'}</span></span>
  </button></li>
}

/** Takes the picture of a video made here, and its address when it has a page of its own. */
function Picker({ id, onClose }: { id: string; onClose: () => void }) {
  const list = useWork().designs.filter((d) => d.kind === 'video' && !d.trashedAt).sort((a, b) => b.updatedAt - a.updatedAt), listed = useListed(), [busy, setBusy] = useState(false)
  const pick = async (d: DesignMeta) => {
    setBusy(true)
    try {
      const doc = (await readProject(d.id))?.video, [{ pictureAt }, { duration }] = await Promise.all([import('@/features/video/exportVideo'), import('@/features/video/timeline')]), long = doc ? duration(doc) : 0
      if (!doc || !long) throw new Error(`${d.title} is still empty`)
      // A little way in, where titles have arrived.
      const at = Math.min(long / 2, 1.5), c = await pictureAt(doc, d.width, d.height, at), a = await createImageAsset(await canvasToBlob(c, 'image/png'), `${d.title} at ${formatTime(at)}.png`, c.width, c.height)
      const page = listed.get(d.id)?.live ? (await api<{ play: PlayCard | null }>('GET', `/projects/${d.id}/play`)).play : null
      addAssets([a])
      putPictures([a], undefined, id)
      if (page?.live) patch(id, { href: addressOf(page.slug) }, '')
      if (!page?.live) toast('The picture is in. Publish the video and paste its address here, so readers can watch it.')
      else if (onlyHere()) toast('The address is in, but it works on this computer only until CANVIO runs on a web server.')
      else toast('The picture and the address are in', 'success')
      onClose()
    } catch (e) { toast(errorMessage(e), 'error'); setBusy(false) }
  }
  return (
    <Modal title="Choose one of your videos" width={480} onClose={onClose}>
      {busy ? <div className="py-10"><Spinner label="Taking a picture" /></div> : list.length ? <ul className="thin-scroll -mx-2 max-h-96 overflow-y-auto">{list.map((d) => <Row key={d.id} d={d} live={!!listed.get(d.id)?.live} busy={busy} onPick={() => void pick(d)} />)}</ul>
        : <EmptyState icon={Clapperboard} title="No videos yet" body="Videos you make in Video Studio can be used here." />}
    </Modal>
  )
}

export function FromVideo({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  return <><Button size="sm" icon={Clapperboard} className="mb-3 w-full" onClick={() => setOpen(true)}>Use one of your videos</Button>{open && <Picker id={id} onClose={() => setOpen(false)} />}</>
}
