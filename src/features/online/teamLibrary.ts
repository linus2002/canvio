import { getAsset } from '@/services/assets'
import { registerFontAsset } from '@/services/fonts'
import { storage, type Collection } from '@/services/storage'
import { api, type AssetCard, type TeamRight } from '@/services/workspace/api'
import { addAssets, setTeamRules, useLibrary, type TeamItem, type TeamItemType } from '@/stores/library'
import { toast } from '@/stores/ui'
import { onNews, useWorkspace } from '@/stores/workspace'
import type { Asset, BrandKit } from '@/types'
import { errorMessage, uid } from '@/utils'
import { assetFrom, dropFiles, sendFile } from './projects'

/* What a team shares besides projects: folders, files, collections and brand kits. The server has the
   say; this browser keeps a copy so that lists and pictures are there at once. */

const lib = useLibrary.getState, setLib = useLibrary.setState
const KEYS = { folder: 'folders', assetFolder: 'assetFolders', collection: 'collections', kit: 'brandKits' } as const satisfies Record<TeamItemType, Collection>
const me = () => useWorkspace.getState().me?.id
const teamNow = (right: TeamRight) => { const { active, teams } = useWorkspace.getState(), t = teams.find((x) => x.id === active); return t?.can.includes(right) ? t : undefined }

/** Kits are changed by dragging in a colour picker, so they are sent once the hand rests. */
const waiting = new Map<string, ReturnType<typeof setTimeout>>()
const bare = (item: TeamItem) => { const { team: _t, id: _i, ...data } = item; return data }
const send = (type: TeamItemType, item: TeamItem) => api('PUT', `/teams/${item.team!.id}/items/${item.id}`, { type, data: bare(item) })

type Listed = TeamItem & { teamId: string; itemType: TeamItemType; createdBy: string; updatedAt: number }

export async function refreshLibrary(teamId: string): Promise<void> {
  const user = me()
  if (!user) return
  const got = await api<{ assets: AssetCard[]; items: Listed[] }>('GET', `/teams/${teamId}/library`)
  if (me() !== user) return
  const had = new Map(lib().assets.map((a) => [a.id, a])), assets = got.assets.map((c) => assetFrom(c, user, had.get(c.id)))
  const fresh = assets.filter((a) => JSON.stringify(a) !== JSON.stringify(had.get(a.id)))
  if (fresh.length) {
    await storage.putMany(fresh.map((item) => ({ collection: 'assets' as const, item })))
    addAssets(fresh)
    for (const a of fresh) if (a.type === 'font') void registerFontAsset(a).catch(() => undefined)
  }
  const ids = new Set(assets.map((a) => a.id))
  await dropFiles((a) => a.online?.teamId === teamId && !ids.has(a.id))
  for (const type of Object.keys(KEYS) as TeamItemType[]) {
    const key = KEYS[type], next = got.items.filter((i) => i.itemType === type && !waiting.has(i.id)).map(({ teamId: _t, itemType: _y, createdBy, ...i }) => ({ ...i, team: { id: teamId, user, by: createdBy } }) as TeamItem)
    const keep = new Set([...next.map((i) => i.id), ...waiting.keys()]), old = (await storage.list<TeamItem>(key)).filter((i) => i.team?.id === teamId)
    for (const i of old) if (!keep.has(i.id)) await storage.remove(key, i.id)
    const was = new Map(old.map((i) => [i.id, JSON.stringify(i)])), changed = next.filter((i) => was.get(i.id) !== JSON.stringify(i))
    if (changed.length) await storage.putMany(changed.map((item) => ({ collection: key, item })))
    if (changed.length || old.some((i) => !keep.has(i.id)) || next.some((n) => !(lib()[key] as TeamItem[]).some((x) => x.id === n.id)))
      setLib((s) => ({ [key]: [...(s[key] as TeamItem[]).filter((i) => i.team?.id !== teamId || waiting.has(i.id)), ...next].sort((a, b) => a.name.localeCompare(b.name)) }))
  }
}
async function forget(teamId: string): Promise<void> {
  for (const key of Object.values(KEYS)) {
    for (const i of (await storage.list<TeamItem>(key)).filter((x) => x.team?.id === teamId)) await storage.remove(key, i.id)
    setLib((s) => ({ [key]: (s[key] as TeamItem[]).filter((i) => i.team?.id !== teamId) }))
  }
  await dropFiles((a) => a.online?.teamId === teamId)
}

/* Files into a team */

