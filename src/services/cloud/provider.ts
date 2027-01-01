import type { Change } from '@/services/storage'

/* What CANVIO needs from a cloud library. Sanity is one way to provide it; another service only has to implement this. */

export type Key = Pick<Change, 'collection' | 'itemId'>
export interface Outgoing extends Key { gone: boolean; record?: unknown; rev?: string }
export interface Incoming extends Key { gone: boolean; rev: string; at: string; record?: unknown }
export interface Cursor { after: string; afterId: string }
export interface PushResult extends Key { result: 'saved' | 'conflict' | 'too-large'; rev?: string }
export interface CloudStatus { configured: boolean; ok?: boolean; project?: string; dataset?: string; code?: string; message?: string; records?: number; files?: number; bytes?: number }

export interface CloudProvider {
  name: string
  status(): Promise<CloudStatus>
  /** Writes each change only over the version named by `rev`. */
  push(changes: Outgoing[]): Promise<PushResult[]>
  changes(from: Cursor | null): Promise<{ changes: Incoming[]; cursor: Cursor | null; more: boolean }>
  records(keys: Key[]): Promise<Incoming[]>
  /** Which of these files are already there. */
  have(refs: string[]): Promise<string[]>
  putFile(ref: string, file: Blob, name: string, onProgress?: (share: number) => void): Promise<void>
  getFile(ref: string): Promise<Blob | undefined>
}

export class CloudError extends Error {
  constructor(readonly code: string, message: string) { super(message) }
}
