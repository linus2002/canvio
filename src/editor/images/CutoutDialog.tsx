import { useEffect, useRef, useState } from 'react'
import { Button, Modal, Slider } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { useAiProvider } from '@/features/ai/provider'
import { clearBackdrop } from '@/features/ai/local'
import { createImageAsset, getAsset, loadImageElement } from '@/services/assets'
import { useEditor } from '@/stores/editor'
import { addAssets } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { AssetFile as Asset } from '@/types'
import { canvasToBlob, errorMessage } from '@/utils'

export default function CutoutDialog({ onClose }: { onClose: () => void }) {
  const [target] = useState(() => editor().canvas.getActiveObject())
  const assetId = useEditor.getState().selection?.image?.assetId
  const provider = useAiProvider()
  const [tolerance, setTolerance] = useState(12)
  const [asset, setAsset] = useState<Asset>()
  const [source, setSource] = useState<ImageData>()
  const [share, setShare] = useState(0)
  const [busy, setBusy] = useState(false), stop = useRef<AbortController>(null)
  useEffect(() => () => stop.current?.abort(), [])
  const view = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!assetId || !target) return onClose()
    let url = ''
    void getAsset(assetId).then(async (a) => {
      if (!a) return onClose()
      setAsset(a)
      url = URL.createObjectURL(a.blob)
      const img = await loadImageElement(url)
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0)
      setSource(g.getImageData(0, 0, c.width, c.height))
    })
    return () => URL.revokeObjectURL(url)
  }, [assetId, target, onClose])

  useEffect(() => {
    if (!source || !view.current) return
    const timer = setTimeout(() => {
      const copy = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
      setShare(clearBackdrop(copy, tolerance))
      view.current!.width = source.width
      view.current!.height = source.height
      view.current!.getContext('2d')!.putImageData(copy, 0, 0)
    }, 60)
    return () => clearTimeout(timer)
  }, [source, tolerance])

  const place = async (blob: Blob) => {
    const bmp = await createImageBitmap(blob)
    const made = await createImageAsset(blob, `${asset!.name.replace(/\.[^.]+$/, '')} cut-out.png`, bmp.width, bmp.height)
    addAssets([made])
    await editor().placeInSlot(target!, made)
    onClose()
  }
  const run = async (work: (signal: AbortSignal) => Promise<Blob>) => {
    const c = (stop.current = new AbortController())
    setBusy(true)
    try { await place(await work(c.signal)) } catch (e) { if (!c.signal.aborted) toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }
  return (
    <Modal title="Remove background" width={620} onClose={onClose} footer={<>
      {provider && <Button disabled={busy || !asset} onClick={() => void run((signal) => provider.removeBackground(asset!.blob, signal))}>Use AI</Button>}
      {provider && busy && <Button onClick={() => stop.current?.abort()}>Cancel</Button>}
      <Button variant="primary" disabled={busy || !source || share < 0.005} onClick={() => void run(() => canvasToBlob(view.current!, 'image/png'))}>{busy ? 'Working' : 'Apply'}</Button>
    </>}>
      <div className="check grid min-h-56 place-items-center overflow-hidden rounded-xl"><canvas ref={view} className="max-h-[46dvh] max-w-full" /></div>
      <div className="mt-4"><Slider label="How much to remove" min={1} max={40} value={tolerance} onChange={setTolerance} /></div>
      <p className="mt-2 text-[13px] text-soft">{source && share < 0.005 ? 'Nothing matched. Move the slider up.' : 'Works on this computer for plain backdrops such as a white wall or studio paper.'} {!provider && 'Busy backgrounds need an AI service. Apps shows whether one is connected.'}</p>
    </Modal>
  )
}