/** Sends a file that is in this library to a team. `asId` other than its own makes a copy. */
async function sendToTeam(a: Asset, teamId: string, asId: string, change: Partial<Asset> = {}): Promise<Asset> {
  const card = await sendFile(`/teams/${teamId}/assets/${asId}`, a.id, asId, { folderId: null, ...change })
  if (!card) throw new Error(`${a.name} is missing from this browser`)
  const next = assetFrom({ ...card, hasThumb: card.hasThumb || !!a.thumbRef }, me()!, { ...a, starred: false, accessedAt: undefined })
  await storage.put('assets', next)
  addAssets([next])
  return next
}
/** Gives a team its own copies. The files they were made from stay personal. */
export async function shareAssets(ids: string[], teamId: string): Promise<Map<string, string>> {
  const made = new Map<string, string>()
  for (const a of lib().assets.filter((x) => ids.includes(x.id))) made.set(a.id, (await sendToTeam(a, teamId, uid())).id)
  return made
}
export async function shareKit(kit: BrandKit, teamId: string): Promise<void> {
  const files = await shareAssets([...new Set(Object.values(kit.files).flat())], teamId), now = Date.now()
  const copy: BrandKit = { ...kit, id: uid(), createdAt: now, updatedAt: now, team: { id: teamId, user: me()!, by: me()! }, files: Object.fromEntries(Object.entries(kit.files).map(([k, l]) => [k, l.map((x) => files.get(x)).filter(Boolean)])) as BrandKit['files'] }
  await send('kit', copy)
  await refreshLibrary(teamId)
}

const FILE_FACTS = ['name', 'folderId', 'tags', 'description', 'role', 'trashedAt'] as const
setTeamRules({
  mark: (right) => { const t = teamNow(right); return t && { id: t.id, user: me()!, by: me()! } },
  async put(type, item) {
    if (type !== 'kit') return void (await send(type, item))
    clearTimeout(waiting.get(item.id))
    if (!lib().brandKits.some((k) => k.id === item.id)) return void (await send(type, item))
    waiting.set(item.id, setTimeout(() => {
      const now = lib().brandKits.find((k) => k.id === item.id)
      void (now ? send('kit', now) : Promise.resolve()).then(() => { waiting.delete(item.id) }, (e) => { waiting.delete(item.id); toast(errorMessage(e), 'error'); void refreshLibrary(item.team!.id).catch(() => undefined) })
    }, 500))
  },
  async remove(item) { clearTimeout(waiting.get(item.id)); waiting.delete(item.id); await api('DELETE', `/teams/${item.team!.id}/items/${item.id}`) },
  async patchFile(a, patch) {
    const body = Object.fromEntries(FILE_FACTS.filter((k) => k in patch && patch[k] !== a[k]).map((k) => [k, patch[k] ?? null]))
    if (Object.keys(body).length) await api('PATCH', `/assets/${a.id}`, body)
  },
  removeFile: (a) => api('DELETE', `/assets/${a.id}`),
  adopt: (a, teamId) => sendToTeam(a, teamId, a.id, { folderId: a.folderId }),
  async copy(a, change) {
    const t = teamNow('upload'), id = uid()
    if (t) return sendToTeam(a, t.id, id, { name: change.name, folderId: change.folderId ?? null })
    // Outside the team the copy is this person's own, so its bytes have to be here.
    if (!(await getAsset(a.id))) throw new Error(`${a.name} could not be fetched`)
    const { online: _o, folderId: _f, hidden: _h, ...mine } = lib().assets.find((x) => x.id === a.id) ?? a
    const next: Asset = { ...mine, ...change, id, source: 'made' }
    await storage.put('assets', next)
    addAssets([next])
    return next
  },
})
/** Decides who may change a team file: everyone who can edit, or only the person who added it. */
export async function setEditable(a: Asset, editableBy: 'editors' | 'owner'): Promise<void> {
  await api('PATCH', `/assets/${a.id}`, { editableBy })
  const next = { ...a, online: { ...a.online!, editableBy } }
  await storage.put('assets', next)
  addAssets([next])
}

let known: string[] = []
useWorkspace.subscribe((s) => {
  // Without a connection the teams are the ones known from last time, and so is what they share.
  if (!s.me) { known = []; return }
  if (s.phase !== 'in') return
  const now = s.teams.map((t) => t.id), gone = known.filter((id) => !now.includes(id)), fresh = now.filter((id) => !known.includes(id))
  known = now
  for (const id of gone) void forget(id).catch(() => undefined)
  for (const id of fresh) void refreshLibrary(id).catch(() => undefined)
})
const soon = new Map<string, ReturnType<typeof setTimeout>>()
onNews((n) => {
  if (n.type !== 'library') return
  clearTimeout(soon.get(n.teamId))
  soon.set(n.teamId, setTimeout(() => void refreshLibrary(n.teamId).catch(() => undefined), 250))
})
