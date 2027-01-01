import { CircleAlert, CircleCheck, Link2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui'
import { Group } from '@/editor/sidebar/parts'
import { api } from '@/services/workspace/api'
import { useWorkspace } from '@/stores/workspace'
import { errorMessage } from '@/utils'
import { linksOf } from './checks'
import { TAG } from './merge'
import { select, useMail } from './store'

interface Found { url: string; ok: boolean; status?: number; why?: string }
/** Opens every web address once, on the server, because a browser may not look at other websites. */
export function LinkCheck() {
  const doc = useMail((s) => s.doc), signed = useWorkspace((s) => s.phase === 'in'), [found, setFound] = useState<Record<string, Found>>({}), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const links = useMemo(() => linksOf(doc).filter((l) => !l.wrong), [doc]), web = links.filter((l) => /^https?:/i.test(l.href) && !l.href.match(TAG)), urls = [...new Set(web.map((l) => l.href))], seen = web.filter((l) => found[l.href])
  const run = async () => {
    setBusy(true); setError('')
    try { const { links: r } = await api<{ links: Found[] }>('POST', '/email/links', { links: urls }); setFound(Object.fromEntries(r.map((x) => [x.url, x]))) } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <Group title="Links">
      {!links.length ? <p className="text-[13px] text-soft">No working links yet.</p> : <>
        <p className="mb-3 text-[13px] text-soft">{links.length} {links.length === 1 ? 'link is' : 'links are'} written correctly. {urls.length > 0 && (signed ? 'Open them to see whether the pages exist.' : 'Sign in to also check whether the pages exist.')}</p>
        {signed && urls.length > 0 && <Button size="sm" icon={Link2} disabled={busy} onClick={() => void run()}>{busy ? 'Opening the links' : 'Open all links'}</Button>}
        {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        {seen.length > 0 && <ul className="mt-3 space-y-1.5" aria-label="Checked links">{seen.map((l, i) => { const f = found[l.href]; return (
          <li key={i}><button type="button" onClick={() => l.block && select(l.block)} className="flex w-full gap-2 rounded-lg border border-line p-2.5 text-left text-[13px] hover:border-brand">{f.ok ? <CircleCheck size={15} className="mt-0.5 shrink-0 text-emerald-700" /> : <CircleAlert size={15} className="mt-0.5 shrink-0 text-danger" />}<span className="min-w-0"><span className="block truncate font-medium">{l.label}</span><span className="block break-words text-xs text-soft">{f.why ? `${f.why[0].toUpperCase()}${f.why.slice(1)}` : 'Works'}</span></span></button></li>) })}</ul>}
      </>}
    </Group>
  )
}
