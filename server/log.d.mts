import type { Log } from './workspace/app.mjs'
export const clean: (v: unknown) => unknown
export const silent: Log
export function logger(o?: { level?: string; json?: boolean; url?: string; token?: string; write?: (line: string, level: string) => void }): Log
