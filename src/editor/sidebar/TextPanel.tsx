import { editor } from '@/editor/canvas/EditorController'
import { addText, dragProps } from '@/editor/elements/insert'
import { text } from '@/features/templates/dsl'
import { useEditor } from '@/stores/editor'
import type { SerializedObject } from '@/types'
import { loadDesignFonts } from '@/services/fonts'
import { Group } from './parts'

void loadDesignFonts()

const PRESETS = [['heading', 'Add a heading', 'text-2xl font-bold'], ['subheading', 'Add a subheading', 'text-lg font-semibold'], ['body', 'Add body text', 'text-sm']] as const

/** Pairings are measured on a 100-unit page and scaled to the real one. */
const PAIRS: { name: string; head: [string, string, number]; sub: [string, string, number]; make: (u: number, w: number) => SerializedObject[] }[] = [
  { name: 'Editorial', head: ['The long table', 'Playfair Display', 700], sub: ['Notes on eating together', 'Lora', 400], make: (u, w) => [text('The long table', 0, 0, w, 11 * u, { f: 'Playfair Display', wt: 700, a: 'center' }), text('Notes on eating together', 0, 15 * u, w, 4 * u, { f: 'Lora', a: 'center', i: true })] },
  { name: 'Poster', head: ['OPEN LATE', 'Bebas Neue', 400], sub: ['Every Thursday until ten', 'Poppins', 500], make: (u, w) => [text('OPEN LATE', 0, 0, w, 19 * u, { f: 'Bebas Neue', a: 'center' }), text('Every Thursday until ten', 0, 23 * u, w, 4 * u, { wt: 500, a: 'center' })] },
  { name: 'Friendly', head: ['hello, summer', 'Pacifico', 400], sub: ['Picnics, porches, peaches', 'Nunito', 700], make: (u, w) => [text('hello, summer', 0, 0, w, 11 * u, { f: 'Pacifico', a: 'center' }), text('Picnics, porches, peaches', 0, 20 * u, w, 4 * u, { f: 'Nunito', wt: 700, a: 'center' })] },
  { name: 'Modern', head: ['Built to be used', 'Space Grotesk', 700], sub: ['A short guide to better tools', 'Space Grotesk', 400], make: (u, w) => [text('Built to be used', 0, 0, w, 10 * u, { f: 'Space Grotesk', wt: 700, ls: -20 }), text('A short guide to better tools', 0, 14 * u, w, 4 * u, { f: 'Space Grotesk' })] },
  { name: 'Statement', head: ['Half off', 'Archivo Black', 400], sub: ['This weekend only', 'Poppins', 600], make: (u, w) => [text('Half off', 0, 0, w, 16 * u, { f: 'Archivo Black', a: 'center', ls: -20 }), text('This weekend only', 0, 20 * u, w, 5 * u, { wt: 600, a: 'center' })] },
  { name: 'Note', head: ['thank you!', 'Caveat', 700], sub: ['We could not have done it without you', 'Lora', 400], make: (u, w) => [text('thank you!', 0, 0, w, 16 * u, { f: 'Caveat', wt: 700, a: 'center' }), text('We could not have done it without you', 0, 20 * u, w, 3.6 * u, { f: 'Lora', a: 'center' })] },
]

export default function TextPanel() {
  const addPair = async (i: number) => {
    const { width, height } = useEditor.getState()
    const u = Math.min(width, height) / 100
    const w = Math.min(width * 0.8, 84 * u)
    const top = height * 0.38, left = (width - w) / 2
    await editor().addSerialized(PAIRS[i].make(u, w).map((o) => ({ ...o, left: Number(o.left) + left, top: Number(o.top) + top })))
  }
  return (
    <>
      <Group title="Add text">
        <div className="space-y-2">{PRESETS.map(([id, label, cls]) => <button key={id} type="button" onClick={() => void addText(id)} {...dragProps({ type: 'text', preset: id })} className={`w-full rounded-lg border border-line px-3 py-2.5 text-left hover:bg-ground ${cls}`}>{label}</button>)}</div>
      </Group>
      <Group title="Font pairings">
        <div className="grid grid-cols-2 gap-2">
          {PAIRS.map((p, i) => (
            <button key={p.name} type="button" aria-label={`Add ${p.name} pairing`} onClick={() => void addPair(i)} className="flex aspect-[4/3] flex-col items-center justify-center gap-1 overflow-hidden rounded-lg bg-ground px-2 text-center hover:bg-stage">
              <span className="text-xl leading-tight" style={{ fontFamily: `"${p.head[1]}"`, fontWeight: p.head[2] }}>{p.head[0]}</span>
              <span className="text-[10px] leading-tight" style={{ fontFamily: `"${p.sub[1]}"`, fontWeight: p.sub[2] }}>{p.sub[0]}</span>
            </button>
          ))}
        </div>
      </Group>
    </>
  )
}
