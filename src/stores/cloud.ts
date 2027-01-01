import { create } from 'zustand'
import { addRemoteFiles } from '@/services/assets'
import { CloudError, type CloudStatus } from '@/services/cloud/provider'
import { sanityCloud } from '@/services/cloud/sanity'
import { queueAll, readLink, syncOnce, writeLink } from '@/services/cloud/sync'
import { files, local, type Change } from '@/services/storage'
import { debounce, errorMessage } from '@/utils'
import { announce, readAll } from './library'
import { toast } from './ui'

interface CloudState {
  phase: 'off' | 'checking' | 'ready' | 'syncing' | 'error'
  status: CloudStatus | null
  /** Connected by the user. Nothing goes up before that. */
  linked: boolean
  progress: string
  message: string
  waiting: number
  last: number | null
  tooLarge: string[]
}
export const useCloud = create<CloudState>(() => ({ phase: 'off', status: null, linked: false, progress: '', message: '', waiting: 0, last: null, tooLarge: [] }))
const set = useCloud.setState, get = useCloud.getState
const cloud = sanityCloud
const targetOf = (s: CloudStatus) => `${s.project}/${s.dataset}`

/* A project that is open anywhere, in any tab, holds a lock with its name. */
const openProjects = async (): Promise<Set<string>> => new Set(((await navigator.locks?.query())?.held ?? []).map((l) => l.name ?? '').filter((n) => n.startsWith('canvio-open:')).map((n) => n.slice(12)))
export function holdProject(id: string): () => void {
  const stop = new AbortController()
  let release = () => undefined as void
  void navigator.locks?.request(`canvio-open:${id}`, { mode: 'shared', signal: stop.signal }, () => new Promise<void>((ok) => { release = ok })).catch(() => undefined)
  return () => { stop.abort(); release(); soon() }
}

const count = async () => set({ waiting: (await local.list<Change>('outbox')).length })
let retry = 0, timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> | undefined

async function run(): Promise<void> {
  if (!get().linked || !navigator.onLine) return
  clearTimeout(timer)
  const work = async () => {
    set({ phase: 'syncing', message: '' })
    const r = await syncOnce(cloud, { open: openProjects, onProgress: (progress) => set({ progress }) })
    if (r.received || r.copies.length) { await readAll(); announce() }
    if (r.copies.length) toast(`Changed on two computers. Both versions were kept: "${r.copies[0]}"${r.copies.length > 1 ? ` and ${r.copies.length - 1} more` : ''}`)
    set({ phase: 'ready', progress: '', last: Date.now(), tooLarge: r.tooLarge })
    retry = 0
  }
  try {
    // One tab at a time, or two would send the same files.
    if (navigator.locks) await navigator.locks.request('canvio-cloud', { ifAvailable: true }, (lock) => (lock ? work() : undefined))
    else await work()
  } catch (e) {
    set({ phase: 'error', progress: '', message: errorMessage(e) })
    // Trouble that only the user can solve is not tried again and again.
    if (!(e instanceof CloudError) || ['offline', 'busy', 'failed'].includes(e.code)) { retry = Math.min(300, retry ? retry * 2 : 20); clearTimeout(timer); timer = setTimeout(() => void syncNow(), retry * 1000) }
  }
  await count().catch(() => undefined)
}
export const syncNow = (): Promise<void> => (running ??= run().finally(() => { running = undefined }))
const soon = debounce(() => { if (get().phase !== 'error') void syncNow() }, 4000)

export async function checkCloud(): Promise<CloudStatus | null> {
  set((s) => ({ phase: s.phase === 'syncing' ? s.phase : 'checking' }))
  try {
    const status = await cloud.status(), link = await readLink()
    const moved = !!link?.on && !!status.configured && link.target !== targetOf(status)
    set({ status, phase: status.ok ? 'ready' : status.configured ? 'error' : 'off', message: moved ? 'The Sanity project in your settings is not the one this library was connected to. Connect again to use it.' : status.message ?? '', linked: !!link?.on && !moved })
    if (moved) { set({ phase: 'error' }); return status }
    return status
  } catch (e) { set({ phase: 'error', message: errorMessage(e) }); return null }
}

let begun = false
function begin(): void {
  local.tracking = true
  if (begun) return
  begun = true
  local.onTracked = () => { void count(); soon() }
  addRemoteFiles(async (a, ref) => { if (a.online) return undefined; if (!get().linked) return undefined; const b = await cloud.getFile(ref).catch(() => undefined); if (b) await files.put(ref, b).catch(() => undefined); return b })
  addEventListener('online', () => void syncNow())
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon() })
  setInterval(() => { if (!document.hidden && get().phase !== 'error') void syncNow() }, 90_000)
}

/** Starts keeping a copy. Everything already here goes up, and what is there comes down. */
export async function connectCloud(): Promise<void> {
  const s = await checkCloud()
  if (!s?.ok) return
  const old = await readLink()
  if (old?.target !== targetOf(s)) { await local.remove('settings', 'cloud-revs'); await local.remove('settings', 'cloud-held') }
  begin()
  await queueAll()
  await writeLink({ id: 'cloud', on: true, target: targetOf(s), cursor: null })
  await count()
  set({ linked: true, last: null, phase: 'syncing' })
  await syncNow()
  // The totals on the page come from the first check, so they are asked for again. A failed sync keeps its own message.
  if (get().phase === 'ready') await checkCloud()
}
/** Stops keeping a copy. Nothing is deleted on either side. */
export async function disconnectCloud(): Promise<void> {
  const l = await readLink()
  if (l) await writeLink({ ...l, on: false })
  local.tracking = false
  clearTimeout(timer)
  set({ linked: false, phase: get().status?.ok ? 'ready' : 'off', progress: '', message: '' })
}

/** Runs before anything is written. Without a connected library it does nothing at all. */
export async function startCloud(): Promise<void> {
  const link = await readLink().catch(() => undefined)
  if (!link?.on) return
  begin()
  await count()
  set({ linked: true })
  if ((await checkCloud())?.ok && get().linked) await syncNow()
}
