import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
export const BASE: string
export function isPage(url: string | undefined): boolean
type Say = (event: string, facts?: object) => void
export interface Log { debug: Say; info: Say; warn: Say; error: Say }
export interface Workspace {
  handle(req: IncomingMessage, res: ServerResponse): Promise<void>
  /** Published pages, at `/p/`. */
  visit(req: IncomingMessage, res: ServerResponse): Promise<void>
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): boolean
  resetLink(who: string): string | null
  /** The name of the account, or nothing when there is none. */
  setAdmin(who: string, on: boolean): string | null
  live: { counts(): Record<string, number> }
  usedFiles(): Set<string>
  close(): void
  /** Clears away what has run out, as it does once a day. */
  tidy(now?: number): Promise<Record<string, number>>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  social: any
  routes: { list: { method: string; path: string; options: { guest?: boolean; signed?: boolean } }[] }
}
export function createWorkspace(o: { dir: string; env?: Record<string, string | undefined>; options?: Record<string, unknown>; log?: Log; address?: string }): Workspace
