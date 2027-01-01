import { ensureFonts, loadDesignFonts } from '@/services/fonts'
import type { WorkbookDoc } from '@/types'

/** Loads the fonts a spreadsheet uses, in every weight and slant it uses them in. */
export async function ensureSheetFonts(b: WorkbookDoc): Promise<void> {
  await loadDesignFonts()
  const uses = new Map<string, { family: string; weight: string; style: string; text: string }>()
  const add = (family: string, bold: boolean, italic: boolean) => uses.set(`${family}|${bold}|${italic}`, { family, weight: bold ? '700' : '400', style: italic ? 'italic' : 'normal', text: 'Aa09$€₱' })
  add('Poppins', false, false); add('Poppins', true, false)
  for (const s of b.sheets) for (const x of Object.values(s.styles)) if (x.font || x.bold || x.italic) add(x.font ?? 'Poppins', !!x.bold, !!x.italic)
  await ensureFonts([...uses.values()])
}
