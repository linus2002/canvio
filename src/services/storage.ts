import { ApiError } from './workspace/api'
import { openDB, type IDBPDatabase } from 'idb'

export type Collection =
  | 'designs' | 'contents' | 'assets' | 'folders' | 'brandKits' | 'comments' | 'activity' | 'settings'
  | 'assetFolders' | 'collections' | 'uploads' | 'outbox'

export interface Change { id: string; collection: Collection; itemId: string; gone: boolean; at: number }
export interface WriteOptions {
  /** Set while copying from the cloud, so what came down is not sent straight back up. */
  silent?: boolean
}

/**
 * The only door to records. Swap `storage` for a cloud-backed implementation of this
 * interface and nothing above this file has to change.
 */
export interface StorageAdapter {
  list<T>(collection: Collection): Promise<T[]>
  get<T>(collection: Collection, id: string): Promise<T | undefined>
  put<T extends { id: string }>(collection: Collection, item: T, o?: WriteOptions): Promise<void>
  putMany(items: { collection: Collection; item: { id: string } }[], o?: WriteOptions): Promise<void>
  remove(collection: Collection, id: string, o?: WriteOptions): Promise<void>
}

/** Bytes, kept apart from the records that describe them. A cloud bucket can stand in for this. */
export interface FileStore {
  get(ref: string): Promise<Blob | undefined>
  put(ref: string, blob: Blob): Promise<void>
  remove(ref: string): Promise<void>
  /** Measured from what is stored, not from what the records say. */
  sizes(): Promise<Map<string, number>>
}

/** In front of the name of a film: its light copy, which only the video editor uses. */
export const LIGHT = 'light-'

const COLLECTIONS: Collection[] = [
  'designs', 'contents', 'assets', 'folders', 'brandKits', 'comments', 'activity', 'settings',
  'assetFolders', 'collections', 'uploads', 'outbox',
]
/** What a connected cloud library keeps a copy of. */
export const SYNCED: Collection[] = ['designs', 'contents', 'assets', 'folders', 'brandKits', 'assetFolders', 'collections']

export class OtherTabOpen extends Error {
  constructor() { super('CANVIO was updated, but another tab still has the older version open. Close the other CANVIO tabs, then try again.') }
}

let db: Promise<IDBPDatabase> | undefined
function open(): Promise<IDBPDatabase> {
  return (db ??= new Promise<IDBPDatabase>((resolve, reject) => {
    openDB('canvio', 2, {
      upgrade(d) {
        for (const c of [...COLLECTIONS, 'files']) if (!d.objectStoreNames.contains(c)) d.createObjectStore(c, { keyPath: 'id' })
      },
      blocked: () => { db = undefined; reject(new OtherTabOpen()) },
      // A newer version is waiting in another tab. Letting go of the database lets it start.
      blocking: (_now, _next, e) => { (e.target as IDBDatabase).close(); db = undefined },
      terminated: () => { db = undefined },
    }).then(resolve, reject)
  }).catch((e) => { db = undefined; throw e }))
}

/* Safari cannot keep files in its database in a private window. There they are kept as plain bytes, and
   become files again when they are read. */
interface Packed { packed: ArrayBuffer; type: string }
const isPacked = (v: unknown): v is Packed => !!v && typeof v === 'object' && (v as Packed).packed instanceof ArrayBuffer
let pack = false
async function packed<T>(v: T): Promise<T> {
  if (v instanceof Blob) return { packed: await v.arrayBuffer(), type: v.type } satisfies Packed as T
  if (!v || typeof v !== 'object') return v
  const out = { ...v } as Record<string, unknown>
  // Files sit on a record itself, never deeper.
  for (const [k, x] of Object.entries(out)) if (x instanceof Blob) out[k] = { packed: await x.arrayBuffer(), type: x.type } satisfies Packed
  return out as T
}
function unpacked<T>(v: T): T {
  if (!v || typeof v !== 'object') return v
  for (const [k, x] of Object.entries(v)) if (isPacked(x)) (v as Record<string, unknown>)[k] = new Blob([x.packed], { type: x.type })
  return v
}
const noBlobs = (e: unknown) => e instanceof DOMException && (e.name === 'UnknownError' || e.name === 'DataCloneError') && /blob|file/i.test(e.message)
/** Runs `write` as it is, and once more with plain bytes where the browser refuses files. */
async function store<T>(item: T, write: (item: T) => Promise<unknown>): Promise<void> {
  if (!pack) {
    try { await write(item); return } catch (e) { if (!noBlobs(e)) throw e; pack = true }
  }
  await write(Array.isArray(item) ? ((await Promise.all(item.map(async (i: { item?: object }) => (i.item ? { ...i, item: await packed(i.item) } : i)))) as T) : await packed(item))
}

