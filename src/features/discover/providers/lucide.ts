import type { Found, Licence, Provider } from '../types'
import { answer } from './answer'

type IconNode = [string, Record<string, string | number>][]
const FREE: Licence = { name: 'ISC licence', url: 'https://lucide.dev/license', credit: false }
const spaced = (name: string) => name.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase()
const iconSvg = (node: IconNode) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#16211d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${node.map(([tag, a]) => `<${tag} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')}</svg>`

let icons: Promise<Found[]> | undefined
let names: string[] = []
/** The drawings come along only when icons are first asked for. */
export const lucideItems = (): Promise<Found[]> => (icons ??= import('lucide').then((m) => {
  const all = m.icons as unknown as Record<string, IconNode>, seen = new Set<IconNode>()
  return Object.entries(all).filter(([, node]) => !seen.has(node) && seen.add(node)).map(([name, node]): Found => {
    const label = spaced(name)
    return { id: `lucide:${name}`, name: label, type: 'icon', group: 'interface', tags: 'icon outline', provider: 'lucide', get svg() { return iconSvg(node) }, licence: FREE, author: 'Lucide', page: `https://lucide.dev/icons/${label.replace(/ /g, '-')}`, width: 24, height: 24, format: 'svg', look: 'outline', line: 'outline', set: 'Lucide', colors: ['black'] }
  })
}).then((list) => { names = list.map((f) => f.name); return list }))
/** Names for suggestions, once they are here. */
export const lucideNames = (): string[] => names

export const lucide: Provider = {
  id: 'lucide', name: 'Lucide', about: 'Clean outline icons', link: 'https://lucide.dev',
  types: () => ['icon'], sorts: () => ['name'],
  search: async (ask, page) => (ask.set || ask.group === 'social' ? { items: [], more: false, total: 0 } : answer(await lucideItems(), { ...ask, group: undefined }, page)),
}
