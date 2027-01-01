import { Check, ExternalLink, Ellipsis, PlugZap, RefreshCw, ShieldCheck, Unplug } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { METRIC_NAMES, PLATFORMS, PLATFORM_IDS, gives, type PlatformId } from '../../../shared/social.mjs'
import { Button, IconButton, Menu, MenuDivider, MenuItem, Modal, Spinner } from '@/components/ui'
import { Notice, copyText, useAct, useOnline } from '@/features/online/parts'
import { api } from '@/services/workspace/api'
import { askConfirm, toast } from '@/stores/ui'
import { setActive } from '@/stores/workspace'
import { cx } from '@/utils'
import { Card, PageHead, PlatformMark } from './parts'
import { send, useSocial } from './store'
import { ago, showDate, showMoment } from './time'
import type { Account, PlatformCard } from './types'

interface Found { platform: PlatformId; kind: string; remoteId: string; name: string; handle: string; blocked: string; connected: boolean }
const KIND: Record<string, string> = { person: 'Personal profile', organisation: 'Company page' }
/** Where to get the two settings each login needs. */
const PORTAL: Record<string, { name: string; url: string }> = {
  meta: { name: 'Meta for Developers', url: 'https://developers.facebook.com/apps' }, tiktok: { name: 'TikTok for Developers', url: 'https://developers.tiktok.com/apps' }, linkedin: { name: 'LinkedIn Developers', url: 'https://www.linkedin.com/developers/apps' },
  pinterest: { name: 'Pinterest Developers', url: 'https://developers.pinterest.com/apps' }, youtube: { name: 'Google Cloud console', url: 'https://console.cloud.google.com/apis/credentials' }, x: { name: 'X developer portal', url: 'https://developer.x.com/en/portal/dashboard' },
}

function Choose({ id, onClose }: { id: string; onClose: (added: boolean) => void }) {
  const { data, error } = useOnline<{ accounts: Found[] }>(`/social/choices/${id}`), [on, setOn] = useState<string[]>(), [busy, act] = useAct(), keyOf = (f: Found) => `${f.platform}:${f.remoteId}`
  const chosen = on ?? data?.accounts.filter((f) => f.connected && !f.blocked).map(keyOf) ?? []
  return (
    <Modal title="Choose accounts" width={520} onClose={() => onClose(false)} footer={<><Button onClick={() => onClose(false)}>Cancel</Button><Button variant="primary" disabled={busy || !chosen.length} onClick={() => void act(() => send('POST', `/social/choices/${id}`, { accounts: chosen }), chosen.length === 1 ? 'Account connected' : `${chosen.length} accounts connected`).then((ok) => ok && onClose(true))}>Connect {chosen.length || ''}</Button></>}>
      <p className="mb-3 text-[13px] text-soft">This login gives access to several accounts. Only the ones you choose are kept.</p>
      {error ? <Notice tone="error">{error.message}</Notice> : !data ? <Spinner /> : <ul className="space-y-1">{data.accounts.map((f) => <li key={keyOf(f)}><label className={cx('flex items-center gap-3 rounded-lg p-2.5 text-[13px]', f.blocked ? 'opacity-70' : 'cursor-pointer hover:bg-ground')}><input type="checkbox" className="accent-brand" disabled={!!f.blocked} checked={!f.blocked && chosen.includes(keyOf(f))} onChange={(e) => setOn(e.target.checked ? [...chosen, keyOf(f)] : chosen.filter((x) => x !== keyOf(f)))} /><PlatformMark platform={f.platform} size={28} named /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{f.name}</span><span className="block text-xs text-soft">{f.blocked || [f.handle && `@${f.handle.replace(/^@/, '')}`, KIND[f.kind], f.connected && 'already connected'].filter(Boolean).join(', ') || PLATFORMS[f.platform].name}</span></span></label></li>)}</ul>}
    </Modal>
  )
}