class IndexedDbAdapter implements StorageAdapter {
  /** While true, every change is also noted in the outbox, in the same step, for the cloud copy. */
  tracking = false
  onTracked: () => void = () => undefined
  /** Things that live in the online workspace have their home there, and stay out of the cloud copy. */
  skip: (c: Collection, id: string, item?: object) => boolean = () => false

  async list<T>(c: Collection) {
    return ((await (await open()).getAll(c)) as T[]).map(unpacked)
  }
  async get<T>(c: Collection, id: string) {
    return unpacked((await (await open()).get(c, id)) as T | undefined)
  }
  put<T extends { id: string }>(c: Collection, item: T, o?: WriteOptions) {
    return this.putMany([{ collection: c, item }], o)
  }
  async putMany(items: { collection: Collection; item: { id: string } }[], o?: WriteOptions) {
    if (!items.length) return
    await this.write(items.map((i) => ({ collection: i.collection, id: i.item.id, item: i.item })), o)
  }
  async remove(c: Collection, id: string, o?: WriteOptions) {
    await this.write([{ collection: c, id }], o)
  }

  private write(items: { collection: Collection; id: string; item?: { id: string } }[], o?: WriteOptions) {
    return store(items, (l) => this.writeAll(l, o))
  }
  private async writeAll(items: { collection: Collection; id: string; item?: { id: string } }[], o?: WriteOptions) {
    const noted = this.tracking && !o?.silent ? items.filter((i) => SYNCED.includes(i.collection) && !this.skip(i.collection, i.id, i.item)) : []
    const tx = (await open()).transaction([...new Set<string>([...items.map((i) => i.collection), ...(noted.length ? ['outbox'] : [])])], 'readwrite')
    // The fraction tells two changes of the same moment apart.
    const at = Date.now() + Math.random()
    await Promise.all([
      ...items.map((i) => (i.item ? tx.objectStore(i.collection).put(i.item) : tx.objectStore(i.collection).delete(i.id))),
      ...noted.map((i) => tx.objectStore('outbox').put({ id: `${i.collection}:${i.id}`, collection: i.collection, itemId: i.id, gone: !i.item, at } satisfies Change)),
      tx.done,
    ])
    if (noted.length) this.onTracked()
  }
}

class IndexedDbFiles implements FileStore {
  async get(ref: string) { return unpacked((await (await open()).get('files', ref)) as { blob: Blob } | undefined)?.blob }
  async put(ref: string, blob: Blob) { await store({ id: ref, blob }, async (item) => (await open()).put('files', item)) }
  /** A light copy goes together with its film. */
  async remove(ref: string) { const d = await open(); await Promise.all([d.delete('files', ref), d.delete('files', LIGHT + ref)]) }
  async sizes() {
    const out = new Map<string, number>()
    let at = await (await open()).transaction('files').store.openCursor()
    while (at) { out.set(String(at.key), unpacked(at.value as { blob: Blob }).blob.size); at = await at.continue() }
    return out
  }
}

export const local = new IndexedDbAdapter()
export const storage: StorageAdapter = local
export const files: FileStore = new IndexedDbFiles()

export interface Room { used: number; quota: number; free: number }
/** The browser's own estimate. It is rounded, and undefined where the browser gives none. */
export async function room(): Promise<Room | undefined> {
  const e = await navigator.storage?.estimate?.().catch(() => undefined)
  return e?.quota ? { used: e.usage ?? 0, quota: e.quota, free: Math.max(0, e.quota - (e.usage ?? 0)) } : undefined
}

export function storageErrorMessage(e: unknown): string {
  if (e instanceof OtherTabOpen || e instanceof ApiError) return e.message
  return e instanceof DOMException && e.name === 'QuotaExceededError'
    ? 'Your browser storage is full. Delete some uploads or old designs, then try again.'
    : 'CANVIO could not save to browser storage. Check that private browsing is off.'
}
