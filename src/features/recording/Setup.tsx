import { Camera, ChevronDown, Circle, MonitorUp, Scan } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button, NumberField, Segmented, Slider, Toggle } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { MAX_SIZE } from '@/features/templates/categories'
import { cx } from '@/utils'
import { CORNERS, cornerPlace, keepIn, LAYOUTS, layoutOf, SHAPES, usualPlace } from './layouts'
import { Level } from './Live'
import { Scheme } from './Scheme'
import { closeCamera, closeMic, closeScreen, missing, openCamera, openMic, openScreen, setBlur, setLayout, setLook, setQuality, setSound, start, useSession } from './session'
import { Turn } from './Slides'
import { QUALITIES, support } from './support'

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title} className="border-b border-line px-4 py-4"><h2 className="mb-2.5 text-[13px] font-semibold">{title}</h2><div className="space-y-3">{children}</div></section>
const Pick = ({ label, value, list, onChange }: { label: string; value: string; list: { id: string; name: string }[]; onChange: (id: string) => void }) => (
  <select aria-label={label} className="field" value={value} onChange={(e) => onChange(e.target.value)}>{!list.some((d) => d.id === value) && <option value={value}>Usual {label.toLowerCase()}</option>}{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
)

export function Setup() {
  const s = useSession(), { look } = s, l = layoutOf(look.layout), can = support(), shared = s.screen?.getVideoTracks()[0], withSound = !!s.screen?.getAudioTracks().length
  const usual = usualPlace(look), place = look.camera.place ?? usual, cam = (p: Partial<typeof look.camera>) => setLook({ camera: { ...look.camera, ...p } }), lacks = missing(s)
  const { width: sw, height: sh } = shared?.getSettings() ?? {}, bars = !!sw && !!sh && !s.deck && !['side', 'tutorial', 'demo'].includes(look.layout) && Math.abs(sh / sw - look.height / look.width) > 0.02
  const surface = { browser: 'A browser tab', window: 'A window', monitor: 'Your whole screen' }[(shared?.getSettings() as { displaySurface?: string } | undefined)?.displaySurface ?? ''] ?? 'Your choice'
  return (
    <div className="flex min-h-0 flex-col bg-card max-md:flex-none md:w-[316px] md:border-l md:border-line">
      <div className="min-h-0 flex-1 md:overflow-y-auto">
        {s.into ? <p className="border-b border-line bg-brand-tint px-4 py-3 text-[13px] text-brand-deep">You are recording one slide again. It is laid out like the rest.</p> : <Part title="Layout">
          <div role="radiogroup" aria-label="Layout" className="grid grid-cols-3 gap-2">{LAYOUTS.filter((x) => !s.deck || x.screen).map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={look.layout === x.id} title={x.hint} disabled={(x.screen && !can.screen && !s.deck) || (!x.screen && !can.camera)} onClick={() => setLayout(x.id)}
              className={cx('rounded-lg border p-1.5 text-center text-[11px] leading-tight disabled:opacity-40', look.layout === x.id ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line text-soft hover:bg-ground hover:text-ink')}>
              <Scheme layout={x.id} className="mb-1.5 w-full" />{(s.deck && x.slides) || x.name}</button>))}</div>
        </Part>}
        {s.deck && <Part title="Slides"><div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-[13px]"><span className="block truncate font-medium">{s.deck.title}</span><span className="block text-xs text-soft">{s.into ? s.deck.pages[s.slide].name : 'Starts at the slide you see'}</span></p><Turn /></div></Part>}
        {l.screen && !s.deck && <Part title="Screen">
          {s.screen ? <>
            <div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-[13px]"><span className="block font-medium">{surface}</span><span className="block text-xs text-soft">{withSound ? 'Sound from the computer is included' : 'Without sound from the computer'}</span></p><Button size="sm" onClick={() => void openScreen()}>Change</Button><Button size="sm" variant="ghost" onClick={closeScreen}>Stop</Button></div>
            {withSound && <Level stream={s.screen} silent="Nothing is playing there yet." />}
            {!withSound && <p className="text-xs text-soft">To include it, press Change and switch on the sound in the window of your browser. Chrome and Edge offer this for tabs, and on Windows for the whole screen.</p>}
          </> : <><Button className="w-full" icon={MonitorUp} onClick={() => void openScreen()}>Choose a tab, window or screen</Button><p className="text-xs text-soft">Your browser asks what to share each time. CANVIO only sees what you pick.</p></>}
        </Part>}
        {l.camera && <Part title="Camera">
          {s.camera ? <>
            <div className="flex gap-2"><Pick label="Camera" value={s.cameraId} list={s.cameras} onChange={(id) => void openCamera(id)} /><Button variant="ghost" onClick={closeCamera}>Off</Button></div>
            {!s.into && !['bubble', 'camera'].includes(look.layout) && <Segmented label="Camera shape" value={look.camera.shape} onChange={(shape) => cam({ shape })} options={[{ value: 'circle', label: 'Circle' }, { value: 'rounded', label: 'Rounded' }, { value: 'square', label: 'Square' }]} />}
            {usual && place && !s.into && <>
              <Slider label="Size" value={Math.round(place.width * 100)} min={8} max={70} format={(v) => `${v}%`} onChange={(v) => cam({ place: keepIn({ ...place, width: v / 100 }) })} />
              <div className="flex items-center justify-between text-[13px]"><span>Corner</span><span className="grid grid-cols-4 gap-1">{CORNERS.map(([side, end]) => <button key={side + end} type="button" title={`${end === 'top' ? 'Top' : 'Bottom'} ${side}`} aria-label={`Camera ${end} ${side}`} onClick={() => cam({ place: cornerPlace(look, side, end) })} className="relative size-8 rounded-md border border-line hover:bg-ground"><span className={cx('absolute size-2 rounded-full bg-brand', side === 'left' ? 'left-1' : 'right-1', end === 'top' ? 'top-1' : 'bottom-1')} /></button>)}</span></div>
              <p className="text-xs text-soft">You can also drag yourself around in the picture.</p></>}
            <Toggle label="Mirror" checked={look.camera.mirror} onChange={(mirror) => cam({ mirror })} />
            {s.blur !== null && <Toggle label="Blur what is behind me" checked={s.blur} onChange={(v) => void setBlur(v)} />}
          </> : <Button className="w-full" icon={Camera} disabled={!can.camera} onClick={() => void openCamera()}>Turn camera on</Button>}
        </Part>}
        <Part title="Microphone">
          <Toggle label="Record my voice" checked={!!s.mic} onChange={(on) => (on ? void openMic() : closeMic())} />
          {s.mic && <>
            <Pick label="Microphone" value={s.micId} list={s.mics} onChange={(id) => void openMic(id)} />
            <Level stream={s.mic} silent="No sound yet. Say something, or pick another microphone." />
            <details className="group text-[13px]"><summary className="flex cursor-pointer list-none items-center gap-1 text-soft hover:text-ink"><ChevronDown size={14} className="-rotate-90 transition-transform group-open:rotate-0" />Cleaner sound</summary>
              <div className="mt-2.5 space-y-2.5"><Toggle label="Less background noise" hint="For a steady hum, such as a fan" checked={s.sound.noise} onChange={(noise) => setSound({ noise })} /><Toggle label="No echo" hint="Takes your speakers out of the microphone" checked={s.sound.echo} onChange={(echo) => setSound({ echo })} /><Toggle label="Even loudness" checked={s.sound.level} onChange={(level) => setSound({ level })} /><p className="text-xs text-soft">Your browser does this while you record. Switch all three off for music.</p></div></details>
          </>}
        </Part>
        {!s.into && <Part title="Picture">
          <Segmented label="Shape" value={SHAPES.find((x) => x.width === look.width && x.height === look.height)?.id ?? 'own'} onChange={(id) => { const x = SHAPES.find((v) => v.id === id); if (x) setLook({ width: x.width, height: x.height, camera: { ...look.camera, place: undefined } }) }} options={SHAPES.map((x) => ({ value: x.id as string, label: x.id }))} />
          <div className="flex items-end gap-2"><NumberField label="Width" value={look.width} min={240} max={MAX_SIZE} digits={0} suffix="px" onCommit={(v) => setLook({ width: Math.round(v / 2) * 2 })} /><NumberField label="Height" value={look.height} min={240} max={MAX_SIZE} digits={0} suffix="px" onCommit={(v) => setLook({ height: Math.round(v / 2) * 2 })} />
            <div className="text-[13px]"><span className="block text-soft">Background</span><PaintButton label="Background colour" solidOnly value={{ type: 'color', color: look.background }} onChange={(p) => p?.type === 'color' && setLook({ background: p.color })} /></div></div>
          {bars && <Button size="sm" className="w-full" icon={Scan} onClick={() => { const k = 1920 / Math.max(sw!, sh!); setLook({ width: Math.round((sw! * k) / 2) * 2, height: Math.round((sh! * k) / 2) * 2, camera: { ...look.camera, place: undefined } }) }}>Match the shape of my screen</Button>}
        </Part>}
        <Part title="Recording">
          {!s.into && <label className="block text-[13px]"><span className="mb-1 block text-soft">Name</span><input className="field" value={s.title} placeholder="Named after today's date" maxLength={120} onChange={(e) => useSession.setState({ title: e.target.value })} /></label>}
          <label className="block text-[13px]"><span className="mb-1 block text-soft">Quality</span><select className="field" value={s.quality} onChange={(e) => setQuality(e.target.value as typeof s.quality)}>{QUALITIES.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select><span className="mt-1 block text-xs text-soft">{QUALITIES.find((q) => q.id === s.quality)!.hint}. {s.deck ? 'Used the next time you turn the camera on.' : 'Used the next time you choose a screen or camera.'}</span></label>
          <Toggle label="Count down from three" checked={s.countdown} onChange={(countdown) => useSession.setState({ countdown })} />
        </Part>
      </div>
      <div className="sticky bottom-0 border-t border-line bg-card p-4"><Button variant="primary" className="w-full" disabled={!!lacks} onClick={start}><Circle size={13} fill="currentColor" />Start recording</Button>{lacks && <p className="mt-2 text-center text-xs text-soft">{lacks}</p>}{!lacks && !s.mic && !withSound && <p className="mt-2 text-center text-xs text-soft">This will have no sound. Switch on your microphone to talk along.</p>}</div>
    </div>
  )
}
