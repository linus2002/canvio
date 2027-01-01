import { CirclePlay, Info, LayoutPanelTop, Link2, ListTree, MessageSquarePlus, MousePointerClick, Music, Play, RotateCcw, Split, SquareStack, Undo2 } from 'lucide-react'
import { Button, type IconType } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { newBlock } from '@/features/interactive/block'
import { PIECES, popupPage, unitNow, type Piece } from '@/features/interactive/pieces'
import { useEditor } from '@/stores/editor'
import type { BlockSpec } from '@/types'
import { Group } from './parts'

const ICONS: Record<string, IconType> = { next: MousePointerClick, back: Undo2, choice: Split, link: Link2, menu: ListTree, spot: Info, more: MessageSquarePlus, cards: SquareStack, again: RotateCcw }
const Item = ({ icon: Icon, name, about, onClick }: { icon: IconType; name: string; about: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-lg border border-line p-2.5 text-left hover:border-brand hover:bg-brand-soft"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-deep"><Icon size={16} /></span><span className="min-w-0"><span className="block text-[13px] font-medium">{name}</span><span className="block text-xs text-soft">{about}</span></span></button>
)

async function add(p: Piece): Promise<void> {
  const ed = editor(), ids = await ed.addSerialized(p.build(unitNow(), useEditor.getState().pages), ed.centre())
  // The one that does something is the one to go on with.
  const act = useEditor.getState().pages.length && ed.canvas.getObjects().filter((o) => ids.includes((o as { id?: string }).id ?? '') && (o as { act?: unknown }).act)
  if (act && act.length) ed.select([(act[0] as { id?: string }).id!])
  useEditor.setState({ inspector: 'interact' })
}
const control = (kind: BlockSpec['kind']) => { const { width, height } = useEditor.getState(); void editor().addBlock(newBlock(kind, { width, height })).then(() => useEditor.setState({ inspector: 'interact' })) }

export default function InteractPanel() {
  const popups = useEditor((s) => s.pages.filter((p) => p.popup).length)
  const some = (...ids: string[]) => <div className="space-y-2">{PIECES.filter((p) => ids.includes(p.id)).map((p) => <Item key={p.id} icon={ICONS[p.id]} name={p.name} about={p.about} onClick={() => void add(p)} />)}</div>
  return <>
    <Button variant="soft" className="mb-5 w-full" icon={Play} onClick={() => { editor().flush(); useEditor.setState({ dialog: 'play' }) }}>Preview</Button>
    <Group title="Buttons">{some('next', 'back', 'choice', 'link', 'menu', 'again')}</Group>
    <Group title="Show more">{some('spot', 'more', 'cards')}<div className="mt-2"><Item icon={LayoutPanelTop} name="Popup" about="A small page that opens on top" onClick={() => { const { pages, base } = useEditor.getState(); editor().addPage(pages.at(-1)!.id, popupPage(`Popup ${popups + 1}`, base)); useEditor.setState({ inspector: 'interact' }) }} /></div></Group>
    <Group title="Sound and video"><div className="space-y-2"><Item icon={CirclePlay} name="Video" about="Your own file, YouTube or Vimeo" onClick={() => control('video')} /><Item icon={Music} name="Sound" about="A player for music or a voice" onClick={() => control('audio')} /></div></Group>
    <p className="text-xs text-soft">Any other element can do something too. Select it and choose Interact in the bar above the page.</p>
  </>
}
