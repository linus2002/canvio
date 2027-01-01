import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { isZone } from '../../../shared/social.mjs'
import { Button, IconButton } from '@/components/ui'
import { Avatar, Notice, ROLE_LABEL, useAct } from '@/features/online/parts'
import { Card, Label, PageHead, Pick } from './parts'
import { send, useSocial } from './store'
import { allZones, browserZone, zoneName } from './time'
import type { Stage } from './types'

const REMIND: [string, string][] = [['0', 'No reminder'], ['15', '15 minutes before'], ['60', '1 hour before'], ['180', '3 hours before'], ['1440', '1 day before']]
export default function SettingsPage() {
  const { settings: s, members, teamId, may, reload } = useSocial(), [busy, act] = useAct(), [zone, setZone] = useState(s.zone), [stages, setStages] = useState<Stage[]>(s.stages), edit = may('accounts')
  const save = (body: object) => void act(() => send('PATCH', '/social/settings', { team: teamId, ...body }), 'Saved').then(reload)
  const deciders = members.filter((m) => m.role !== 'viewer'), makers = members.filter((m) => m.role === 'editor'), put = (i: number, p: Partial<Stage>) => setStages((l) => l.map((x, n) => (n === i ? { ...x, ...p } : x))), changed = JSON.stringify(stages) !== JSON.stringify(s.stages), ready = stages.every((x) => x.name.trim() && x.people.length)
  const move = (i: number, d: number) => setStages((l) => { const n = [...l], [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n })
  return (
    <div className="max-w-3xl space-y-5">
      <PageHead title="Settings" note={teamId ? 'For everybody in this team.' : 'For your own posts.'} />
      {!edit && <Notice>Only the owner and admins of the team can change these.</Notice>}
      <Card title="Planning">
        <div className="grid gap-4 sm:grid-cols-2">
          <Label text="Time zone of the calendar" hint={s.zone ? undefined : `Now ${zoneName(browserZone())}, from this computer.`}><span className="flex gap-2"><input list="settings-zones" className="field h-9 font-normal" disabled={!edit} placeholder={browserZone()} value={zone} onChange={(e) => setZone(e.target.value.replaceAll(' ', '_'))} /><Button disabled={!edit || busy || zone === s.zone || (!!zone && !isZone(zone))} onClick={() => save({ zone })}>Save</Button></span><datalist id="settings-zones">{allZones().map((z) => <option key={z} value={z} />)}</datalist></Label>
          <Label text="Remind me of planned posts"><Pick label="Reminder" className="w-full font-normal" disabled={!edit || busy} value={String(s.remind)} onChange={(v) => save({ remind: Number(v) })} options={REMIND.some(([v]) => v === String(s.remind)) ? REMIND : [...REMIND, [String(s.remind), `${s.remind} minutes before`]]} /></Label>
        </div>
      </Card>
      {teamId && <>
        <Card title="Who may publish" note="The owner and admins always can. Editors without this right prepare posts and send them for review.">
          {makers.length ? <ul className="space-y-2">{makers.map((m) => <li key={m.id}><label className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-[13px] hover:bg-ground"><input type="checkbox" className="accent-brand" disabled={!edit || busy} checked={s.publishers.includes(m.id)} onChange={(e) => save({ publishers: e.target.checked ? [...s.publishers, m.id] : s.publishers.filter((x) => x !== m.id) })} /><Avatar person={m} size={26} /><span className="flex-1">{m.name}</span><span className="text-xs text-soft">{ROLE_LABEL[m.role]}</span></label></li>)}</ul> : <p className="text-[13px] text-soft">This team has no editors.</p>}
        </Card>
        <Card title="Approval steps" note="With at least one step, every post of the team needs approval before it can go out. The steps follow each other.">
          <ol className="space-y-3">
            {stages.map((x, i) => (
              <li key={i} className="rounded-xl border border-line p-3.5"><div className="flex items-center gap-2"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-tint text-xs font-semibold text-brand-deep">{i + 1}</span><input aria-label={`Name of step ${i + 1}`} className="field h-9" maxLength={60} placeholder="For example Legal check" disabled={!edit} value={x.name} onChange={(e) => put(i, { name: e.target.value })} />{edit && <><IconButton icon={ArrowUp} size={15} className="size-8" label={`Move step ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)} /><IconButton icon={ArrowDown} size={15} className="size-8" label={`Move step ${i + 1} down`} disabled={i === stages.length - 1} onClick={() => move(i, 1)} /><IconButton icon={Trash2} size={15} className="size-8" label={`Remove step ${i + 1}`} onClick={() => setStages((l) => l.filter((_, n) => n !== i))} /></>}</div>
                <fieldset disabled={!edit} className="mt-3"><legend className="mb-1.5 text-xs text-soft">Any one of them can approve</legend><div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">{deciders.map((m) => <label key={m.id} className="flex items-center gap-1.5"><input type="checkbox" className="accent-brand" checked={x.people.includes(m.id)} onChange={(e) => put(i, { people: e.target.checked ? [...x.people, m.id] : x.people.filter((p) => p !== m.id) })} />{m.name}</label>)}</div></fieldset></li>
            ))}
          </ol>
          {!stages.length && <p className="text-[13px] text-soft">No steps. Posts go out without approval, unless someone asks for a review.</p>}
          {edit && <div className="mt-4 flex flex-wrap items-center gap-2"><Button icon={Plus} disabled={stages.length >= 5} onClick={() => setStages((l) => [...l, { name: '', people: [] }])}>Add a step</Button>{changed && <><Button variant="primary" disabled={busy || !ready} onClick={() => save({ stages })}>Save steps</Button><Button variant="ghost" onClick={() => setStages(s.stages)}>Undo</Button>{!ready && <span className="text-xs text-soft">Give each step a name and at least one person.</span>}</>}</div>}
        </Card>
      </>}
    </div>
  )
}