function Setup({ p, onClose }: { p: PlatformCard; onClose: () => void }) {
  const back = `${location.origin}/api/workspace/social/connect/${p.login}/callback`, site = PORTAL[p.login], names = PLATFORM_IDS.filter((x) => PLATFORMS[x].connector === p.login).map((x) => PLATFORMS[x].name).join(' and ')
  return (
    <Modal title={`Set up ${names}`} width={560} onClose={onClose}>
      <div className="space-y-4 text-[13px]">
        <p>Each platform only lets registered apps post. The person who runs this CANVIO server registers one, free of charge{p.login === 'x' ? ', although X then charges for use' : ''}, and does this once for everybody.</p>
        <ol className="list-decimal space-y-3 pl-5">
          <li>Create an app at <a className="font-medium text-brand-deep underline" href={site.url} target="_blank" rel="noreferrer noopener">{site.name}</a>.</li>
          <li>Give the app this return address:<span className="mt-1.5 flex items-center gap-2"><code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-ground px-3 py-2 text-xs">{back}</code><Button size="sm" onClick={() => void copyText(back)}>Copy</Button></span>{p.login === 'tiktok' && location.hostname === 'localhost' && <span className="mt-1 block text-soft">TikTok accepts an address on this computer only for apps of the type Desktop.</span>}</li>
          <li>Put its two keys in a file named <code className="rounded bg-ground px-1">.env.local</code> in the CANVIO folder, then restart CANVIO:<code className="mt-1.5 block whitespace-pre-wrap rounded-lg bg-ground px-3 py-2 text-xs">{p.settings.map((s) => `${s}=`).join('\n')}</code></li>
        </ol>
        <p className="text-soft">Never paste these keys into a chat, a post or a design. CANVIO keeps them on the server and does not show them again.</p>
      </div>
    </Modal>
  )
}

