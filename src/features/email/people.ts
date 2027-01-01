import { loadContent, settleDraft, useLibrary } from '@/stores/library'
import type { EmailDoc, EmailField } from '@/types'
import { complete, fieldKey, type Person } from './merge'

/* The people an email goes to, read from a spreadsheet. The email only remembers which one and what each column
   means. The people stay in the spreadsheet, under its own permissions. */

export interface List { sheet: string; name: string; columns: string[]; rows: string[][] }
export const MOST = 5000

/** All sheets of a spreadsheet, with the first filled row as the names of the columns. Null when it is gone. */
export async function readLists(id: string): Promise<List[] | null> {
  const d = useLibrary.getState().designs.find((x) => x.id === id && !x.trashedAt)
  if (!d) return null
  await settleDraft(id)
  const c = await loadContent(id)
  if (!c?.sheet) return null
  const [{ cleanSheets, seedSheets }, { Model }] = await Promise.all([import('@shared/sheets.mjs'), import('@/features/sheets/model')])
  const m = new Model(seedSheets({ sheets: cleanSheets(c.sheet.sheets), title: d.title, width: 1200, height: 750 }))
  try {
    return m.shown.map((v) => {
      const end = v.calc.used(), row = (r: number) => Array.from({ length: end.c + 1 }, (_, k) => v.text(r, k).trim())
      let top = 0
      // Titles above a table have one filled cell; the names of its columns have more.
      for (let r = 0; r <= Math.min(end.r, 20); r++) if (row(r).filter(Boolean).length >= Math.min(2, end.c + 1)) { top = r; break }
      const names = end.r < 0 ? [] : row(top), keep = names.map((n, k) => ({ n, k })).filter((x, i, a) => x.n && a.findIndex((y) => y.n.toLowerCase() === x.n.toLowerCase()) === i), rows: string[][] = []
      // Rows hidden by a filter are left out, so a filter chooses who gets the email.
      for (let r = top + 1; r <= end.r && rows.length < MOST; r++) if (v.rows.size(r) > 0) { const all = row(r), x = keep.map((k) => all[k.k]); if (x.some(Boolean)) rows.push(x) }
      return { sheet: v.id, name: v.name, columns: keep.map((k) => k.n), rows }
    })
  } finally { m.destroy(); m.doc.destroy() }
}

const ALSO: Record<string, string[]> = {
  first_name: ['firstname', 'given_name', 'name_first', 'voornaam'], last_name: ['lastname', 'surname', 'family_name', 'achternaam'], full_name: ['name', 'fullname', 'contact', 'contact_name', 'customer', 'customer_name', 'client', 'naam'],
  email: ['email_address', 'e_mail', 'mail'], company: ['company_name', 'organisation', 'organization', 'business', 'bedrijf'], job_title: ['title', 'role', 'position', 'job', 'functie'],
}
/** Which column most likely belongs to each field. */
export function guess(fields: EmailField[], columns: string[], had: Record<string, string> = {}): Record<string, string> {
  const keys = columns.map((c) => [fieldKey(c), c] as const)
  return Object.fromEntries(fields.flatMap((f) => { const hit = had[f.key] && columns.includes(had[f.key]) ? had[f.key] : keys.find(([k]) => k === f.key || k === fieldKey(f.label) || ALSO[f.key]?.includes(k))?.[1]; return hit ? [[f.key, hit]] : [] }))
}
export const personOf = (match: Record<string, string>, list: Pick<List, 'columns'>, row: string[]): Person =>
  complete(Object.fromEntries(Object.entries(match).flatMap(([key, c]) => { const i = list.columns.indexOf(c); return i >= 0 ? [[key, row[i] ?? '']] : [] })))

export const nameOfPerson = (p: Person, i: number): string => p.full_name || p.email || `Row ${i + 1}`
/** The list this email is linked to, with the people on it. */
export async function readPeople(doc: EmailDoc): Promise<{ list: List; people: Person[] } | null> {
  const p = doc.people, list = p && (await readLists(p.id))?.find((l) => l.sheet === p.sheet)
  return p && list ? { list, people: list.rows.map((r) => personOf(p.match, list, r)) } : null
}
