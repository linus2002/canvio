import { Copy, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui'
import { useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { creditLine, sourcesIn } from './place'

/** Addresses can come from a file somebody else made, so only ordinary web links are followed. */
const web = (url?: string) => (url && /^https:\/\//i.test(url) ? url : undefined)

/** Who made the borrowed parts of this work, with the credits ready to copy. Shows nothing when all of it is one's own. */
export function Credits({ work }: { work: unknown }) {
  const assets = useLibrary((s) => s.assets), all = sourcesIn(work, assets), must = all.filter((s) => s.credit)
  if (!all.length) return null
  const copy = () => void navigator.clipboard.writeText((must.length ? must : all).map(creditLine).join('\n')).then(() => toast('Credits copied', 'success'), () => toast('The credits could not be copied', 'error'))
  return (
    <details className="rounded-lg bg-ground p-3 text-[13px]" open={must.length > 0}>
      <summary className="cursor-pointer font-medium">{must.length ? `${must.length} ${must.length === 1 ? 'item needs' : 'items need'} a credit where you publish` : `${all.length} ${all.length === 1 ? 'item' : 'items'} from open libraries, no credit needed`}</summary>
      <ul className="thin-scroll mt-2 max-h-36 space-y-1.5 overflow-y-auto">{all.map((s) => <li key={s.id} className="flex items-start justify-between gap-3"><span className="min-w-0 break-words">{s.name}<span className="text-soft"> by {s.author || 'unknown'}, {s.licence}</span></span>{web(s.page) && <a href={web(s.page)} target="_blank" rel="noreferrer noopener" aria-label={`Where ${s.name} comes from`} className="mt-0.5 shrink-0 text-brand-deep"><ExternalLink size={14} /></a>}</li>)}</ul>
      <Button size="sm" icon={Copy} className="mt-2.5" onClick={copy}>{must.length ? 'Copy the credits' : 'Copy the list'}</Button>
    </details>
  )
}
