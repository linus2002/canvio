import { Group, Textbox, type FabricObject } from 'fabric'
import type { CObject } from '@/editor/canvas/fabric'
import type { SerializedObject } from '@/types'

/** What an element says, for people who listen to a page instead of looking at it. */
export function objectText(o: FabricObject): string {
  if (o instanceof Textbox) return o.text.replace(/\s+/g, ' ').trim()
  const c = o as CObject
  if (c.block) return c.block.title
  if (c.chart) return c.chart.plot?.title || c.chart.rows.map((r) => `${r.label} ${r.value}`).join(', ')
  return o instanceof Group ? o.getObjects().map(objectText).filter(Boolean).join(' ') : ''
}

const KINDS: Record<string, string> = { Textbox: 'Text', Image: 'Picture', Group: 'Group', Path: 'Shape', Rect: 'Shape', Circle: 'Shape' }
/** A short name for an element in a list, from how it is stored. */
export function elementName(o: SerializedObject): string {
  const say = (x: SerializedObject): string => (typeof x.text === 'string' ? x.text : (x.objects ?? []).map(say).find(Boolean) ?? '')
  return (o.name as string) || say(o).replace(/\s+/g, ' ').trim().slice(0, 40) || (o.chart ? 'Chart' : KINDS[o.type] ?? 'Element')
}
