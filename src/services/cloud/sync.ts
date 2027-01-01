import { files, local, SYNCED, type Change } from '@/services/storage'
import type { Asset, DesignContent, DesignMeta } from '@/types'
import { uid } from '@/utils'
import { pack, same, unpack } from './pack'
import { CloudError, type CloudProvider, type Cursor, type Incoming, type Key, type Outgoing } from './provider'

/* Keeps this browser's library and the cloud copy the same. The browser is always written first, so everything works offline.
   Changes go up from the outbox; changes made elsewhere come down in the order they were made. */

export interface Link { id: 'cloud'; on: boolean; target: string; cursor: Cursor | null }
interface Revs { id: 'cloud-revs'; revs: Record<string, string> }
interface Held { id: 'cloud-held'; keys: Key[] }

const keyOf = (k: Key) => `${k.collection}:${k.itemId}`
export const readLink = (): Promise<Link | undefined> => local.get<Link>('settings', 'cloud')
export const writeLink = (l: Link): Promise<void> => local.put('settings', l)

export interface Report { sent: number; received: number; copies: string[]; tooLarge: string[]; held: number }
export interface SyncOptions {
  /** Projects that are open in an editor. What comes in for them waits until they are closed. */
  open: () => Promise<Set<string>>
  onProgress?: (text: string) => void
  signal?: AbortSignal
}

/** Puts everything in the outbox once, when a library is connected for the first time. */
export async function queueAll(): Promise<void> {
  for (const c of SYNCED) {
    const list = (await local.list<{ id: string }>(c)).filter((i) => !local.skip(c, i.id, i))
    if (list.length) await local.putMany(list.map((i) => ({ collection: 'outbox' as const, item: { id: `${c}:${i.id}`, collection: c, itemId: i.id, gone: false, at: 1 } as Change })), { silent: true })
  }
}

