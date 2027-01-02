import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, CaseSensitive, CopyPlus, Crop, FlipHorizontal2, FlipVertical2, Group, Italic, List, ListOrdered, Lock, LockOpen, Minus, Move,
  CornerDownRight, MousePointerClick, PaintBucket, PenLine, StickyNote, Type, Plus, Spline, Scissors, SlidersHorizontal, Sparkles, Strikethrough, Trash2, Underline, Ungroup, WandSparkles, Zap, Blend, ArrowRightFromLine, ArrowLeftFromLine, SquareRoundCorner, ChartColumn, Shapes, Replace, RotateCcw, RotateCw, Settings2,
} from 'lucide-react'
import { Strip } from '@/components/Strip'
import { BlendPick } from '@/editor/images/BlendPick'
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Button, IconButton, Menu, MenuItem, NumberField, Popover, Segmented, Slider, type IconType } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { editor } from '@/editor/canvas/EditorController'
import { addText, insert } from '@/editor/elements/insert'
import { FRAME_SHAPES, shapePath } from '@/editor/elements/shapes'
import { FontPicker } from '@/editor/text/FontPicker'
import { fontInfo } from '@/services/fonts'
import { useEditor, type Paint, type SelectionInfo } from '@/stores/editor'
import type { LineCap } from '@/types'
import { cx } from '@/utils'
import { backgroundCss } from '@/utils/color'
import { toggleInspector } from './TopBar'

