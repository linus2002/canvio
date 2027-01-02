import { AudioWaveform, ImagePlus, CornerDownLeft, CornerDownRight, CornerUpLeft, CornerUpRight, Expand, AudioLines, Circle, Plus, Repeat2, X, Rewind, Stamp, ArrowLeft, ArrowRight, ArrowDownToLine, ArrowUpToLine, AlignCenter, AlignLeft, AlignRight, FlipHorizontal2, FlipVertical2, Italic, RotateCw, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { Button, IconButton, NumberField, Segmented, Slider, Toggle } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { FontPicker } from '@/editor/text/FontPicker'
import { EFFECTS, LOOPS } from '@/features/animation/engine'
import { MAX_SIZE, MIN_SIZE, VIDEO_SIZES } from '@/features/templates/categories'
import { fontInfo } from '@/services/fonts'
import type { AnimationEffect, LoopEffect, VideoAudio, VideoClip, VideoEffect, VideoFade, VideoFrame, VideoJoin, VideoLook, VideoOverlay, VideoPoint, VideoSide, VideoSlot } from '@/types'
import { toast } from '@/stores/ui'
import { clamp, cx } from '@/utils'
import { pickAssets } from '@/features/assets/workspace'
import { choosePlace, detachSound, lineUp, putInPlace, replaceMedia, reverseItem, useJob, type Spot } from './clipTools'
import { Masking } from './Masking'
import { Moving, Pace, PlaceSliders } from './Motion'
import { playedFor, sourceAfter, type Paced } from './ramp'
import { Choice, Row, Section, deg, pct, secs } from './fields'
import { Behind, ColourSection, PutBehind, ScreenSection } from './Grading'
import { LINE } from './compositor'
import { lineAt, putPoint } from './loudness'
import { isPicture } from './make'
import { usePlayback } from './player'
import { ENTRANCES, JOINS, SIDED, SIDES, usualSide } from './presets'
import { accepts, canBeClip, isLocked, trackOf, tracksOf } from './rows'
import { change, liftClip, lowerOverlay, patchAudio, patchClip, patchOverlay, removeSelected, setRow, setSize, shiftClip, styleSubtitles, tweak, useVideo, watermark, withLine } from './store'
import { LOUDEST } from './Wave'
import { MIN_LENGTH, STILL_MAX, audioLength, clipLength, placeClips } from './timeline'

function Fading({ f, length, onChange }: { f: VideoFade; length: number; onChange: (p: VideoFade) => void }) {
  const max = Math.max(0.5, Math.min(5, Math.floor(length * 5) / 10))
  return <><Slider label="Fade in" min={0} max={max} step={0.1} value={Math.min(max, f.fadeIn ?? 0)} format={secs} onChange={(v) => onChange({ fadeIn: v || undefined })} /><Slider label="Fade out" min={0} max={max} step={0.1} value={Math.min(max, f.fadeOut ?? 0)} format={secs} onChange={(v) => onChange({ fadeOut: v || undefined })} /></>
}

const EDGES = [['left', 'Crop left', 'right'], ['right', 'Crop right', 'left'], ['top', 'Crop top', 'bottom'], ['bottom', 'Crop bottom', 'top']] as const
function Cropping({ crop, onChange }: { crop: VideoLook['crop']; onChange: (c: VideoLook['crop']) => void }) {
  const now = { left: 0, top: 0, right: 0, bottom: 0, ...crop }
  // At least a tenth of the picture always stays.
  return <>{EDGES.map(([side, label, other]) => <Slider key={side} label={label} min={0} max={0.9} step={0.01} value={now[side]} format={pct} onChange={(v) => { const next = { ...now, [side]: Math.min(v, 0.9 - now[other]) }; onChange(Object.values(next).some(Boolean) ? next : undefined) }} />)}</>
}

const SPOTS: { id: Spot; label: string; icon: typeof Expand }[] = [{ id: 'nw', label: 'Top left corner', icon: CornerUpLeft }, { id: 'ne', label: 'Top right corner', icon: CornerUpRight }, { id: 'sw', label: 'Bottom left corner', icon: CornerDownLeft }, { id: 'se', label: 'Bottom right corner', icon: CornerDownRight }, { id: 'all', label: 'Fill the picture', icon: Expand }]
const turn = (a: number) => ((a + 540) % 360) - 180
function Turning({ look, onChange }: { look: { angle?: number; flipX?: boolean }; onChange: (p: { angle?: number; flipX?: boolean }) => void }) {
  const a = look.angle ?? 0
  return (
    <>
      <Slider label="Rotation" min={-180} max={180} value={a} format={deg} resetTo={0} onChange={(angle) => onChange({ angle })} />
      <Row label="Turn and flip"><span className="flex gap-1">
        <IconButton icon={RotateCw} label="Rotate 90°" onClick={() => onChange({ angle: turn(a + 90) })} />
        {/* This icon set names them after the axis, not the direction. */}
        <IconButton icon={FlipVertical2} label="Flip horizontally" onClick={() => onChange({ flipX: !look.flipX, angle: -a })} />
        <IconButton icon={FlipHorizontal2} label="Flip vertically" onClick={() => onChange({ flipX: !look.flipX, angle: turn(180 - a) })} />
      </span></Row>
    </>
  )
}

function Framing({ f, cut, onChange }: { f: VideoFrame; /** What is left of a cut-out picture has no corners of its own. */ cut: boolean; onChange: (p: VideoFrame) => void }) {
  return (
    <Section title={cut ? 'Shadow' : 'Corners, border and shadow'} mark={!!(f.shade || (!cut && (f.round || f.edge)))}>{!cut && <>
      <Slider label="Rounded corners" min={0} max={0.5} step={0.01} value={f.round ?? 0} format={(v) => pct(v * 2)} resetTo={0} onChange={(round) => onChange({ round: round || undefined })} />
      <Slider label="Border" min={0} max={40} value={f.edge?.width ?? 0} format={(v) => String(v)} resetTo={0} onChange={(width) => onChange({ edge: width ? { width, color: f.edge?.color ?? '#ffffff' } : undefined })} />
      {f.edge && <Row label="Border colour"><PaintButton solidOnly label="Border colour" value={{ type: 'color', color: f.edge.color }} onChange={(p) => p?.type === 'color' && onChange({ edge: { width: f.edge!.width, color: p.color } })} /></Row>}
      </>}
      <Slider label="Shadow" min={0} max={1} step={0.05} value={f.shade ?? 0} format={pct} resetTo={0} onChange={(shade) => onChange({ shade: shade || undefined })} />
    </Section>
  )
}

const Volume = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => <Slider label="Volume" min={0} max={LOUDEST} step={0.01} value={value} format={pct} resetTo={1} onChange={onChange} />

/** Points between which the volume runs in a straight line. They can be dragged on the timeline too. */
function OverTime({ x, start, from, length }: { x: { id: string; line?: VideoPoint[] } & Paced; start: number; from: number; length: number }) {
  const line = x.line ?? [], put = (l: VideoPoint[]) => withLine(useVideo.getState().doc, x.id, l), when = (p: VideoPoint) => start + playedFor(x, from, p.at)
  const add = () => {
    const t = usePlayback.getState().time
    if (t < start || t > start + length) { toast('Move the playhead over this item first'); return }
    const at = sourceAfter(x, from, t - start)
    change(put(putPoint(line, { at, v: lineAt(line, at) })))
  }
  return (
    <Section title="Volume over time" mark={line.length > 0}>
      {line.map((p, i) => when(p) >= start - 0.01 && when(p) <= start + length + 0.01 && (
        <div key={i} className="flex items-end gap-2"><div className="min-w-0 flex-1"><Slider label={`At ${when(p).toFixed(1)} s`} min={0} max={LOUDEST} step={0.01} value={p.v} format={pct} onChange={(v) => tweak(put(line.map((q, k) => (k === i ? { ...q, v } : q))))} /></div><IconButton icon={X} size={14} label={`Remove the point at ${when(p).toFixed(1)} s`} onClick={() => change(put(line.filter((_, k) => k !== i)))} /></div>
      ))}
      <Button icon={Plus} className="w-full" onClick={add}>Add a point at the playhead</Button>
      {!line.length && <p className="text-xs text-soft">Add a point where the volume should start to change and one where it should be done. Then drag them up or down on the timeline.</p>}
    </Section>
  )
}

/** Another file in the same place, and turning film around. */
function Source({ x }: { x: VideoClip | VideoOverlay | VideoAudio }) {
  const busy = useJob((j) => !!j.label), sound = !('kind' in x), film = !sound && x.kind === 'video'
  return (
    <div className={cx('grid gap-2', film && 'grid-cols-2')}>
      <Button icon={Repeat2} onClick={() => pickAssets({ title: sound ? 'Choose another sound' : 'Choose what to show instead', accepts: (a) => sound ? a.type === 'audio' || a.type === 'video' : a.type === 'video' || isPicture(a), onPick: ([a]) => a && replaceMedia(x.id, a) })}>Replace</Button>
      {film && <Button icon={Rewind} disabled={busy} aria-pressed={!!x.reversed} className={cx(x.reversed && 'border-brand bg-brand-tint')} onClick={() => void reverseItem(x.id)}>{x.reversed ? 'Forwards' : 'Reverse'}</Button>}
    </div>
  )
}

function ClipProps({ c, index }: { c: VideoClip; index: number }) {
  const { doc, id } = useVideo()
  const set = (p: Partial<VideoClip>) => patchClip(c.id, p)
  const film = c.kind === 'video', { start } = placeClips(doc.clips)[index]
  return (
    <>
      <p className="truncate text-[13px] text-soft">{c.name}</p>
      {c.slide && doc.deck && <Link to={`/record?design=${doc.deck.id}&into=${id}&clip=${c.id}`} className="flex h-9 items-center justify-center gap-2 rounded-lg border border-line text-[13px] font-medium hover:bg-ground"><Circle size={12} fill="currentColor" />Record this slide again</Link>}
      {c.kind !== 'color' && <Source x={c} />}
      {film ? <div className="grid grid-cols-2 gap-2.5"><NumberField label="Starts at" suffix="s" value={c.in} min={0} max={sourceAfter(c, c.out, -MIN_LENGTH)} onCommit={(v) => set({ in: v })} /><NumberField label="Ends at" suffix="s" value={c.out} min={sourceAfter(c, c.in, MIN_LENGTH)} max={c.sourceDuration} onCommit={(v) => set({ out: v })} /></div>
        : <NumberField label="Time on screen" suffix="s" value={clipLength(c)} min={MIN_LENGTH} max={STILL_MAX} onCommit={(v) => set({ in: 0, out: v })} />}
      {film && <>
        <Pace x={c} />
        <Volume value={c.volume} onChange={(volume) => set({ volume })} />
        <Toggle label="Mute" checked={!!c.muted} onChange={(muted) => set({ muted })} />
        {!c.muted && <><Button icon={AudioLines} className="w-full" onClick={() => void detachSound(c.id)}>Put its sound on its own row</Button><OverTime x={c} start={start} from={c.in} length={clipLength(c)} /></>}
      </>}
      {c.kind === 'color' ? <Row label="Colour"><PaintButton solidOnly label="Card colour" value={{ type: 'color', color: c.color ?? '#000000' }} onChange={(p) => p?.type === 'color' && set({ color: p.color })} /></Row>
        : <Row label="Fit"><Segmented label="Fit" value={c.fit} onChange={(fit) => set({ fit })} options={[{ value: 'cover', label: 'Fill' }, { value: 'contain', label: 'Whole' }]} /></Row>}
      {c.kind !== 'color' && !c.key && (c.fit === 'contain' || (c.zoom ?? 1) < 1 || !!c.angle || !!c.behind) && <Behind c={c} set={set} />}
      {index > 0 && <><Choice<VideoJoin> label="Transition in" value={c.transition.kind} options={JOINS} onChange={(kind) => set({ transition: { ...c.transition, kind, from: undefined } })} />
        {SIDED.has(c.transition.kind) && <Choice<VideoSide> label="Comes from" value={c.transition.from ?? usualSide(c.transition.kind)} options={SIDES} onChange={(from) => set({ transition: { ...c.transition, from } })} />}
        {c.transition.kind !== 'none' && <Slider label="Transition length" min={0.2} max={2} step={0.1} value={c.transition.duration} format={secs} onChange={(d) => set({ transition: { ...c.transition, duration: d } })} />}</>}
      {c.kind !== 'color' && <>
        <ColourSection x={c} set={set} />
        <ScreenSection x={c} set={set}><Behind c={c} set={set} /><PutBehind id={c.id} /></ScreenSection>
        <Section title="Size and position">{c.stops?.length ? <PlaceSliders x={c} /> : <>
          <Slider label="Zoom" min={0.1} max={4} step={0.01} value={c.zoom ?? 1} format={pct} resetTo={1} onChange={(zoom) => set({ zoom })} />
          <Slider label="Move across" min={-1} max={1} step={0.01} value={c.offsetX ?? 0} format={pct} resetTo={0} onChange={(offsetX) => set({ offsetX })} />
          <Slider label="Move down" min={-1} max={1} step={0.01} value={c.offsetY ?? 0} format={pct} resetTo={0} onChange={(offsetY) => set({ offsetY })} />
          <Turning look={c} onChange={set} />
        </>}</Section>
        <Moving x={c} />
        <Masking mask={c.mask} onChange={(mask) => set({ mask })} />
        <Section title="Crop"><Cropping crop={c.crop} onChange={(crop) => set({ crop })} /></Section>
        <Framing f={c} cut={!!(c.key || c.mask)} onChange={set} />
      </>}
      <Section title="Fades"><Fading f={c} length={clipLength(c)} onChange={set} /></Section>
      <div className="space-y-3 border-t border-line pt-3">
        <Row label="Order"><span className="flex gap-1"><IconButton icon={ArrowLeft} label="Move earlier" disabled={index === 0} onClick={() => shiftClip(c.id, -1)} /><IconButton icon={ArrowRight} label="Move later" disabled={index === doc.clips.length - 1} onClick={() => shiftClip(c.id, 1)} /></span></Row>
        <Button icon={ArrowUpToLine} className="w-full" onClick={() => liftClip(c.id)}>Move to a track on top</Button>
      </div>
    </>
  )
}

function OnTrack({ x, set }: { x: VideoOverlay | VideoAudio; set: (track: string) => void }) {
  const { doc } = useVideo()
  const list = tracksOf(doc).filter((t) => accepts(t, x) && (!t.locked || t.id === x.track))
  return list.length > 1 && <Choice label="Track" value={x.track ?? ''} options={list.map((t) => ({ value: t.id, label: t.name }))} onChange={set} />
}

function OverlayProps({ o }: { o: VideoOverlay }) {
  const set = (p: Partial<VideoOverlay>) => patchOverlay(o.id, p), busy = useJob((j) => !!j.label)
  const film = o.kind === 'video', picture = film || o.kind === 'image', weights = fontInfo(o.fontFamily ?? 'Poppins')
  const longest = film && o.sourceDuration ? o.start + playedFor(o, o.in ?? 0, o.sourceDuration) : Infinity
  return (
    <>
      {o.kind === 'text' && <>
        <label className="block text-[13px]">Text<textarea id="overlay-text" className="field mt-1.5 min-h-20 resize-y" value={o.text} onChange={(e) => set({ text: e.target.value })} /></label>
        <Row label="Font"><FontPicker value={o.fontFamily ?? 'Poppins'} onChange={(fontFamily) => { const f = fontInfo(fontFamily); set({ fontFamily, fontWeight: f?.weights.at(-1) ?? 400, ...(f?.italic ? {} : { italic: undefined }) }) }} /></Row>
        <Row label="Weight"><span className="flex items-center gap-1.5"><IconButton icon={Italic} label="Italic" active={!!o.italic} aria-pressed={!!o.italic} disabled={!weights?.italic} onClick={() => set({ italic: !o.italic })} /><select aria-label="Weight" className="field w-24" value={o.fontWeight} onChange={(e) => set({ fontWeight: Number(e.target.value) })}>{(weights?.weights ?? [400]).map((w) => <option key={w}>{w}</option>)}</select></span></Row>
        <Slider label="Size" min={8} max={Math.max(320, Math.ceil(o.fontSize ?? 60))} value={o.fontSize ?? 60} format={(v) => String(Math.round(v))} onChange={(fontSize) => set({ fontSize })} />
        <Row label="Alignment"><Segmented label="Alignment" value={o.align ?? 'center'} onChange={(align) => set({ align })} options={[{ value: 'left', label: 'Left', icon: AlignLeft }, { value: 'center', label: 'Centre', icon: AlignCenter }, { value: 'right', label: 'Right', icon: AlignRight }]} /></Row>
        <Row label="Text colour"><PaintButton solidOnly label="Text colour" value={{ type: 'color', color: o.color ?? '#ffffff' }} onChange={(p) => p?.type === 'color' && set({ color: p.color })} /></Row>
        <Row label="Background"><PaintButton solidOnly allowNone label="Text background" value={o.background ? { type: 'color', color: o.background } : null} onChange={(p) => set({ background: p?.type === 'color' ? p.color : undefined })} /></Row>
        {o.role === 'subtitle' && <Button className="w-full" onClick={() => styleSubtitles(o)}>Use this look for all subtitles</Button>}
        <Section title="Spacing, outline and shadow" mark={!!(o.spacing || o.outline || o.shade || o.tail || (o.leading ?? LINE) !== LINE)}>
          <Slider label="Letter spacing" min={-0.1} max={0.6} step={0.01} value={o.spacing ?? 0} format={pct} resetTo={0} onChange={(spacing) => set({ spacing: spacing || undefined })} />
          <Slider label="Line height" min={0.8} max={2.5} step={0.05} value={o.leading ?? LINE} format={pct} resetTo={LINE} onChange={(leading) => set({ leading: leading === LINE ? undefined : leading })} />
          <Slider label="Outline" min={0} max={0.2} step={0.01} value={o.outline?.width ?? 0} format={(v) => pct(v * 5)} resetTo={0} onChange={(width) => set({ outline: width ? { width, color: o.outline?.color ?? '#1b1226' } : undefined })} />
          {o.outline && <Row label="Outline colour"><PaintButton solidOnly label="Outline colour" value={{ type: 'color', color: o.outline.color }} onChange={(p) => p?.type === 'color' && set({ outline: { width: o.outline!.width, color: p.color } })} /></Row>}
          <Slider label="Shadow" min={0} max={1} step={0.05} value={o.shade ?? 0} format={pct} resetTo={0} onChange={(shade) => set({ shade: shade || undefined })} />
          {o.background && <Choice label="Speech bubble" value={o.tail ?? 'none'} options={[{ value: 'none', label: 'No' }, { value: 'left', label: 'Points left' }, { value: 'center', label: 'Points down' }, { value: 'right', label: 'Points right' }]} onChange={(v) => set({ tail: v === 'none' ? undefined : v })} />}
          <Toggle label="Roll like credits" hint="Goes up through the whole picture." checked={!!o.roll} onChange={(roll) => set({ roll: roll || undefined })} />
        </Section>
      </>}
      {(o.kind === 'shape' || o.art) && <Row label={o.art ? 'Main colour' : 'Colour'}><PaintButton solidOnly label="Colour" value={{ type: 'color', color: o.color ?? '#7100d6' }} onChange={(p) => p?.type === 'color' && set({ color: p.color })} /></Row>}
      {picture && !o.art && <Source x={o} />}
      {film && <><Pace x={o} /><Volume value={o.volume ?? 1} onChange={(volume) => set({ volume })} /><Toggle label="Mute" checked={!!o.muted} onChange={(muted) => set({ muted })} />
        {!o.muted && <><Button icon={AudioLines} className="w-full" onClick={() => void detachSound(o.id)}>Put its sound on its own row</Button><Button icon={AudioWaveform} className="w-full" disabled={busy} onClick={() => void lineUp(o.id)}>Line up by sound</Button><OverTime x={o} start={o.start} from={o.in ?? 0} length={o.end - o.start} /></>}</>}
      <div className="grid grid-cols-2 gap-2.5"><NumberField label="From" suffix="s" value={o.start} min={0} max={film ? undefined : o.end - MIN_LENGTH} onCommit={(start) => set(film ? { start, end: start + o.end - o.start } : { start })} /><NumberField label="Until" suffix="s" value={o.end} min={o.start + MIN_LENGTH} max={longest} onCommit={(end) => set({ end })} /></div>
      <Choice<VideoEffect> label="Enters with" value={o.effect} options={o.kind === 'text' ? ENTRANCES : EFFECTS} onChange={(effect) => set({ effect })} />
      <Choice<AnimationEffect> label="Leaves with" value={o.exit ?? 'none'} options={EFFECTS} onChange={(e) => set({ exit: e === 'none' ? undefined : e })} />
      <Choice<LoopEffect | 'none'> label="Keeps moving" value={o.loop ?? 'none'} options={[{ value: 'none', label: 'No' }, ...LOOPS]} onChange={(l) => set({ loop: l === 'none' ? undefined : l })} />
      <Section title="Size and position" open>{o.stops?.length ? <PlaceSliders x={o} /> : <>
        <Slider label="Width" min={0.03} max={Math.max(1.5, o.width)} step={0.01} value={o.width} format={pct} onChange={(width) => set({ width, ...(o.kind === 'shape' ? { ratio: ((o.ratio ?? 1) * o.width) / width } : {}) })} />
        {o.kind === 'shape' && <Slider label="Height" min={0.02} max={4} step={0.01} value={clamp((o.ratio ?? 1) * o.width, 0.02, 4)} format={pct} onChange={(h) => set({ ratio: h / o.width })} />}
        <Slider label="Across" min={0} max={1} step={0.01} value={o.x} format={pct} onChange={(x) => set({ x })} />
        {!o.roll && <Slider label="Down" min={0} max={1} step={0.01} value={o.y} format={pct} onChange={(y) => set({ y })} />}
        <Turning look={o} onChange={set} />
        {picture && <Row label="Put it in place"><span className="flex gap-1">{SPOTS.map((p) => <IconButton key={p.id} icon={p.icon} label={p.label} onClick={() => putInPlace(o.id, p.id)} />)}</span></Row>}
      </>}</Section>
      {!o.roll && <Moving x={o} />}
      {picture && <Masking mask={o.mask} onChange={(mask) => set({ mask })} />}
      {picture && !o.art && <><ColourSection x={o} set={set} /><ScreenSection x={o} set={set}><p className="text-[13px] text-soft">What is on the main track shows behind it.</p></ScreenSection><Section title="Crop"><Cropping crop={o.crop} onChange={(crop) => set({ crop })} /></Section><Framing f={o} cut={!!(o.key || o.mask)} onChange={set} /></>}
      <Section title="Opacity and fades"><Slider label="Opacity" min={0.05} max={1} step={0.01} value={o.opacity} format={pct} onChange={(opacity) => set({ opacity })} /><Fading f={o} length={o.end - o.start} onChange={set} /></Section>
      <div className="space-y-3 border-t border-line pt-3 empty:hidden">
        <OnTrack x={o} set={(track) => set({ track })} />
        {o.kind === 'image' && <Button icon={Stamp} className="w-full" onClick={() => watermark(o.id)}>Use as a watermark</Button>}
        {canBeClip(o) && <Button icon={ArrowDownToLine} className="w-full" onClick={() => lowerOverlay(o.id)}>Move to the main track</Button>}
      </div>
    </>
  )
}

function AudioProps({ a }: { a: VideoAudio }) {
  const set = (p: Partial<VideoAudio>) => patchAudio(a.id, p), busy = useJob((j) => !!j.label)
  return (
    <>
      <p className="truncate text-[13px] text-soft">{a.name}</p>
      <Source x={a} />
      <Volume value={a.volume} onChange={(volume) => set({ volume })} />
      <Toggle label="Mute" checked={!!a.muted} onChange={(muted) => set({ muted })} />
      <Toggle label="Make room for voices" hint="Goes down while anything else can be heard." checked={!!a.duck} onChange={(on) => set({ duck: on ? 0.75 : undefined })} />
      {!!a.duck && <Slider label="How much it goes down" min={0.1} max={1} step={0.05} value={a.duck} format={pct} onChange={(duck) => set({ duck })} />}
      <Pace x={a} />
      <Button icon={AudioWaveform} className="w-full" disabled={busy} onClick={() => void lineUp(a.id)}>Line up by sound</Button>
      <NumberField label="Plays from" suffix="s" value={a.start} min={0} onCommit={(start) => set({ start })} />
      <div className="grid grid-cols-2 gap-2.5"><NumberField label="Trim start" suffix="s" value={a.in} min={0} max={a.out - MIN_LENGTH} onCommit={(v) => set({ in: v })} /><NumberField label="Trim end" suffix="s" value={a.out} min={a.in + MIN_LENGTH} max={a.sourceDuration} onCommit={(v) => set({ out: v })} /></div>
      <Fading f={a} length={audioLength(a)} onChange={set} />
      <OverTime x={a} start={a.start} from={a.in} length={audioLength(a)} />
      <OnTrack x={a} set={(track) => set({ track })} />
    </>
  )
}

/** For an empty place of a template. */
function Waiting({ id, slot }: { id: string; slot: VideoSlot }) {
  return (
    <div className="rounded-xl bg-brand-soft p-3">
      <p className="text-[13px] font-medium">{slot.hint}</p>
      <p className="mb-2.5 mt-0.5 text-xs text-soft">This place waits for your own video or picture.</p>
      <Button variant="primary" icon={ImagePlus} className="w-full" onClick={() => choosePlace(id)}>Add video or picture</Button>
    </div>
  )
}

/** The shape of the video. What is in it moves along. */
function FrameSize() {
  const { doc, width, height } = useVideo(), footage = doc.clips.filter((c) => c.kind !== 'color'), fits = new Set(footage.map((c) => c.fit)), set = (w: number, h: number) => setSize(Math.round(w), Math.round(h))
  return (
    <>
      <div><p className="mb-2 text-[13px]">Frame</p><div className="grid grid-cols-2 gap-2">{VIDEO_SIZES.map((v) => <button key={v.id} type="button" aria-pressed={v.width === width && v.height === height} onClick={() => set(v.width, v.height)} className={cx('rounded-lg border px-2.5 py-2 text-left text-xs', v.width === width && v.height === height ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}><span className="block font-medium">{v.name.replace(' video', '').replace(',', '')}</span>{v.width} × {v.height}</button>)}</div></div>
      <div className="grid grid-cols-2 gap-2.5"><NumberField label="Width" suffix="px" value={width} min={MIN_SIZE} max={MAX_SIZE} onCommit={(w) => set(w, height)} /><NumberField label="Height" suffix="px" value={height} min={MIN_SIZE} max={MAX_SIZE} onCommit={(h) => set(width, h)} /></div>
      {footage.length > 0 && <Row label="Footage"><Segmented label="Footage" value={fits.size === 1 ? footage[0].fit : ('' as VideoClip['fit'])} onChange={(fit) => change({ ...doc, clips: doc.clips.map((c) => (c.kind === 'color' ? c : { ...c, fit })) })} options={[{ value: 'cover', label: 'Fill' }, { value: 'contain', label: 'Whole' }]} /></Row>}
    </>
  )
}

export function Properties({ onClose }: { onClose: () => void }) {
  const { doc, selected } = useVideo()
  const index = doc.clips.findIndex((c) => c.id === selected?.id)
  const o = doc.overlays.find((x) => x.id === selected?.id), a = doc.audio.find((x) => x.id === selected?.id)
  const title = index >= 0 ? 'Clip' : o ? { text: 'Text', image: o.art ? 'Sticker' : 'Image', video: 'Video on top', shape: 'Shape' }[o.kind] : a ? 'Audio' : 'Video'
  const slot = doc.clips[index]?.slot ?? o?.slot, locked = isLocked(doc, o ?? a), row = o ?? a ? trackOf(doc, (o ?? a)!) : undefined
  return (
    <aside aria-label={`${title} settings`} className="thin-scroll shrink-0 overflow-y-auto border-line bg-card p-4 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:w-72 max-lg:shadow-pop lg:w-76 lg:border-l">
      <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">{title}</h2><button type="button" className="rounded text-[13px] text-brand-deep lg:hidden" onClick={onClose}>Done</button></div>
      {locked && row && <div className="mb-4 rounded-lg bg-ground p-3 text-[13px]"><p>{row.name} is locked.</p><button type="button" className="mt-1 rounded font-medium text-brand-deep hover:underline" onClick={() => setRow(row.id, { locked: false })}>Unlock to edit</button></div>}
      <fieldset key={selected?.id} disabled={locked} className="min-w-0 space-y-4 disabled:opacity-60">
        {slot && <Waiting id={selected!.id} slot={slot} />}
        {index >= 0 ? <ClipProps c={doc.clips[index]} index={index} /> : o ? <OverlayProps o={o} /> : a ? <AudioProps a={a} /> : (
          <>
            <FrameSize />
            <Row label="Background"><PaintButton solidOnly label="Video background" value={{ type: 'color', color: doc.background }} onChange={(p) => p?.type === 'color' && tweak({ ...doc, background: p.color })} /></Row>
            <p className="text-[13px] text-soft">Select something on the timeline to edit it. Drag its ends to trim, drag it along to move it, or drag it up and down to another track.</p>
          </>
        )}
        {selected && <Button icon={Trash2} className="w-full" onClick={removeSelected}>Delete</Button>}
      </fieldset>
    </aside>
  )
}
