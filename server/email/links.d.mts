export interface Checked { url: string; ok: boolean; status?: number; why?: string }
export const isPublic: (ip: string) => boolean
export function linkChecker(o?: { find?: (host: string, options: object, done: (e: Error | null, list?: { address: string; family: number }[]) => void) => void; testHost?: string; ms?: number }): (urls: string[]) => Promise<Checked[]>
