import { Images, LibraryBig } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { PLATFORMS, PLATFORM_IDS, type PlatformId } from '../../../shared/social.mjs'
import { Button, EmptyState, Modal, Spinner } from '@/components/ui'
import { useOnline } from '@/features/online/parts'
import { downloadBlob, errorMessage, formatBytes, formatTime } from '@/utils'
import { toast } from '@/stores/ui'
import { isFilm, mediaUrl } from './media'
import { MediaThumb, PageHead, Pick, PlatformMark, StatusBadge } from './parts'
import { FilmFrame } from './Previews'
import { useSocial, useSocialNews, withTeam } from './store'
import type { UsedMedia } from './types'

/** Everything that went into posts and campaigns. The library itself stays the place for other files. */
export default function MediaPage() {
  const { teamId, campaigns } = useSocial(), { data, error, reload } = useOnline<UsedMedia[]>(withTeam('/social/media', teamId)), [campaign, setCampaign] = useState(''), [platform, setPlatform] = useState(''), [kind, setKind] = useState(''), [open, setOpen] = useState<UsedMedia | null>(null)
  useSocialNews(teamId, reload)
  const list = data?.filter((m) => (!campaign || (campaign === '-' ? !m.campaigns.length : m.campaigns.includes(campaign))) && (!platform || m.platforms.includes(platform as PlatformId)) && (!kind || isFilm(m) === (kind === 'film')))
  const save = async (m: UsedMedia) => { try { const r = await fetch(mediaUrl(m.id)); if (!r.ok) throw new Error('The file could not be loaded.'); downloadBlob(await r.blob(), `${m.name.replace(/\.[a-z0-9]{2,4}$/i, '')}.${m.mime === 'video/mp4' ? 'mp4' : m.mime.split('/')[1].replace('jpeg', 'jpg')}`) } catch (e) { toast(errorMessage(e), 'error') } }
  return (
    <div>
      <PageHead title="Media in posts" note="Pictures and videos used in your posts and campaigns, sorted by where they were used."><Link to="/library" className="inline-flex h-9 items-center gap-2 rounded-lg border border-field bg-white px-3.5 text-[13px] font-medium hover:bg-ground"><LibraryBig size={17} />Open media library</Link></PageHead>
      <div className="mb-4 flex flex-wrap gap-2"><Pick label="Campaign" value={campaign} onChange={setCampaign} options={[['', 'Every campaign'], ...campaigns.map((c): [string, string] => [c.id, c.name]), ['-', 'Without a campaign']]} /><Pick label="Platform" value={platform} onChange={setPlatform} options={[['', 'Every platform'], ...PLATFORM_IDS.map((p): [string, string] => [p, PLATFORMS[p].name])]} /><Pick label="Kind" value={kind} onChange={setKind} options={[['', 'Pictures and videos'], ['picture', 'Pictures'], ['film', 'Videos']]} /></div>
      {error && !data ? <EmptyState title="The files could not be loaded" body={error.message} action={<Button onClick={reload}>Try again</Button>} /> : !list ? <Spinner label="Loading files" /> : list.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">{list.map((m) => <li key={m.id}><button type="button" onClick={() => setOpen(m)} className="block w-full rounded-xl border border-line bg-white p-2 text-left hover:border-field"><MediaThumb media={m} className="h-32 rounded-lg" /><span className="mt-1.5 block truncate text-xs font-medium">{m.name}</span><span className="mt-0.5 flex items-center justify-between text-xs text-soft">{m.posts.length ? `${m.posts.length} ${m.posts.length === 1 ? 'post' : 'posts'}` : 'Campaign file'}<span className="flex gap-0.5">{m.platforms.slice(0, 4).map((p) => <PlatformMark key={p} platform={p} size={14} />)}</span></span></button></li>)}</ul> : <EmptyState icon={Images} title={data?.length ? 'No file fits' : 'No files yet'} body={data?.length ? 'Try another campaign, platform or kind.' : 'Files show up here once they are in a post or a campaign.'} />}
      {open && (
        <Modal title={open.name} width={620} onClose={() => setOpen(null)} footer={<Button onClick={() => void save(open)}>Download</Button>}>
          <div className="grid gap-4 sm:grid-cols-2"><div className="grid place-items-center overflow-hidden rounded-xl bg-ground">{isFilm(open) ? <FilmFrame id={open.id} className="max-h-80 w-full" /> : <MediaThumb media={open} contain label={open.name} className="h-72 w-full" />}</div>
            <div className="space-y-3 text-[13px]"><p className="text-soft">{[open.width && `${open.width} × ${open.height}`, open.duration && formatTime(open.duration), formatBytes(open.size)].filter(Boolean).join(', ')}</p><div><h3 className="mb-1.5 font-medium">Used in</h3>{open.posts.length ? <ul className="space-y-1.5">{open.posts.map((p) => <li key={p.id} className="flex items-center justify-between gap-2"><Link to={`/social/post/${p.id}`} className="min-w-0 truncate rounded text-brand-deep hover:underline">{p.title}</Link><StatusBadge status={p.status} /></li>)}</ul> : <p className="text-soft">No post yet.</p>}</div>{open.campaigns.length > 0 && <div><h3 className="mb-1.5 font-medium">Campaigns</h3><ul>{open.campaigns.map((id) => { const c = campaigns.find((x) => x.id === id); return c && <li key={id}><Link to={`/social/campaigns/${id}`} className="rounded text-brand-deep hover:underline">{c.name}</Link></li> })}</ul></div>}</div></div>
        </Modal>
      )}
    </div>
  )
}
