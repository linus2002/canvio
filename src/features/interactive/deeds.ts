import { canGrade } from '@shared/player.mjs'
import type { BlockSpec, Deed, Interaction, PageDoc, Trigger } from '@/types'
import type { SelectionInfo } from '@/stores/editor'
import { uid } from '@/utils'

/* What an element can do, in words, and which of it makes sense where. */

export const DEEDS: { value: Deed; label: string; group: 'Pages' | 'Elements' | 'Sound and video' | 'On top' }[] = [
  { value: 'next', label: 'Go to the next page', group: 'Pages' }, { value: 'prev', label: 'Go to the previous page', group: 'Pages' }, { value: 'page', label: 'Go to a page', group: 'Pages' },
  { value: 'section', label: 'Go to a section', group: 'Pages' }, { value: 'back', label: 'Go back to where they were', group: 'Pages' }, { value: 'first', label: 'Go to the first page', group: 'Pages' }, { value: 'restart', label: 'Start again', group: 'Pages' },
  { value: 'url', label: 'Open a web address', group: 'Pages' },
  { value: 'show', label: 'Show', group: 'Elements' }, { value: 'hide', label: 'Hide', group: 'Elements' }, { value: 'toggle', label: 'Show or hide in turn', group: 'Elements' },
  { value: 'play', label: 'Start an animation', group: 'Elements' }, { value: 'stop', label: 'Stop an animation', group: 'Elements' },
  { value: 'sound', label: 'Play a sound', group: 'Sound and video' }, { value: 'video', label: 'Play or pause a video or sound', group: 'Sound and video' },
  { value: 'popup', label: 'Open a popup', group: 'On top' }, { value: 'tip', label: 'Show a tooltip', group: 'On top' }, { value: 'zoom', label: 'Show it large', group: 'On top' }, { value: 'close', label: 'Close the popup', group: 'On top' },
]
export const deedLabel = (d: Deed): string => DEEDS.find((x) => x.value === d)?.label ?? d
const AIMED: Deed[] = ['show', 'hide', 'toggle', 'play', 'stop', 'video']
/** Deeds that are about other elements. */
export const aims = (d: Deed): boolean => AIMED.includes(d)

/** What can come of a block. */
function endings(b: BlockSpec): { value: Trigger; label: string }[] {
  const done = (label: string) => ({ value: 'done' as const, label })
  switch (b.kind) {
    case 'question': return [done('When it has been answered'), ...(canGrade(b) && b.tell ? [{ value: 'right' as const, label: 'When the answer is right' }, { value: 'wrong' as const, label: 'When the answer is wrong' }] : [])]
    case 'finish': return [done('When they finish'), { value: 'right', label: 'When they pass' }, { value: 'wrong', label: 'When they do not pass' }]
    case 'flash': return [done('When all cards are known')]
    case 'fold': return [done('When everything has been opened')]
    case 'path': return [done('When everything is done')]
    case 'chart': return []
    default: return [done('When it has finished')]
  }
}
export function triggersFor(s: Pick<SelectionInfo, 'block' | 'animation' | 'keys'>): { value: Trigger; label: string }[] {
  const moves = (s.animation && s.animation.effect !== 'none') || s.keys.length > 0
  return [
    // A control has buttons of its own, so pressing it is not something else as well.
    ...(s.block ? [] : [{ value: 'click' as const, label: 'When it is clicked' }, { value: 'hover' as const, label: 'When someone points at it' }]),
    { value: 'enter', label: 'When its page opens' }, { value: 'load', label: 'When the project starts' },
    ...(s.block ? endings(s.block) : moves ? [{ value: 'done' as const, label: 'After its animation' }] : []),
  ]
}
export function deedsFor(s: Pick<SelectionInfo, 'block'>, page: PageDoc, pages: PageDoc[]): typeof DEEDS {
  const media = page.objects.some((o) => ['video', 'audio'].includes((o.block as BlockSpec | undefined)?.kind ?? '')), sections = pages.some((p) => p.section)
  return DEEDS.filter((d) => (d.value === 'video' ? media : d.value === 'close' ? !!page.popup : d.value === 'section' ? sections : d.value === 'zoom' ? !s.block : true))
}

export const newAct = (patch: Partial<Interaction> = {}): Interaction => ({ id: uid(), on: 'click', do: 'next', ...patch })
/** Another deed keeps only what it can use. */
export const withDeed = (a: Interaction, d: Deed): Interaction => ({ id: a.id, on: a.on, do: d, ...(a.ask ? { ask: a.ask } : {}), ...(aims(d) && a.ids ? { ids: a.ids } : {}) })

/** What is still to be filled in, or null. */
export function wants(a: Interaction, page: PageDoc, pages: PageDoc[]): string | null {
  switch (a.do) {
    case 'page': return pages.some((p) => p.id === a.page) ? null : 'Choose a page'
    case 'popup': return pages.some((p) => p.id === a.page && p.popup) ? null : 'Choose a popup'
    case 'section': return pages.some((p) => p.section && p.section === a.section) ? null : 'Choose a section'
    case 'url': return a.url ? null : 'Fill in the address'
    case 'sound': return a.assetId ? null : 'Choose a sound'
    case 'tip': return a.text?.trim() ? null : 'Write the tooltip'
    default: {
      if (!aims(a.do) || !a.ids?.length) return a.do === 'video' ? 'Choose a video or sound' : null
      const here = new Set(page.objects.map((o) => o.id))
      return a.ids.every((i) => here.has(i)) ? null : 'It is about an element that is not on this page any more'
    }
  }
}
