import { FileUp, Printer, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, Modal, NumberField, Segmented } from '@/components/ui'
import { brandArtUrl } from '@/editor/elements/art'
import { CATEGORIES, MAX_SIZE, MIN_SIZE, SOCIAL_CATEGORIES, STUDIO_CATEGORIES, VIDEO_SIZES } from '@/features/templates/categories'
import { useUi } from '@/stores/ui'
import { openSharedFile, startBlank } from './actions'

const UNITS = { px: 1, in: 150, cm: 150 / 2.54, mm: 150 / 25.4 }

export function CreateDialog({ onClose }: { onClose: () => void }) {
  const go = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [unit, setUnit] = useState<keyof typeof UNITS>('px')
  const [w, setW] = useState(1200)
  const [h, setH] = useState(1200)
  const list = [
    ...[...STUDIO_CATEGORIES.filter((c) => c.id !== 'photo'), ...CATEGORIES.filter((c) => c.id !== 'custom' && c.id !== 'tiktok'), ...SOCIAL_CATEGORIES].map((c) => ({ key: c.id, name: c.singular, size: c.size, tint: c.tint, art: c.art, w: c.width, h: c.height, start: () => startBlank(go, c.id) })),
    ...VIDEO_SIZES.map((v) => ({ key: v.id, name: v.id === 'tiktok' ? 'TikTok video' : v.name, size: `${v.width} × ${v.height} px`, tint: '#CDBBFF', art: 'camera', w: v.width, h: v.height, start: () => startBlank(go, v.id, { ...v, video: true }) })),
  ].filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()))
  const px = (v: number) => Math.round(v * UNITS[unit])
  const valid = [px(w), px(h)].every((v) => v >= MIN_SIZE && v <= MAX_SIZE)
  const change = (next: keyof typeof UNITS) => {
    const conv = (v: number) => Math.round(((v * UNITS[unit]) / UNITS[next]) * 100) / 100
    setW(conv(w)); setH(conv(h)); setUnit(next)
  }

  return (
    <Modal title="Create a design" width={860} onClose={onClose}>
      <div className="grid gap-6 pt-1 md:grid-cols-[1fr_232px]">
        <div>
          <label className="relative block">
            <span className="sr-only">Search sizes</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" />
            <input autoFocus className="field pl-9" placeholder="Search sizes, such as poster" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {list.map((c) => (
              <li key={c.key}>
                <button type="button" onClick={() => void c.start()} className="group w-full rounded-xl p-1.5 text-left hover:bg-ground">
                  <span className="grid h-24 place-items-center rounded-lg bg-ground group-hover:bg-stage">
                    <span className="grid place-items-center overflow-hidden rounded-[3px] shadow-sm" style={{ background: c.tint, aspectRatio: `${c.w}/${c.h}`, ...(c.w / c.h > 1.4 ? { width: 104 } : { height: 74 }) }}>
                      <img src={brandArtUrl(c.art)} alt="" className="max-h-9 max-w-[55%]" />
                    </span>
                  </span>
                  <span className="mt-1.5 block px-1 text-[13px] font-medium">{c.name}</span>
                  <span className="block px-1 text-xs text-soft">{c.size}</span>
                </button>
              </li>
            ))}
          </ul>
          {!list.length && <p className="py-10 text-center text-sm text-soft">No preset has that name. Set a custom size instead.</p>}
        </div>
        <div className="space-y-6 md:border-l md:border-line md:pl-6">
          <section>
            <h3 className="mb-3 font-medium">Custom size</h3>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label="Width" value={w} min={0.1} onCommit={setW} />
              <NumberField label="Height" value={h} min={0.1} onCommit={setH} />
            </div>
            <div className="my-3"><Segmented label="Unit" value={unit} onChange={change} options={(['px', 'in', 'cm', 'mm'] as const).map((u) => ({ value: u, label: u }))} /></div>
            {!valid && <p className="mb-3 text-xs text-danger">Each side must be between {MIN_SIZE} and {MAX_SIZE} pixels. This is {px(w)} × {px(h)}.</p>}
            <Button variant="primary" className="w-full" disabled={!valid} onClick={() => void startBlank(go, 'custom', { width: px(w), height: px(h) })}>Create blank</Button>
          </section>
          <section>
            <h3 className="mb-1 font-medium">For paper</h3>
            <p className="mb-3 text-[13px] text-soft">25 products in real paper sizes, with bleed and printing inks.</p>
            <Button icon={Printer} className="w-full" onClick={() => { onClose(); void go('/print') }}>Choose a print product</Button>
          </section>
          <section>
            <h3 className="mb-1 font-medium">Open a file</h3>
            <p className="mb-3 text-[13px] text-soft">Continue a design someone sent you as a .canvio file.</p>
            <input ref={file} type="file" accept=".canvio" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { useUi.getState().setCreateOpen(false); void openSharedFile(go, f) } }} />
            <Button icon={FileUp} className="w-full" onClick={() => file.current?.click()}>Open .canvio file</Button>
          </section>
        </div>
      </div>
    </Modal>
  )
}
