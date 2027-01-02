import { ImagePlus, Pipette } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, IconButton, Segmented, Slider, Toggle } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { Effects, Filters, Tones, type Small } from '@/editor/images/Adjusting'
import { NEUTRAL } from '@/editor/images/specs'
import { pickAssets } from '@/features/assets/workspace'
import type { ImageAdjustments, VideoClip, VideoGrade, VideoOverlay } from '@/types'
import { findKeyColor, look, putBehind, stopPicking, usePick } from './clipTools'
import { Choice, Row, Section, pct } from './fields'
import { isGraded } from './grade'
import { isPicture } from './make'
import { keyOf } from './keying'

type Film = VideoClip | VideoOverlay
type Set = (p: VideoGrade) => void
const SIDE = 72

/** A small square of what the clip shows, for the filter previews. */
function useGlimpse(x: Film): Small {
  const [small, setSmall] = useState<Small>(null), { id, assetId } = x
  useEffect(() => {
    let live = true
    void look(x, 160).then((img) => {
      if (!live || !img) return
      const a = document.createElement('canvas'), b = document.createElement('canvas'), k = SIDE / Math.min(img.width, img.height), g = b.getContext('2d', { willReadFrequently: true })!
      a.width = img.width; a.height = img.height; b.width = b.height = SIDE
      a.getContext('2d')!.putImageData(img, 0, 0)
      g.drawImage(a, (SIDE - img.width * k) / 2, (SIDE - img.height * k) / 2, img.width * k, img.height * k)
      setSmall(g.getImageData(0, 0, SIDE, SIDE))
    }, () => undefined)
    return () => { live = false }
  // Once for each file: the previews stay still while the film plays.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, assetId])
  return small
}

const TABS = [{ value: 'filters', label: 'Filters' }, { value: 'adjust', label: 'Adjust' }, { value: 'effects', label: 'Effects' }] as const
type Tab = (typeof TABS)[number]['value']

function Colours({ x, set }: { x: Film; set: Set }) {
  const [tab, setTab] = useState<Tab>('filters'), small = useGlimpse(x), a: ImageAdjustments = { ...NEUTRAL, ...x.adjust }
  const put = (p: Partial<ImageAdjustments>) => set({ adjust: { ...x.adjust, ...p } })
  return (
    <div className="space-y-3">
      <Segmented<Tab> label="Kind of change" value={tab} onChange={setTab} options={[...TABS]} />
      {tab === 'filters' ? <Filters small={small} look={x.look ?? 'none'} amount={x.lookAmount ?? 1} onChange={(name, amount) => set(name === 'none' ? { look: undefined, lookAmount: undefined } : { look: name, lookAmount: amount })} /> : tab === 'adjust' ? <Tones a={a} put={put} /> : <Effects a={a} put={put} />}
      {(x.look || isGraded({ adjust: x.adjust })) && <Button className="w-full" onClick={() => set({ adjust: undefined, look: undefined, lookAmount: undefined })}>Back to how it was filmed</Button>}
    </div>
  )
}
export const ColourSection = ({ x, set }: { x: Film; set: Set }) => <Section title="Filters and colour" mark={!!x.look || isGraded({ adjust: x.adjust })}><Colours x={x} set={set} /></Section>

function Screen({ x, set }: { x: Film; set: Set }) {
  const key = x.key, picking = usePick((s) => s.id === x.id), [busy, setBusy] = useState(false)
  useEffect(() => stopPicking, [x.id])
  const turn = async (on: boolean) => {
    if (!on) { stopPicking(); set({ key: undefined }); return }
    setBusy(true)
    try { set({ key: keyOf(await findKeyColor(x)) }) } finally { setBusy(false) }
  }
  const slide = (k: 'tolerance' | 'softness' | 'spill', label: string) => <Slider label={label} min={0} max={1} step={0.01} value={key![k]} format={pct} onChange={(v) => set({ key: { ...key!, [k]: v } })} />
  return (
    <>
      <Toggle label="Take a colour out" hint={busy ? 'Looking for the colour' : 'For a green or blue screen'} checked={!!key || busy} onChange={(on) => void turn(on)} />
      {key && <>
        <Row label="Colour to take out"><span className="flex items-center gap-1">
          <IconButton icon={Pipette} label={picking ? 'Stop picking' : 'Pick from the picture'} active={picking} aria-pressed={picking} onClick={() => (picking ? stopPicking() : usePick.setState({ id: x.id, done: (color) => set({ key: { ...key, color } }) }))} />
          <PaintButton solidOnly label="Colour to take out" value={{ type: 'color', color: key.color }} onChange={(p) => p?.type === 'color' && set({ key: { ...key, color: p.color } })} />
        </span></Row>
        {picking && <p role="status" className="rounded-lg bg-brand-tint p-2.5 text-[13px] text-brand-deep">Click the colour in the picture.</p>}
        {slide('tolerance', 'How much goes')}{slide('softness', 'Soft edge')}{slide('spill', 'Remove the glow')}
      </>}
    </>
  )
}
export const ScreenSection = ({ x, set, children }: { x: Film; set: Set; children?: React.ReactNode }) => <Section title="Green screen" mark={!!x.key}><Screen x={x} set={set} />{x.key && children}</Section>

/** What is seen around or behind a clip of the main track. */
export function Behind({ c, set }: { c: VideoClip; set: (p: Pick<VideoClip, 'behind'>) => void }) {
  const kind = c.behind?.kind ?? 'none'
  return (
    <>
      <Choice<'none' | 'blur' | 'color'> label="Behind it" value={kind} options={[{ value: 'none', label: 'Background' }, { value: 'blur', label: 'Blurred picture' }, { value: 'color', label: 'A colour' }]} onChange={(k) => set({ behind: k === 'none' ? undefined : k === 'blur' ? { kind: k } : { kind: k, color: '#ffffff' } })} />
      {c.behind?.kind === 'color' && <Row label="Colour behind it"><PaintButton solidOnly label="Colour behind it" value={{ type: 'color', color: c.behind.color }} onChange={(p) => p?.type === 'color' && set({ behind: { kind: 'color', color: p.color } })} /></Row>}
    </>
  )
}
export const PutBehind = ({ id }: { id: string }) => <Button icon={ImagePlus} className="w-full" onClick={() => pickAssets({ title: 'Choose what to put behind it', accepts: (a) => a.type === 'video' || isPicture(a), onPick: ([a]) => a && putBehind(id, a) })}>Put a picture or video behind it</Button>
