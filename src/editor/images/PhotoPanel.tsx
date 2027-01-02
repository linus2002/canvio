import { Bandage, Eye, ImageDown, Scaling, Scissors, SendToBack, Sparkles, SquareDashed } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Segmented, Slider } from '@/components/ui'
import { editor, editorOrNull } from '@/editor/canvas/EditorController'
import { useAssetUrl } from '@/hooks'
import { loadImageElement } from '@/services/assets'
import { useEditor, type SelectionInfo } from '@/stores/editor'
import { toast } from '@/stores/ui'
import type { ImageAdjustments } from '@/types'
import { errorMessage } from '@/utils'
import { NEUTRAL } from './specs'
import { ANGLE, Effects, Filters, Group, Tones, controls, useSmall } from './Adjusting'
import { autoAdjust } from './auto'
import { BlendPick } from './BlendPick'

export function PhotoPanel({ s }: { s: SelectionInfo }) {
  const im = s.image!, a = im.adjust, url = useAssetUrl(im.assetId ?? undefined), small = useSmall(url), tab = useEditor((e) => e.photoTab), [peek, setPeek] = useState(false), [saving, setSaving] = useState(false)
  const put = (patch: Partial<ImageAdjustments>) => editor().setAdjust({ ...a, ...patch }), edited = im.preset !== 'none' || Object.values(a).some((v) => typeof v === 'number' && v)
  const { rows, color } = controls(a, put)
  const look = (on: boolean) => { setPeek(on); editorOrNull()?.compare(on) }
  // Letting go outside the button, or closing the panel, ends the comparison too.
  useEffect(() => { if (!peek) return; const end = () => look(false); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('blur', end); return () => { removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('blur', end) } }, [peek])
  const save = async () => {
    setSaving(true)
    try { const made = await (await import('./save')).savePhoto(); if (made) toast(`${made.name} is in your library. The original is still there too.`, 'success') } catch (e) { toast(errorMessage(e), 'error') } finally { setSaving(false) }
  }
  const auto = async () => {
    if (!url) return
    const img = await loadImageElement(url), c = document.createElement('canvas'), k = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight)), g = c.getContext('2d', { willReadFrequently: true })!
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
    g.drawImage(img, 0, 0, c.width, c.height)
    const next = autoAdjust(g.getImageData(0, 0, c.width, c.height).data)
    if (Object.values(next).every((v) => !v)) return toast('This photo is already even')
    put(next)
  }
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button size="sm" className="flex-1" icon={Eye} disabled={!edited} aria-pressed={peek} title="Hold to see the photo without edits" onPointerDown={() => look(true)} onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); look(true) } }} onKeyUp={() => look(false)}>{peek ? 'Before' : 'Hold to compare'}</Button>
        <Button size="sm" disabled={!edited} onClick={() => editor().setAdjust(NEUTRAL, 'none')}>Reset all</Button>
      </div>
      {im.assetId && <div className="grid grid-cols-4 gap-1.5">{([['cutout', 'Background', Scissors], ['retouch', 'Retouch', Bandage], ['select', 'Select', SquareDashed], ['size', 'Size', Scaling]] as const).map(([dialog, name, I]) => <button key={dialog} type="button" onClick={() => useEditor.setState({ dialog })} className="flex flex-col items-center gap-1 rounded-lg border border-line py-2 text-[11px] hover:bg-ground"><I size={16} />{name}</button>)}</div>}
      <Segmented label="Photo tools" value={tab} onChange={(photoTab) => useEditor.setState({ photoTab })} options={[{ value: 'filters', label: 'Filters' }, { value: 'adjust', label: 'Adjust' }, { value: 'effects', label: 'Effects' }]} />
      {tab === 'filters' && <Filters small={small} look={im.preset} amount={im.amount} onChange={(look, amount) => editor().setAdjust(im.adjust, look, amount)} />}
      {tab === 'adjust' && <div className="space-y-2">
        <Button size="sm" className="w-full" icon={Sparkles} title="Sets the sliders from how the light and colours are spread" onClick={() => void auto()}>Auto correct</Button>
        <Tones a={a} put={put} />
        <Group title="Angle and perspective" open={ANGLE.some(([k]) => a[k])}>{rows(ANGLE)}<p className="text-xs text-soft">The photo is enlarged just enough to leave no empty corners.</p></Group>
        <Group title="Opacity and blend" open><Slider typed label="Opacity" min={0} max={100} value={Math.round(s.opacity * 100)} resetTo={100} onChange={(v) => editor().setOpacity(v / 100)} /><BlendPick s={s} /></Group>
      </div>}
      {tab === 'effects' && <div className="space-y-2">
        <Effects a={a} put={put} />
        <Group title="Outline" open={a.outline > 0}>{rows([['outline', 'Outline', 0]])}{a.outline > 0 && <div className="flex items-center gap-1 text-[13px] text-soft">Colour{color('outlineColor', 'Colour of the outline', '#ffffff')}</div>}<p className="text-xs text-soft">Follows the edge of a cut-out photo. Use Border for a whole photo.</p></Group>
      </div>}
      <div className="space-y-2 border-t border-line pt-4">
        <Button size="sm" className="w-full" icon={ImageDown} disabled={saving} onClick={() => void save()}>{saving ? 'Saving' : 'Save a copy to your library'}</Button>
        <Button size="sm" className="w-full" icon={SendToBack} onClick={() => useEditor.setState({ dialog: 'transfer' })}>Use in another project</Button>
      </div>
    </div>
  )
}
