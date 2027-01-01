import { AlignLeft, ArrowUpDown, AtSign, Cable, CalendarDays, ChartColumn, Check, CircleDot, CirclePlay, Flag, Gauge, Globe, Hash, Images, Info, Layers2, LayoutPanelTop, Link2, ListChecks, ListCollapse, ListFilter, ListTree, MessageSquarePlus, MousePointerClick, Music, Paperclip, Play, RectangleEllipsis, RotateCcw, Route, Split, SquareStack, TextCursorInput, ThumbsUp, Undo2 } from 'lucide-react'
import { Button, type IconType } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { newQuestion, newWorded, type Preset, type Worded as WordedKind } from '@/features/interactive/ask'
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
const put = (make: (page: { width: number; height: number }) => BlockSpec) => { const { width, height } = useEditor.getState(); void editor().addBlock(make({ width, height })).then(() => useEditor.setState({ inspector: 'interact' })) }
const control = (kind: 'video' | 'audio') => put((p) => newBlock(kind, p))
const ASKS: { id: Preset; name: string; icon: IconType }[] = [
  { id: 'one', name: 'One answer', icon: CircleDot }, { id: 'many', name: 'Several answers', icon: ListChecks }, { id: 'truth', name: 'True or false', icon: Check }, { id: 'yesno', name: 'Yes or no', icon: ThumbsUp }, { id: 'picture', name: 'Picture choice', icon: Images }, { id: 'list', name: 'Dropdown list', icon: ListFilter },
  { id: 'short', name: 'Short answer', icon: TextCursorInput }, { id: 'long', name: 'Long answer', icon: AlignLeft }, { id: 'number', name: 'Number', icon: Hash }, { id: 'email', name: 'Email address', icon: AtSign }, { id: 'date', name: 'Date', icon: CalendarDays }, { id: 'file', name: 'Files', icon: Paperclip }, { id: 'blanks', name: 'Fill the blanks', icon: RectangleEllipsis }, { id: 'match', name: 'Matching', icon: Cable }, { id: 'order', name: 'Put in order', icon: ArrowUpDown },
]
const Worded = ({ kind, icon, name, about }: { kind: WordedKind; icon: IconType; name: string; about: string }) => <Item {...{ icon, name, about }} onClick={() => put((p) => newWorded(kind, p))} />

export default function InteractPanel() {
  const popups = useEditor((s) => s.pages.filter((p) => p.popup).length)
  const some = (...ids: string[]) => <div className="space-y-2">{PIECES.filter((p) => ids.includes(p.id)).map((p) => <Item key={p.id} icon={ICONS[p.id]} name={p.name} about={p.about} onClick={() => void add(p)} />)}</div>
  const kind = useEditor((s) => s.base.play?.kind), groups: Record<string, React.ReactNode> = {
    Buttons: <Group key="Buttons" title="Buttons">{some('next', 'back', 'choice', 'link', 'menu', 'again')}</Group>,
    'Show more': <Group key="Show more" title="Show more">{some('spot', 'more', 'cards')}<div className="mt-2"><Item icon={LayoutPanelTop} name="Popup" about="A small page that opens on top" onClick={() => { const { pages, base } = useEditor.getState(); editor().addPage(pages.at(-1)!.id, popupPage(`Popup ${popups + 1}`, base)); useEditor.setState({ inspector: 'interact' }) }} /></div></Group>,
    Questions: <Group key="Questions" title="Questions"><div className="grid grid-cols-2 gap-1.5">{ASKS.map((a) => <button key={a.id} type="button" onClick={() => put((p) => newQuestion(a.id, p))} className="flex items-center gap-2 rounded-lg border border-line p-2 text-left text-[12.5px] leading-tight hover:border-brand hover:bg-brand-soft"><a.icon size={15} className="shrink-0 text-brand-deep" />{a.name}</button>)}</div>
      <div className="mt-2"><Worded kind="finish" icon={Flag} name="Finish and result" about="Ends the questions and shows the score" /></div></Group>,
    Learning: <Group key="Learning" title="Learning"><div className="space-y-2"><Worded kind="flash" icon={Layers2} name="Flashcards" about="Turn a card, then say if you knew it" /><Worded kind="fold" icon={ListCollapse} name="Fold-out panels" about="Lines that open to show more" /><Worded kind="path" icon={Route} name="Progress list" about="What is done and what comes next" /></div></Group>,
    Numbers: <Group key="Numbers" title="Numbers"><div className="space-y-2"><Worded kind="stat" icon={Gauge} name="Counting number" about="Counts up when its page opens" /><Worded kind="chart" icon={ChartColumn} name="Chart to explore" about="Bars that say more when pointed at" /></div></Group>,
    'Sound and video': <Group key="Sound and video" title="Sound and video"><div className="space-y-2"><Item icon={CirclePlay} name="Video" about="Your own file, YouTube or Vimeo" onClick={() => control('video')} /><Item icon={Music} name="Sound" about="A player for music or a voice" onClick={() => control('audio')} /></div></Group>,
  }
  // What the project is for comes first.
  const order = kind === 'quiz' || kind === 'form' || kind === 'lesson' ? ['Questions', 'Learning', 'Buttons', 'Show more', 'Numbers', 'Sound and video'] : ['Buttons', 'Show more', 'Questions', 'Learning', 'Numbers', 'Sound and video']
  return <>
    <div className="mb-5 grid grid-cols-2 gap-2"><Button variant="soft" icon={Play} onClick={() => { editor().flush(); useEditor.setState({ dialog: 'play' }) }}>Preview</Button><Button icon={Globe} onClick={() => { editor().flush(); useEditor.setState({ dialog: 'publish' }) }}>Publish</Button></div>
    {order.map((k) => groups[k])}
    <p className="text-xs text-soft">Any other element can do something too. Select it and choose Interact in the bar above the page.</p>
  </>
}