/** Its name shows when the toolbar has room, and as a tooltip otherwise. Text and photos have the most tools, so they need more room. */
const Tool = ({ icon, label, ...rest }: { icon: IconType; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <Button variant="ghost" size="sm" className="h-9 px-2.5" icon={icon} aria-label={label} title={label} {...rest}><span className="hidden group-data-[roomy]/bar:@4xl/bar:inline @7xl/bar:inline">{label}</span></Button>
)

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-line" />
const round = (v: number) => Math.round(v * 10) / 10
const WEIGHTS: Record<number, string> = { 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' }
const solid = (c: string | null): Paint => (c ? { type: 'color', color: c } : null)

function TextTools({ s }: { s: SelectionInfo }) {
  const t = s.text!
  const ed = editor()
  const weights = fontInfo(t.fontFamily)?.weights ?? [400]
  const bold = t.fontWeight >= 600
  const canBold = weights.some((w) => w >= 600) && weights.some((w) => w < 600)
  const size = (v: number) => void ed.setText({ fontSize: Math.max(1, round(v)) })
  const Align = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }[t.align] ?? AlignLeft
  const next = { left: 'center', center: 'right', right: 'justify', justify: 'left' } as const
  return <>
    <FontPicker value={t.fontFamily} onChange={(fontFamily) => void ed.setText({ fontFamily })} />
    <select aria-label="Font weight" className="h-9 shrink-0 rounded-lg border border-field bg-card px-2 text-[13px]" value={t.fontWeight} onChange={(e) => void ed.setText({ fontWeight: Number(e.target.value) })}>{weights.map((w) => <option key={w} value={w}>{WEIGHTS[w] ?? w}</option>)}</select>
    <div className="flex h-9 shrink-0 items-center rounded-lg border border-field">
      <button type="button" aria-label="Smaller text" className="grid h-full w-7 place-items-center rounded-l-lg hover:bg-ground" onClick={() => size(t.fontSize - Math.max(1, t.fontSize * 0.05))}><Minus size={14} /></button>
      <NumberField label="Font size" hideLabel value={t.fontSize} min={1} max={2000} onCommit={size} className="w-14 [&_input]:h-8 [&_input]:border-0 [&_input]:px-1 [&_input]:text-center" />
      <button type="button" aria-label="Larger text" className="grid h-full w-7 place-items-center rounded-r-lg hover:bg-ground" onClick={() => size(t.fontSize + Math.max(1, t.fontSize * 0.05))}><Plus size={14} /></button>
    </div>
    <PaintButton bar label="Text colour" value={s.fill} onChange={(p) => ed.setFill(p)} />
    <IconButton tip="none" icon={Bold} label="Bold" active={bold} disabled={!canBold} onClick={() => void ed.setText({ fontWeight: bold ? 400 : 700 })} />
    <IconButton tip="none" icon={Italic} label="Italic" active={t.italic} onClick={() => void ed.setText({ italic: !t.italic })} />
    <IconButton tip="none" icon={Underline} label="Underline" active={t.underline} onClick={() => void ed.setText({ underline: !t.underline })} />
    <IconButton tip="none" icon={Strikethrough} label="Strikethrough" active={t.strike} onClick={() => void ed.setText({ strike: !t.strike })} />
    <Divider />
    <IconButton tip="none" icon={Align} label={`Aligned ${t.align}`} onClick={() => void ed.setText({ align: next[t.align as 'left'] ?? 'left' })} />
    <IconButton tip="none" icon={List} label="Bullet list" active={t.list === 'bullet'} onClick={() => ed.setTextOption({ list: t.list === 'bullet' ? null : 'bullet' })} />
    <IconButton tip="none" icon={ListOrdered} label="Numbered list" active={t.list === 'number'} onClick={() => ed.setTextOption({ list: t.list === 'number' ? null : 'number' })} />
    <Popover width={264} panelClass="p-4" trigger={({ open, toggle }) => <Tool icon={CaseSensitive} label="Spacing" aria-expanded={open} onClick={toggle} />}>
      <div className="space-y-4">
        <Slider label="Letter spacing" min={-100} max={800} step={5} value={t.spacing} resetTo={0} onChange={(spacing) => void ed.setText({ spacing })} />
        <Slider label="Line height" min={0.6} max={2.5} step={0.05} value={t.lineHeight} resetTo={1.15} onChange={(lineHeight) => void ed.setText({ lineHeight })} />
        <Slider label="Paragraph spacing" min={0} max={2} step={0.05} value={t.paragraph} resetTo={0} onChange={(paragraph) => void ed.setText({ paragraph })} />
        <Segmented label="Letter case" value={t.textCase ?? 'none'} onChange={(v) => ed.setTextOption({ textCase: v === 'none' ? null : (v as 'upper') })} options={[{ value: 'none', label: 'As is' }, { value: 'upper', label: 'AG' }, { value: 'title', label: 'Ag' }, { value: 'lower', label: 'ag' }]} />
        <div className="flex items-center justify-between text-[13px]">Text background<PaintButton solidOnly allowNone label="Text background" value={solid(t.background)} onChange={(p) => ed.setTextOption({ background: p?.type === 'color' ? p.color : null })} /></div>
      </div>
    </Popover>
    <Tool icon={Sparkles} label="Effects" onClick={() => toggleInspector('effects')} />
  </>
}

function StrokeTools({ s, line }: { s: SelectionInfo; line?: boolean }) {
  const ed = editor()
  const max = Math.max(20, Math.round(useEditor.getState().width / 25))
  const caps: { value: LineCap; label: string }[] = [{ value: 'none', label: 'None' }, { value: 'arrow', label: 'Arrow' }, { value: 'dot', label: 'Dot' }]
  return (
    <Popover width={272} panelClass="p-4" trigger={({ open, toggle }) => <Tool icon={line ? Spline : SquareRoundCorner} label={line ? 'Line style' : 'Border'} aria-expanded={open} onClick={toggle} />}>
      <div className="space-y-4">
        <Slider label={line ? 'Thickness' : 'Border width'} min={line ? 1 : 0} max={max} step={0.5} value={s.strokeWidth} onChange={(width) => ed.setStroke({ width })} />
        <Segmented label="Line style" value={s.dash} onChange={(dash) => ed.setStroke({ dash })} options={[{ value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' }, { value: 'dotted', label: 'Dotted' }]} />
        {line && s.line && <>
          <div><p className="mb-1.5 flex items-center gap-2 text-[13px]"><ArrowLeftFromLine size={14} />Start</p><Segmented label="Line start" value={s.line.start} options={caps} onChange={(start) => ed.setLine({ start })} /></div>
          <div><p className="mb-1.5 flex items-center gap-2 text-[13px]"><ArrowRightFromLine size={14} />End</p><Segmented label="Line end" value={s.line.end} options={caps} onChange={(end) => ed.setLine({ end })} /></div>
        </>}
        {!line && <div className="flex items-center justify-between text-[13px]">Border colour<PaintButton solidOnly allowNone label="Border colour" value={solid(s.stroke)} onChange={(p) => ed.setStroke({ color: p?.type === 'color' ? p.color : null, ...(p ? {} : { width: 0 }) })} /></div>}
        {!line && s.radius !== null && <Slider label="Corner rounding" min={0} max={Math.round(Math.min(s.width, s.height) / 2)} value={Math.min(s.radius, Math.min(s.width, s.height) / 2)} format={(v) => String(Math.round(v))} onChange={(v) => ed.setRadius(v)} />}
      </div>
    </Popover>
  )
}

const CARD_SHAPES = ['rounded', 'square', 'pill', 'circle', 'diamond', 'parallelogram', 'hexagon', 'cloud', 'speech', 'ticket']

/** For notes, topics and flowchart steps: the shape behind the words, and what hangs from it. */
function CardTools({ s }: { s: SelectionInfo }) {
  const ed = editor(), c = s.card!
  return <>
    <PaintButton solidOnly label="Card colour" value={solid(c.fill)} onChange={(p) => p?.type === 'color' && ed.setCard({ fill: p.color })} />
    <Popover width={264} panelClass="p-4" trigger={({ open, toggle }) => <Tool icon={Shapes} label="Card shape" aria-expanded={open} onClick={toggle} />}>
      <div className="space-y-4">
        <div className="grid grid-cols-5 gap-1.5">{CARD_SHAPES.map((id) => <button key={id} type="button" aria-label={`Card shape ${id}`} aria-pressed={c.shape === id} onClick={() => ed.setCard({ shape: id })} className={cx('grid aspect-square place-items-center rounded-lg hover:bg-ground', c.shape === id && 'bg-brand-tint')}><svg viewBox="0 0 100 100" className="size-6"><path d={shapePath(id)} fill="currentColor" /></svg></button>)}</div>
        <Slider label="Card border" min={0} max={12} step={0.5} value={c.stroke ? (c.strokeWidth ?? 0) : 0} onChange={(strokeWidth) => ed.setCard({ strokeWidth, stroke: strokeWidth ? (c.stroke ?? '#7100d6') : undefined })} />
        {c.stroke && <div className="flex items-center justify-between text-[13px]">Border colour<PaintButton solidOnly label="Card border colour" value={solid(c.stroke)} onChange={(p) => p?.type === 'color' && ed.setCard({ stroke: p.color })} /></div>}
        <Slider label="Space around words" min={0} max={80} value={c.pad} onChange={(pad) => ed.setCard({ pad })} />
      </div>
    </Popover>
    <Tool icon={CornerDownRight} label="Add branch" title="Add branch (Tab)" onClick={() => void ed.branch('child')} />
    <Divider />
  </>
}

function ConnectorTools({ s }: { s: SelectionInfo }) {
  const ed = editor(), c = s.connector!
  const caps: { value: LineCap; label: string }[] = [{ value: 'none', label: 'None' }, { value: 'arrow', label: 'Arrow' }, { value: 'dot', label: 'Dot' }]
  return (
    <Popover width={280} panelClass="p-4" trigger={({ open, toggle }) => <Tool icon={Spline} label="Connector style" aria-expanded={open} onClick={toggle} />}>
      <div className="space-y-4">
        <Segmented label="Connector route" value={c.route} onChange={(route) => ed.setConnector({ route })} options={[{ value: 'elbow', label: 'Corners' }, { value: 'curved', label: 'Curved' }, { value: 'straight', label: 'Straight' }]} />
        <Slider label="Thickness" min={1} max={16} step={0.5} value={s.strokeWidth} onChange={(width) => ed.setStroke({ width })} />
        <Segmented label="Connector line" value={s.dash} onChange={(dash) => ed.setStroke({ dash })} options={[{ value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' }, { value: 'dotted', label: 'Dotted' }]} />
        <div><p className="mb-1.5 text-[13px]">Start</p><Segmented label="Connector start" value={c.start} options={caps} onChange={(start) => ed.setConnector({ start })} /></div>
        <div><p className="mb-1.5 text-[13px]">End</p><Segmented label="Connector end" value={c.end} options={caps} onChange={(end) => ed.setConnector({ end })} /></div>
      </div>
    </Popover>
  )
}

function ImageTools({ s }: { s: SelectionInfo }) {
  const ed = editor()
  return <>
    <Tool icon={SlidersHorizontal} label="Edit photo" onClick={() => toggleInspector('adjust')} />
    <Tool icon={Crop} label="Crop" onClick={() => useEditor.setState({ dialog: 'crop' })} />
    <Popover width={280} panelClass="p-3.5" trigger={({ open, toggle }) => <Tool icon={Shapes} label="Mask" aria-expanded={open} onClick={toggle} />}>
      <div className="grid grid-cols-6 gap-1.5">
        <button type="button" aria-label="No mask" aria-pressed={!s.image?.mask} onClick={() => ed.setMask(null)} className={cx('grid aspect-square place-items-center rounded-lg text-[11px] text-soft hover:bg-ground', !s.image?.mask && 'bg-brand-tint')}>None</button>
        {FRAME_SHAPES.filter((x) => x !== 'square').map((id) => <button key={id} type="button" aria-label={`Mask with ${id}`} aria-pressed={s.image?.mask === id} onClick={() => ed.setMask(id)} className={cx('grid aspect-square place-items-center rounded-lg hover:bg-ground', s.image?.mask === id && 'bg-brand-tint')}><svg viewBox="0 0 100 100" className="size-6"><path d={shapePath(id)} fill="currentColor" /></svg></button>)}
      </div>
    </Popover>
    <Tool icon={Scissors} label="Remove background" onClick={() => useEditor.setState({ dialog: 'cutout' })} />
    <IconButton tip="none" icon={Replace} label="Replace image" onClick={() => useEditor.setState({ panel: 'uploads' })} />
    <StrokeTools s={s} />
  </>
}

function Swatches({ s }: { s: SelectionInfo }) {
  return <>{s.colors.slice(0, 6).map((c) => <PaintButton key={c} solidOnly label={`Change ${c}`} value={solid(c)} onChange={(p) => p?.type === 'color' && recolor(c, p.color)} />)}</>
}

/** While a picker is open its first colour keeps changing, so follow the colour as it moves. */
let trail: { from: string; to: string; at: number } | null = null
function recolor(original: string, to: string) {
  const from = trail && trail.from === original && Date.now() - trail.at < 4000 ? trail.to : original
  editor().replaceColor(from, to)
  trail = { from: original, to, at: Date.now() }
}

function PageTools() {
  const page = useEditor((x) => x.pages.find((p) => p.id === x.pageId))
  if (!page) return null
  return <>
    <Button variant="ghost" size="sm" className="h-9" aria-label="Background" onClick={() => editor().editBackground()}><PaintBucket size={15} />Background<span className="size-5 rounded ring-1 ring-inset ring-ink/20" style={{ background: backgroundCss(page.background) }} /></Button>
    <Tool icon={Settings2} label="Page settings" onClick={() => toggleInspector('page')} />
    <Divider />
    <Tool icon={Zap} label="Animate" onClick={() => toggleInspector('animate')} />
    <IconButton tip="none" icon={CopyPlus} label="Duplicate page" onClick={() => editor().duplicatePage(page.id)} />
  </>
}

function BoardTools() {
  const ed = editor()
  return <>
    <Tool icon={StickyNote} label="Sticky note" title="Sticky note (N)" onClick={() => void insert({ type: 'card', kind: 'note' })} />
    <Tool icon={Type} label="Text" title="Text (T)" onClick={() => void addText('body')} />
    <Tool icon={Shapes} label="Step" onClick={() => void insert({ type: 'card', kind: 'step' })} />
    <Tool icon={Spline} label="Connector" title="Connector (K)" onClick={() => ed.setTool('connector')} />
    <Tool icon={PenLine} label="Draw" onClick={() => { useEditor.setState({ panel: 'draw' }); ed.setTool('pen') }} />
  </>
}

const Tools = ({ children, roomy }: { children: ReactNode; roomy?: boolean }) => (
  <Strip role="toolbar" aria-label="Editing options" data-roomy={roomy || undefined} onWheel={(e) => { if (!e.shiftKey) e.currentTarget.scrollLeft += e.deltaY }} className="group/bar @container/bar flex h-12 shrink-0 items-center gap-0.5 border-b border-line bg-card px-3">{children}</Strip>
)

export function ContextBar() {
  const s = useEditor((x) => x.selection)
  const tool = useEditor((x) => x.tool), board = useEditor((x) => x.kind === 'whiteboard'), plays = useEditor((x) => !!x.base.play)
  useEffect(() => { trail = null }, [s?.ids.join()])
  if (!s) return <Tools roomy>{tool === 'select' ? (board ? <BoardTools /> : <PageTools />) : <><span className="text-[13px] text-soft">{tool === 'background' ? 'Editing the background. Elements stay put until you are done.' : tool === 'eraser' ? 'Drag over strokes to erase them.' : tool === 'hand' ? 'Drag to move around the page.' : tool === 'connector' ? 'Drag from one element to another to connect them.' : 'Draw on the page. Press Escape when you are done.'}</span><Button size="sm" className="ml-3" onClick={() => { editor().setTool('select'); if (useEditor.getState().inspector === 'background') useEditor.setState({ inspector: null }) }}>Done</Button></>}</Tools>
  const ed = editor()
  const paint = s.kind === 'shape' || s.kind === 'line' || s.kind === 'drawing'
  return (
    <Tools roomy={s.kind !== 'text' && s.kind !== 'image'}>
      {s.locked ? <span className="px-1 text-[13px] text-soft">Locked. Unlock to make changes.</span> : <>
        {s.card && <CardTools s={s} />}
        {s.kind === 'text' && <TextTools s={s} />}
        {paint && <PaintButton label={s.kind === 'shape' ? 'Fill' : 'Colour'} solidOnly={s.kind !== 'shape'} allowNone={s.kind === 'shape'} value={s.fill} onChange={(p) => ed.setFill(p)} />}
        {s.kind === 'shape' && <StrokeTools s={s} />}
        {s.connector ? <ConnectorTools s={s} /> : (s.kind === 'line' || s.kind === 'drawing') && <StrokeTools s={s} line />}
        {s.kind === 'image' && <ImageTools s={s} />}
        {s.kind === 'frame' && <Tool icon={Replace} label="Choose a photo" onClick={() => useEditor.setState({ panel: 'uploads' })} />}
        {s.kind === 'chart' && <Tool icon={ChartColumn} label="Edit data" onClick={() => useEditor.setState({ inspector: 'chart' })} />}
        {(s.kind === 'graphic' || s.kind === 'group' || s.kind === 'multi' || s.kind === 'frame') && <Swatches s={s} />}
        <Divider />
        <Popover width={240} panelClass="p-4" trigger={({ open, toggle }) => <IconButton tip="none" icon={Blend} label="Transparency" aria-expanded={open} onClick={toggle} />}>
          <Slider label="Opacity" min={0} max={1} step={0.01} value={s.opacity} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => ed.setOpacity(v)} />
          <BlendPick s={s} />
        </Popover>
        {s.kind !== 'text' && <Tool icon={WandSparkles} label="Shadow" onClick={() => toggleInspector('effects')} />}
        {!board && <Tool icon={Zap} label="Animate" onClick={() => toggleInspector('animate')} />}
        {plays && <Tool icon={MousePointerClick} label="Interact" onClick={() => toggleInspector('interact')} />}
        <Tool icon={Move} label="Position" onClick={() => toggleInspector('position')} />
        {s.kind !== 'text' && !s.connector && !s.inCell && <Menu width={200} trigger={({ open, toggle }) => <Tool icon={RotateCw} label="Flip and rotate" aria-expanded={open} onClick={toggle} />}>
          <MenuItem icon={FlipVertical2} onSelect={() => ed.flip('x')}>Flip horizontally</MenuItem>
          <MenuItem icon={FlipHorizontal2} onSelect={() => ed.flip('y')}>Flip vertically</MenuItem>
          <MenuItem icon={RotateCcw} onSelect={() => ed.turn(-90)}>Rotate left</MenuItem>
          <MenuItem icon={RotateCw} onSelect={() => ed.turn(90)}>Rotate right</MenuItem>
        </Menu>}
        {s.canGroup && <Tool icon={Group} label="Group" onClick={() => ed.group()} />}
        {s.canUngroup && <Tool icon={Ungroup} label="Ungroup" onClick={() => ed.ungroup()} />}
      </>}
      <div className="sticky -right-3 ml-auto flex h-full shrink-0 items-center bg-card pl-2 pr-1">
        <IconButton tip="none" icon={s.locked ? LockOpen : Lock} label={s.locked ? 'Unlock' : 'Lock'} onClick={() => ed.toggleLock()} />
        <IconButton tip="none" icon={CopyPlus} label="Duplicate" onClick={() => void ed.duplicate()} />
        <IconButton tip="none" icon={Trash2} label="Delete" disabled={s.locked} onClick={() => ed.remove()} />
      </div>
    </Tools>
  )
}