export async function syncOnce(cloud: CloudProvider, o: SyncOptions): Promise<Report> {
  const report: Report = { sent: 0, received: 0, copies: [], tooLarge: [], held: 0 }
  const revs = (await local.get<Revs>('settings', 'cloud-revs'))?.revs ?? {}
  const held = new Map(((await local.get<Held>('settings', 'cloud-held'))?.keys ?? []).map((k) => [keyOf(k), k]))
  const saveState = async () => { await local.put('settings', { id: 'cloud-revs', revs } satisfies Revs); await local.put('settings', { id: 'cloud-held', keys: [...held.values()] } satisfies Held) }
  const stopped = () => { if (o.signal?.aborted) throw new CloudError('stopped', 'Stopped') }
  const pending = (k: Key) => local.get<Change>('outbox', keyOf(k))
  const settle = async (k: Key, at?: number) => { const c = await pending(k); if (c && (at === undefined || c.at === at)) await local.remove('outbox', keyOf(k), { silent: true }) }
  const isProject = (k: Key) => k.collection === 'designs' || k.collection === 'contents'

  /** Projects whose own version moved to a copy. Their card comes from the cloud too, or it would not match the content. */
  const split = new Set<string>()

  /** Two people changed the same project. Both versions stay: this computer's becomes a copy with its own name. */
  async function keepCopy(id: string): Promise<void> {
    const [meta, content] = await Promise.all([local.get<DesignMeta>('designs', id), local.get<DesignContent>('contents', id)])
    if (!meta || !content) return
    const copy = uid(), title = `${meta.title} (this computer's version)`
    await local.putMany([{ collection: 'contents', item: { ...content, id: copy } }, { collection: 'designs', item: { ...meta, id: copy, title, room: undefined, shares: [] } as DesignMeta }])
    report.copies.push(title)
    split.add(id)
  }

  async function take(i: Incoming): Promise<void> {
    const key = keyOf(i), mine = await pending(i)
    // It moved to the online workspace. The older copy in the cloud is left as it is.
    if (local.skip(i.collection, i.itemId, await local.get(i.collection, i.itemId))) { revs[key] = i.rev; await settle(i); return }
    if (mine) {
      const have = await local.get(i.collection, i.itemId)
      // An edit wins over a deletion made elsewhere, and what goes up next writes over the version seen here.
      if (i.gone && !mine.gone) { revs[key] = i.rev; return }
      if (!i.gone && !mine.gone && !same(await pack(have), i.record)) {
        if (i.collection === 'contents') await keepCopy(i.itemId)
        else if (!(i.collection === 'designs' && split.has(i.itemId))) {
          const time = (x: unknown) => Number((x as { updatedAt?: number; createdAt?: number } | undefined)?.updatedAt ?? (x as { createdAt?: number } | undefined)?.createdAt ?? 0)
          if (time(have) > time(i.record)) { revs[key] = i.rev; return }
        }
      }
      if (!i.gone && mine.gone) { revs[key] = i.rev; return }
      await settle(i)
    }
    if (i.gone) {
      if (i.collection === 'assets') {
        const a = await local.get<Asset>('assets', i.itemId), rest = (await local.list<Asset>('assets')).filter((x) => x.id !== i.itemId)
        for (const ref of [a?.fileRef, a?.thumbRef]) if (ref && !rest.some((x) => x.fileRef === ref || x.thumbRef === ref)) await files.remove(ref)
      }
      await local.remove(i.collection, i.itemId, { silent: true })
    } else await local.put(i.collection, unpack(i.record) as { id: string }, { silent: true })
    revs[key] = i.rev
    report.received++
  }

  async function receive(list: Incoming[]): Promise<void> {
    const open = await o.open()
    // Content before its project card, so a conflict is seen before the card is replaced.
    for (const i of [...list].sort((a, b) => Number(b.collection === 'contents') - Number(a.collection === 'contents'))) {
      stopped()
      if (revs[keyOf(i)] === i.rev) { held.delete(keyOf(i)); continue }
      if (isProject(i) && open.has(i.itemId)) { held.set(keyOf(i), { collection: i.collection, itemId: i.itemId }); continue }
      await take(i)
      held.delete(keyOf(i))
    }
    await saveState()
  }

  /* Down */
  const link = await readLink()
  if (!link) return report
  // Starting a minute back catches a change that was still being written during the last look.
  let from: Cursor | null = link.cursor && { after: new Date(Date.parse(link.cursor.after) - 60_000).toISOString(), afterId: '' }
  for (let more = true; more;) {
    stopped()
    const page = await cloud.changes(from)
    if (page.changes.length) o.onProgress?.('Getting changes')
    await receive(page.changes)
    if (page.cursor) { from = page.cursor; if (!link.cursor || page.cursor.after >= link.cursor.after) { link.cursor = page.cursor; await writeLink({ ...(await readLink() ?? link), cursor: page.cursor }) } }
    more = page.more
  }
  const nowOpen = await o.open(), again = [...held.values()].filter((k) => !nowOpen.has(k.itemId))
  for (let n = 0; n < again.length; n += 40) await receive(await cloud.records(again.slice(n, n + 40)))

  /* Up */
  const queue = (await local.list<Change>('outbox')).filter((c) => !held.has(keyOf(c))).sort((a, b) => a.at - b.at || Number(b.collection === 'assets') - Number(a.collection === 'assets'))
  const uploaded = new Set<string>()
  let done = 0
  for (let n = 0; n < queue.length; n += 20) {
    const batch: { change: Change; out: Outgoing }[] = []
    for (const change of queue.slice(n, n + 20)) {
      stopped()
      const record = change.gone ? undefined : await local.get<Record<string, unknown>>(change.collection, change.itemId)
      if (change.collection === 'assets' && record) {
        const a = record as unknown as Asset & { blob?: Blob }
        // Bytes that have not moved to the file store yet go up next time.
        if (a.blob) continue
        const refs = [a.fileRef, a.thumbRef].filter((r): r is string => !!r && !uploaded.has(r)), there = await cloud.have(refs)
        for (const ref of refs) {
          if (!there.includes(ref)) {
            const bytes = await files.get(ref)
            if (bytes) await cloud.putFile(ref, bytes, a.name, (share) => o.onProgress?.(`Sending ${a.name}${bytes.size > 33_554_432 ? `, ${Math.round(share * 100)}%` : ''}`))
          }
          uploaded.add(ref)
        }
      }
      batch.push({ change, out: { collection: change.collection, itemId: change.itemId, gone: !record, record: record ? await pack(record) : undefined, rev: revs[keyOf(change)] } })
    }
    if (!batch.length) continue
    o.onProgress?.(`Sending ${Math.min(queue.length, done + batch.length)} of ${queue.length}`)
    // Something deleted before it ever went up needs no trace there.
    const never = batch.filter((b) => b.out.gone && !b.out.rev)
    for (const b of never) await settle(b.change, b.change.at)
    const go = batch.filter((b) => !never.includes(b))
    if (go.length) for (const r of await cloud.push(go.map((b) => b.out))) {
      const b = go.find((x) => keyOf(x.change) === keyOf(r))!
      if (r.result === 'saved') { revs[keyOf(r)] = r.rev!; await settle(b.change, b.change.at); report.sent++ }
      else if (r.result === 'conflict') held.set(keyOf(r), { collection: r.collection, itemId: r.itemId })
      else report.tooLarge.push(String((b.out.record as { title?: string; name?: string } | undefined)?.title ?? (await local.get<DesignMeta>('designs', r.itemId))?.title ?? r.itemId))
    }
    done += batch.length
    await saveState()
  }
  const late = [...held.values()].filter((k) => !nowOpen.has(k.itemId))
  for (let n = 0; n < late.length; n += 40) await receive(await cloud.records(late.slice(n, n + 40)))
  report.held = held.size
  return report
}
