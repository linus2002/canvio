import { Group, Path, Point, Rect } from 'fabric'
import { editor } from '@/editor/canvas/EditorController'
import { maskPath, type CObject } from '@/editor/canvas/fabric'
import { reviveObjects, svgToObject } from '@/editor/canvas/render'
import { BOARD_BLOCKS, makeCard, type CardKind } from '@/editor/board/cards'
import { DesignText } from '@/editor/text/DesignText'
import { FRAME_GRIDS } from '@/features/collage/layouts'
import { ensureFonts } from '@/services/fonts'
import { fitPages } from '@/features/templates/fit'
import { blankPage, useLibrary } from '@/stores/library'
import { useEditor } from '@/stores/editor'
import { toast } from '@/stores/ui'
import type { Background, ChartKind, LoopAnimation } from '@/types'
import { errorMessage, uid } from '@/utils'
import { chartObject, defaultChart } from './charts'
import { getArt, artSvg } from './art'
import { LINE_PRESETS, SHAPES, linePath, shapePath } from './shapes'

const page = () => useEditor.getState()
const unit = () => Math.min(page().width, page().height)

/** What a panel item adds to the page. Also the payload for dragging one onto the canvas. */
export type Insert =
  | { type: 'shape'; id: string }
  | { type: 'line'; index: number }
  | { type: 'art'; id: string; loop?: LoopAnimation }
  | { type: 'frame'; id: string }
  | { type: 'frameGrid'; id: string }
  | { type: 'gradient'; colors: [string, string] }
  /** Goes behind everything on the page. */
  | { type: 'backdrop'; background: Background }
  | { type: 'icon'; name: string; svg: string }
  | { type: 'chart'; kind: ChartKind }
  | { type: 'asset'; id: string; name: string }
  | { type: 'text'; preset: 'heading' | 'subheading' | 'body' }
  | { type: 'card'; kind: CardKind; fill?: string }
  | { type: 'board'; id: string }
  | { type: 'block'; id: string }
  | { type: 'mockup'; id: string }
  | { type: 'polaroid'; tilt: number }
  /** Something from the search, by its id. */
  | { type: 'found'; id: string }

export const DRAG_TYPE = 'application/x-canvio'
export const dragProps = (i: Insert) => ({
  draggable: true,
  onDragStart: (e: React.DragEvent) => {
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(i))
    e.dataTransfer.effectAllowed = 'copy'
  },
})

export { FRAME_GRIDS }

/** An empty slot: drop a photo on it, or select it and pick one. */
export function frameObject(shape: string, w: number, h: number, tint = '#e3d6f5', radius = 0): CObject {
  const base = radius ? new Rect({ originX: 'center', originY: 'center', left: 0, top: 0, width: w, height: h, rx: radius, ry: radius, strokeWidth: 0 }) : maskPath(shapePath(shape), w, h)
  base.set({ fill: tint })
  const s = Math.min(w, h) * 0.26
  const hint = new Path('M4 80L36 38L58 66L70 52L96 80ZM74 24A10 10 0 0 1 74 44A10 10 0 0 1 74 24Z', { fill: 'rgba(22,33,29,0.32)', originX: 'center', originY: 'center', left: 0, top: 0 })
  hint.scale(s / 100)
  return new Group([base, hint], { kind: 'frame', frameShape: shape, id: uid() } as object) as CObject
}