function Row({ a }: { a: Account }) {
  const { may, zone, reload } = useSocial(), [busy, act] = useAct(), connect = useConnect(), p = PLATFORMS[a.platform], soon = a.endsAt && a.endsAt < Date.now() + 14 * 86_400_000
  const cut = async () => {
    if (!(await askConfirm({ title: `Disconnect ${a.name}?`, body: `CANVIO deletes its access to this ${p.name} account. Planned posts that only go there become drafts again. Posts that are already out stay there.`, confirmLabel: 'Disconnect', danger: true }))) return
    void act(async () => { const r = await send<{ told: boolean; back: number; others: boolean }>('DELETE', `/social/accounts/${a.id}`); toast(`Disconnected.${r.back ? ` ${r.back} planned ${r.back === 1 ? 'post is a draft' : 'posts are drafts'} again.` : ''}${r.told || r.others ? '' : ` To be sure, also remove CANVIO in the settings of ${p.name}.`}`, 'success') })
  }
  return (
    <li data-account={a.platform} data-status={a.status} className="flex flex-wrap items-center gap-3 py-3.5 first:pt-0 last:pb-0">
      <PlatformMark platform={a.platform} size={36} />
      <div className="min-w-0 flex-1 text-[13px]"><p className="truncate font-medium">{a.name}</p><p className="truncate text-xs text-soft">{[p.name, KIND[a.kind], a.handle && `@${a.handle.replace(/^@/, '')}`, a.connectedBy && `connected by ${a.connectedBy.name}`].filter(Boolean).join(', ')}</p>
        {a.note && <p className="mt-1 text-xs text-danger">{a.note}</p>}{a.missing.length > 0 && <p className="mt-1 text-xs text-[#84500a]">Some permissions were not given: {a.missing.join(', ')}. Connect again and allow them to use everything.</p>}{a.restUntil && <p className="mt-1 text-xs text-[#84500a]">{p.name} asked for a pause until {showMoment(a.restUntil, zone)}. Posts wait until then.</p>}{a.endsAt && a.status === 'ok' && <p className={cx('mt-1 text-xs', soon ? 'text-[#84500a]' : 'text-soft')}>Access ends on {showDate(a.endsAt, zone)}. Connect again before then.</p>}</div>
      <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', a.status === 'ok' ? 'bg-[#e3f5ea] text-[#17653a]' : 'bg-[#fdecef] text-danger')}>{a.status === 'ok' ? <><Check size={13} />Connected</> : <><Unplug size={13} />Connect again</>}</span>
      {may('accounts') && a.status !== 'ok' && <Button size="sm" variant="primary" icon={RefreshCw} disabled={busy || connect.busy} onClick={() => connect.start(p.connector)}>Connect again</Button>}
      <Menu align="end" trigger={({ open, toggle }) => <IconButton icon={Ellipsis} label={`More for ${a.name}`} tip="none" aria-expanded={open} disabled={busy} onClick={toggle} />}>
        {a.url && <MenuItem icon={ExternalLink} onSelect={() => window.open(a.url, '_blank', 'noopener,noreferrer')}>Open on {p.name}</MenuItem>}
        {may('accounts') && <><MenuItem icon={ShieldCheck} onSelect={() => void act(() => send('POST', `/social/accounts/${a.id}/check`), 'The connection works').then(reload)}>Test the connection</MenuItem><MenuItem icon={RefreshCw} onSelect={() => connect.start(p.connector)}>Renew or change permissions</MenuItem><MenuDivider /><MenuItem icon={Unplug} danger onSelect={() => void cut()}>Disconnect</MenuItem></>}
      </Menu>
      {a.checkedAt && <span className="w-full pl-12 text-xs text-soft">Last checked {ago(a.checkedAt)}</span>}
    </li>
  )
}

function useConnect() {
  const { teamId } = useSocial(), [busy, act] = useAct()
  return { busy, start: (login: string) => void act(async () => { const { url } = await api<{ url: string }>('POST', `/social/connect/${login}`, { team: teamId }); location.assign(url) }) }
}

export default function Accounts() {
  const { accounts, platforms, may, publicMedia, reload, teamId } = useSocial(), [q, setQ] = useSearchParams(), [setup, setSetup] = useState<PlatformCard | null>(null), connect = useConnect(), seen = useRef('')
  const team = q.get('team'), connected = q.get('connected'), problem = q.get('problem'), choose = q.get('choose')
  useEffect(() => { if (team && team !== teamId) setActive(team) }, [team, teamId])
  useEffect(() => { if (connected && seen.current !== connected) { seen.current = connected; toast(`${connected} is connected`, 'success'); setQ({}, { replace: true }); reload() } }, [connected, setQ, reload])
  return (
    <div className="space-y-5">
      <PageHead title="Social accounts" note="You sign in on the platform itself. CANVIO never sees your password, and keeps the access it gets encrypted on the server." />
      {problem && <div role="alert" className="flex items-center gap-3 rounded-xl bg-[#fdecef] p-3.5 text-[13px] text-danger"><span className="flex-1">{problem.slice(0, 400)}</span><Button size="sm" onClick={() => setQ({}, { replace: true })}>Close</Button></div>}
      {accounts.length > 0 && <Card title="Connected"><ul className="divide-y divide-line">{accounts.map((a) => <Row key={a.id} a={a} />)}</ul></Card>}
      <section aria-labelledby="platforms"><h2 id="platforms" className="mb-3 font-semibold">{accounts.length ? 'Add another account' : 'Connect an account'}</h2>
        {!may('accounts') && <div className="mb-3"><Notice>Only the owner and admins of the team can connect accounts.</Notice></div>}
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {platforms.map((c) => { const p = PLATFORMS[c.id], numbers = (['impressions', 'views', 'reach', 'likes', 'comments', 'shares', 'saves', 'clicks'] as const).filter((m) => gives(c.id, '', m)); return (
            <li key={c.id} data-platform={c.id} data-ready={c.ready} className="flex flex-col rounded-2xl border border-line bg-white p-5 text-[13px]">
              <div className="flex items-center gap-3"><PlatformMark platform={c.id} size={36} /><div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{p.name}</h3><p className="text-xs text-soft">{p.account}</p></div>{!c.ready && <span className="rounded-full bg-ground px-2 py-0.5 text-xs text-soft">Not set up</span>}</div>
              <dl className="my-4 grid flex-1 grid-cols-[74px_1fr] content-start gap-x-2 gap-y-1.5 text-xs"><dt className="text-soft">Posts</dt><dd>{p.formats.map((f) => `${f.name}${f.images?.public && !publicMedia ? f.video && !f.video.public ? ' (videos only)' : ' (needs a public address)' : ''}`).join(', ')}</dd><dt className="text-soft">Planning</dt><dd>Yes, sent by CANVIO</dd><dt className="text-soft">Numbers</dt><dd>{numbers.map((m) => METRIC_NAMES[m]).join(', ')}{c.id === 'linkedin' ? ' (company pages only)' : c.id === 'x' ? ' (when you ask, because X charges for it)' : ''}</dd><dt className="text-soft">Good to know</dt><dd>{p.about}</dd></dl>
              {c.ready ? <Button icon={PlugZap} disabled={!may('accounts') || connect.busy} onClick={() => connect.start(c.login)}>Connect {p.name}</Button> : <Button disabled={!may('accounts')} onClick={() => setSetup(c)}>How to set it up</Button>}
            </li>
          ) })}
        </ul>
        {!publicMedia && <p className="mt-3 text-xs text-soft">Instagram pictures and TikTok photos are fetched by the platform, so they need a CANVIO server with a public https address. Videos are sent directly and work without one.</p>}
      </section>
      {choose && <Choose id={choose} onClose={(added) => { setQ({}, { replace: true }); if (added) reload() }} />}
      {setup && <Setup p={setup} onClose={() => setSetup(null)} />}
    </div>
  )
}
