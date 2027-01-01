import { card } from '@/editor/board/cards'
import { circle, page, text } from '@/features/templates/dsl'
import { useEditor } from '@/stores/editor'
import type { Interaction, PageDoc, PopupSpec, SerializedObject } from '@/types'
import { uid } from '@/utils'
import { newAct } from './deeds'

/* Ready-made pieces that already do something. Each is made of ordinary elements, so all of it can be changed. */

interface Look { fill?: string; color?: string; width?: number; size?: number; stroke?: string; align?: string; name?: string; weight?: number; height?: number; hidden?: boolean }
/** Sizes follow the page: `u` is a hundredth of its shorter side. */
export const button = (words: string, x: number, y: number, u: number, act: Interaction[], o: Look = {}): SerializedObject => ({
  ...card(uid(), words, x, y, { shape: 'rounded', fill: o.fill ?? '#7100D6', color: o.color ?? '#FFFFFF', size: (o.size ?? 2.9) * u, weight: o.weight ?? 600, width: (o.width ?? 26) * u, height: (o.height ?? 7.4) * u, pad: 1.9 * u, corner: 1.7 * u, name: o.name ?? words, ...(o.stroke ? { stroke: o.stroke, strokeWidth: u * 0.25 } : {}) }),
  ...(o.align ? { textAlign: o.align } : {}), ...(act.length ? { act } : {}), ...(o.hidden ? { startHidden: true, animation: { effect: 'fade', delay: 0, duration: 0.3 } } : {}),
})

export const POPUP: PopupSpec = { place: 'center', move: 'pop', shade: 0.6, cross: true, outside: true, radius: 20 }
export function popupPage(name: string, size: { width: number; height: number }): PageDoc {
  const width = Math.round(size.width * (size.width > size.height ? 0.5 : 0.84)), height = Math.round(Math.min(size.height * 0.62, width * 0.72)), m = width * 0.08
  return page(name, '#FFFFFF', [
    { ...text('Popup title', m, height * 0.13, width * 0.76, width * 0.062, { wt: 700, c: '#1B1226' }), id: uid() },
    { ...text('Say more here. Add pictures, buttons or anything else, just like on any other page.', m, height * 0.34, width - m * 2, width * 0.036, { c: '#5F5570', lh: 1.45 }), id: uid() },
  ], { size: { width, height }, popup: { ...POPUP } })
}

export interface Piece { id: string; name: string; about: string; build: (u: number, pages: PageDoc[]) => SerializedObject[] }
export const PIECES: Piece[] = [
  { id: 'next', name: 'Next page button', about: 'Goes on to the next page', build: (u) => [button('Next', 0, 0, u, [newAct()])] },
  { id: 'back', name: 'Back button', about: 'Returns to where they were', build: (u) => [button('Back', 0, 0, u, [newAct({ do: 'back' })], { fill: '#F2E6FF', color: '#4B00A8' })] },
  { id: 'choice', name: 'Two paths', about: 'Each answer leads to its own page', build: (u) => [button('This way', 0, 0, u, [newAct({ do: 'page' })], { width: 34 }), button('That way', 37 * u, 0, u, [newAct({ do: 'page' })], { width: 34, fill: '#B800C0' })] },
  { id: 'link', name: 'Link button', about: 'Opens a web address', build: (u) => [button('Visit the site', 0, 0, u, [newAct({ do: 'url' })], { width: 30 })] },
  { id: 'menu', name: 'Menu of pages', about: 'A button for every page or section', build: (u, pages) => {
    const run = pages.filter((p) => !p.popup && !p.hidden), sections = [...new Set(run.map((p) => p.section).filter((s): s is string => !!s))]
    const rows = sections.length > 1 ? sections.map((s) => ({ name: s, act: newAct({ do: 'section', section: s }) })) : run.slice(0, 8).map((p, i) => ({ name: p.name || `Page ${i + 1}`, act: newAct({ do: 'page', page: p.id }) }))
    return rows.map((r, i) => button(r.name, 0, i * 9 * u, u, [r.act], { width: 42, align: 'left', fill: '#F2E6FF', color: '#4B00A8' }))
  } },
  { id: 'spot', name: 'Information spot', about: 'Shows a tooltip when someone points at it', build: (u) => [{ type: 'Group', kind: 'group', id: uid(), name: 'Information spot', left: 0, top: 0, originX: 'left', originY: 'top', width: 6.4 * u, height: 6.4 * u, objects: [
    { ...circle(0, 0, 3.2 * u, '#7100D6'), left: -3.2 * u, top: -3.2 * u }, { ...text('i', -3.2 * u, -2.15 * u, 6.4 * u, 3.6 * u, { wt: 700, c: '#FFFFFF', a: 'center' }) },
  ], loop: { effect: 'pulse', period: 1.8, delay: 0 }, act: [newAct({ on: 'hover', do: 'tip', text: 'Write what people should know about this.' })] }] },
  { id: 'more', name: 'Show more', about: 'A button that opens and closes more text', build: (u) => {
    const more = button('Here is the rest of the story. Change these words to your own.', 0, 9 * u, u, [], { width: 56, height: 18, fill: '#F2E6FF', color: '#1B1226', weight: 400, size: 2.5, align: 'left', name: 'More text', hidden: true })
    return [more, button('Show more', 0, 0, u, [newAct({ do: 'toggle', ids: [more.id!] })], { width: 56, align: 'left' })]
  } },
  { id: 'cards', name: 'Information cards', about: 'Three cards that each show their own text', build: (u) => {
    const names = ['First', 'Second', 'Third'], fills = ['#4B00A8', '#7100D6', '#B800C0']
    const texts = names.map((n) => button(`${n}: say what this one is about.`, 0, 20 * u, u, [], { width: 92, height: 20, fill: '#F2E6FF', color: '#1B1226', weight: 400, size: 2.6, name: `${n} text`, hidden: true }))
    return [...texts, ...names.map((n, i) => button(n, i * 31 * u, 0, u, texts.map((t, j) => newAct({ do: i === j ? 'toggle' : 'hide', ids: [t.id!] })), { width: 30, height: 17, fill: fills[i], size: 3.2 }))]
  } },
  { id: 'again', name: 'Start again button', about: 'Takes them back to the beginning', build: (u) => [button('Start again', 0, 0, u, [newAct({ do: 'restart' })], { width: 30, fill: '#F2E6FF', color: '#4B00A8' })] },
]
export const unitNow = (): number => { const { width, height } = useEditor.getState(); return Math.min(width, height) / 100 }
