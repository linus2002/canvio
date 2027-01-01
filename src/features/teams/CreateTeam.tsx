import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, Modal } from '@/components/ui'
import { Field } from '@/features/account/SignInPage'
import { useAct } from '@/features/online/parts'
import { api, type Team } from '@/services/workspace/api'
import { loadTeams, setActive } from '@/stores/workspace'

export function CreateTeam({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState(''), [description, setDescription] = useState(''), [busy, act] = useAct(), go = useNavigate()
  const save = () => void act(async () => {
    const t = await api<Team>('POST', '/teams', { name, description })
    await loadTeams(); setActive(t.id); onClose(); void go(`/team/${t.id}/members`)
  }, 'Team created')
  return (
    <Modal title="Create a team" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save() }}>
        <Field label="Team name" required maxLength={80} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <label className="block text-[13px] font-medium">Description<textarea className="field mt-1.5 min-h-20 font-normal" maxLength={400} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <p className="text-[13px] text-soft">Your personal projects and files stay yours. Only what you add to the team is shared.</p>
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={busy || !name.trim()}>Create team</Button></div>
      </form>
    </Modal>
  )
}
