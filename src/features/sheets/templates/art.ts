import { seedSheets } from '@shared/sheets.mjs'
import { cover } from '../book'
import { ensureSheetFonts } from '../fonts'
import { Model } from '../model'
import type { SheetTemplate } from '.'

/** A picture of a template, drawn from the template itself. */
export async function templateArt(t: SheetTemplate): Promise<string> {
  const book = t.make()
  await ensureSheetFonts(book)
  const m = new Model(seedSheets({ title: t.name, width: 1, height: 1, sheets: book.sheets }))
  try { await m.settled(); const b = await cover(m); return b ? URL.createObjectURL(b) : '' } finally { m.destroy() }
}
