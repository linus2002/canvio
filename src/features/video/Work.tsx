import { Camera, FolderDown, ImageDown, Snowflake, X } from 'lucide-react'
import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { IconButton, Menu, MenuItem } from '@/components/ui'
import { designPath } from '@/features/projects/actions'
import { toast } from '@/stores/ui'
import { freezeFrame, keepFrame, useJob } from './clipTools'
import { saveVideoNow } from './store'

/** Buttons for the frame at the playhead. */
export function FrameTools({ disabled }: { disabled: boolean }) {
  const go = useNavigate()
  const retouch = async () => {
    const a = await keepFrame('library')
    if (!a) return
    await saveVideoNow()
    const d = await (await import('@/features/studios/importFiles')).photoProject([a])
    if (d) void go(designPath(d))
  }
  return (
    <>
      <IconButton icon={Snowflake} label="Freeze frame" tip="top" disabled={disabled} onClick={() => void freezeFrame()} />
      <Menu width={248} trigger={({ open, toggle }) => <IconButton icon={Camera} label="Save this frame" tip="top" aria-expanded={open} disabled={disabled} onClick={toggle} />}>
        <MenuItem icon={FolderDown} onSelect={() => void keepFrame('library').then((a) => a && toast('The frame is in your library', 'success'))}>Save to your library</MenuItem>
        <MenuItem icon={ImageDown} onSelect={() => void keepFrame('download')}>Download as a picture</MenuItem>
        <MenuItem icon={Camera} onSelect={() => void retouch()}>Edit in Photo Studio</MenuItem>
      </Menu>
    </>
  )
}

/** What is being made, and a way to stop it. Editing goes on meanwhile. */
export function JobCard() {
  const job = useJob()
  // Nobody is left to use the result once the editor is closed.
  useEffect(() => () => { const j = useJob.getState(); if (j.label) (j as { stop: () => void }).stop() }, [])
  if (!('share' in job)) return null
  const done = Math.round(job.share * 100)
  return (
    <div role="status" className="absolute bottom-4 left-1/2 z-30 w-72 -translate-x-1/2 rounded-xl border border-line bg-card p-3 shadow-pop">
      <div className="flex items-center gap-2 text-[13px]"><span className="min-w-0 flex-1 truncate">{job.label}</span><span className="tabular-nums text-soft">{done}%</span><IconButton icon={X} size={14} label="Stop" tip="top" onClick={job.stop} /></div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ground"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${done}%` }} /></div>
    </div>
  )
}
