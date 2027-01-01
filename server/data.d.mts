export interface Checked { ok: boolean; problems: string[]; schema: number; accounts: number; teams: number; projects: number; files: number }
export function checkData(dir: string, o?: { deep?: boolean }): Promise<Checked>
export function backup(dir: string, into: string): Promise<Checked & { folder: string }>
export function restore(from: string, dir: string): Promise<Checked>
