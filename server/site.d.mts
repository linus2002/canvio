import type { IncomingMessage, ServerResponse } from 'node:http'
export function policy(html: string, publicUrl?: string, pictures?: string[]): string
export function site(dist: string, o?: { publicUrl?: string; secure?: boolean; pictures?: string[] }): (req: IncomingMessage, res: ServerResponse) => Promise<void>