export async function insert(i: Insert, at?: Point): Promise<void> {
  const u = unit()
  const ed = editor()
  try {
    switch (i.type) {
      case 'shape': {
        const def = SHAPES.find((s) => s.id === i.id)!
        const size = u * 0.3
        if (i.id === 'square' || i.id === 'rounded') {
          return ed.add(Object.assign(new Rect({ width: size, height: size, rx: i.id === 'rounded' ? size * 0.14 : 0, ry: i.id === 'rounded' ? size * 0.14 : 0, fill: '#7100d6', strokeWidth: 0 }), { kind: 'shape', name: def.name }), at)
        }
        const p = new Path(def.path, { fill: '#7100d6', strokeWidth: 0 })
        p.scale(size / 100)
        return ed.add(Object.assign(p, { kind: 'shape', name: def.name }), at)
      }
      case 'line': {
        const d = LINE_PRESETS[i.index]
        const line = { ...d.line, length: page().width * 0.36 }
        const weight = (d.weight * page().width) / 1000
        const p = new Path(linePath(line, weight), { fill: '', stroke: '#16211d', strokeWidth: weight, strokeUniform: true, strokeLineCap: 'round', strokeLineJoin: 'round', strokeDashArray: d.dash?.map((v) => (v * page().width) / 1000) ?? null })
        return ed.add(Object.assign(p, { kind: 'line', line, name: d.name }), at)
      }
      case 'art': {
        const a = getArt(i.id)
        const w = u * (({ pattern: 0.6, texture: 0.6, border: 0.8, divider: 0.6, sticker: 0.24, emoji: 0.24, solid: 0.3, organic: 0.34, season: 0.26, overlay: 1, ribbon: 0.6, banner: 0.6, badge: 0.3 } as Record<string, number>)[a.group] ?? 0.42) * Math.min(1, a.w / a.h)
        return ed.add(await svgToObject(artSvg(i.id), w, { kind: 'graphic', name: a.name, ...(i.loop ? { loop: i.loop } : {}) }), at)
      }
      case 'found': {
        const { findFound, placeInDesign } = await import('@/features/discover/place')
        const f = findFound(i.id)
        if (!f) return toast('Search for this again to add it', 'error')
        return placeInDesign(f, at)
      }
      case 'icon':
        return ed.add(await svgToObject(i.svg, u * 0.16, { kind: 'graphic', name: i.name }), at)
      case 'frame': return ed.add(Object.assign(frameObject(i.id, u * 0.42, u * 0.42), { name: 'Frame' }), at)
      case 'frameGrid': {
        const g = FRAME_GRIDS.find((x) => x.id === i.id)!
        const { width, height } = page()
        const gap = u * 0.016, m = u * 0.04
        const list = g.cells.map(([x, y, w, h], k) => {
          const cw = ((width - m * 2) * w) / 10 - gap, ch = ((height - m * 2) * h) / 10 - gap
          const f = frameObject('square', cw, ch, k % 2 ? '#efe6fa' : '#e3d6f5')
          f.setPositionByOrigin(new Point(m + ((width - m * 2) * x) / 10 + gap / 2 + cw / 2, m + ((height - m * 2) * y) / 10 + gap / 2 + ch / 2), 'center', 'center')
          return f.toObject(['id', 'kind', 'frameShape'])
        })
        return void (await ed.addSerialized(list))
      }
      case 'gradient': {
        const { makeGradient } = await import('@/editor/canvas/fabric')
        return ed.add(Object.assign(new Rect({ width: u * 0.5, height: u * 0.5, strokeWidth: 0, fill: makeGradient(45, [{ offset: 0, color: i.colors[0] }, { offset: 1, color: i.colors[1] }]) }), { kind: 'shape', name: 'Gradient' }), at)
      }
      case 'backdrop': await ed.setBackground(i.background); return ed.commit()
      case 'chart': {
        const o = await chartObject(defaultChart(i.kind))
        o.scale((page().width * 0.55) / o.width)
        ed.add(o, at)
        return useEditor.setState({ inspector: 'chart' })
      }
      case 'asset': return ed.addImage(i, at)
      case 'text': return addText(i.preset, at)
      case 'card': {
        const [o] = await reviveObjects([makeCard(i.kind, i.fill)])
        // Off a whiteboard, cards are sized by the page they land on.
        if (page().kind !== 'whiteboard') { const k = u / 1000; o.scale(k) }
        ed.add(o, at)
        if (i.kind === 'note' && !at) (o as DesignText).enterEditing()
        return
      }
      case 'board': {
        const b = BOARD_BLOCKS.find((x) => x.id === i.id)!
        await ed.addSerialized(b.build(), at ?? ed.clearing(b.build()))
        if (!at) ed.fit()
        return
      }
      case 'polaroid': {
        const w = u * 0.42, card = new Rect({ originX: 'left', originY: 'top', left: 0, top: 0, width: w, height: w * 1.2, fill: '#ffffff', strokeWidth: 0 })
        const slot = frameObject('square', w * 0.86, w * 0.86)
        slot.setPositionByOrigin(new Point(w / 2, w * 0.07 + w * 0.43), 'center', 'center')
        const base = at ?? ed.centre(), parts = [card, slot].map((o) => (o as CObject).toObject(['id', 'kind', 'frameShape'] as never[]))
        Object.assign(parts[0], { kind: 'shape', name: 'Photo paper', shadow: { color: 'rgba(27,18,38,0.22)', blur: u * 0.02, offsetX: 0, offsetY: u * 0.006 } })
        await ed.addSerialized(parts, base)
        if (i.tilt) ed.transform({ angle: i.tilt })
        return
      }
      case 'mockup': {
        const { MOCKUPS } = await import('./mockups'), m = MOCKUPS.find((x) => x.id === i.id)!
        const k = Math.min((page().width * 0.7) / m.width, (page().height * 0.7) / m.height), [p] = await fitPages([{ ...blankPage(), objects: m.build() }], m, { width: m.width * k, height: m.height * k })
        return void (await ed.addSerialized(p.objects, at ?? ed.centre()))
      }
      case 'block': {
        const { block } = await import('@/features/infographic/blocks')
        const b = block(i.id)!
        const k = page().kind === 'whiteboard' ? 1 : Math.min((page().width * 0.86) / b.width, (page().height * 0.86) / b.height)
        const [p] = await fitPages([{ ...blankPage(), objects: b.build() }], b, { width: b.width * k, height: b.height * k })
        return void (await ed.addSerialized(p.objects, at ?? ed.centre()))
      }
    }
  } catch (e) {
    toast(`Could not add this element. ${errorMessage(e)}`, 'error')
  }
}

const TEXT_PRESETS = {
  heading: { text: 'Add a heading', size: 0.085, weight: 700, brand: 'heading' },
  subheading: { text: 'Add a subheading', size: 0.05, weight: 600, brand: 'subheading' },
  body: { text: 'Add a little body text', size: 0.03, weight: 400, brand: 'body' },
} as const

export async function addText(preset: keyof typeof TEXT_PRESETS, at?: Point, text?: string): Promise<void> {
  const t = TEXT_PRESETS[preset]
  const lib = useLibrary.getState()
  const family = lib.brandKits.find((k) => k.id === lib.activeBrandKitId)?.fonts[t.brand] ?? 'Poppins'
  await addStyledText({ text: text ?? t.text, fontFamily: family, fontWeight: t.weight, fontSize: unit() * t.size }, at)
}

export async function addStyledText(p: { text: string; fontFamily: string; fontWeight: number; fontSize: number; fill?: string; charSpacing?: number }, at?: Point): Promise<void> {
  await ensureFonts([{ family: p.fontFamily, weight: String(p.fontWeight), style: 'normal', text: p.text }])
  const box = new DesignText(p.text, { fill: '#16211d', textAlign: 'center', lineHeight: 1.15, ...p, width: page().width * 0.7 })
  // Hug the words, so the box is easy to place.
  box.set({ width: Math.min(page().width * 0.8, box.calcTextWidth() + p.fontSize * 0.3) })
  editor().add(Object.assign(box, { kind: 'text' }), at)
}


