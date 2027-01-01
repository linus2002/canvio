import { related, tokens } from '../../shared/words.mjs'
import { licenceOf } from './licences.mjs'

/* Icons and coloured drawings from open collections, through the public Iconify service. No key is needed. */

const HOST = 'https://api.iconify.design'
/** Collections by what they are good for. Each one's licence is still read from the answer and checked. */
export const SETS = {
  icon: 'tabler,ph,mdi,solar,iconoir,carbon,bi,mingcute,fluent,healthicons,medical-icon,ri,uil,map,material-symbols,hugeicons,mage,game-icons,wi,maki',
  brand: 'simple-icons,fa7-brands,streamline-logos',
  flag: 'circle-flags,twemoji',
  flat: 'fluent-emoji-flat,flat-color-icons,streamline-ultimate-color,streamline-kameleon-color,glyphs-poly,withicons-suite,noto,meteocons',
  '3d': 'withicons-soft3d,withicons-clay,withicons-skeuo',
  gradient: 'fluent-color,withicons-glass,withicons-liquid,withicons-luxe,fmicon-color',
  cartoon: 'withicons-anime,withicons-kawaii,withicons-coquette,streamline-emojis,xero-emoji,streamline-stickies-color',
  minimal: 'withicons-bauhaus,withicons-pastel,streamline-flex-color,streamline-color,streamline-plump-color,marketeq',
  hand: 'streamline-freehand-color,streamline-freehand,doodle-icons,pepicons-pencil',
  outline: 'streamline-cyber,streamline-ultimate,streamline-cyber-color,iconoir',
  retro: 'withicons-retro,withicons-brutal,withicons-gothic,streamline-pixel',
  graphic: 'withicons-suite,fluent-color,withicons-glass,withicons-luxe,withicons-bauhaus,withicons-retro,streamline-kameleon-color,flat-color-icons',
  illustration: 'streamline-ultimate-color,withicons-soft3d,withicons-anime,fluent-emoji-flat,streamline-freehand-color,withicons-clay,noto,glyphs-poly',
  sticker: 'withicons-sticker,withicons-kawaii,withicons-plush,withicons-anime,withicons-coquette,fluent-emoji-flat,noto,fxemoji',
  emoji: 'fluent-emoji-flat,noto,twemoji,fxemoji,emojione,streamline-emojis',
  christmas: 'withicons-christmas', halloween: 'withicons-halloween', lunar: 'withicons-lunar', valentine: 'withicons-valentine', diwali: 'withicons-utsav,withicons-rangoli',
}
/** Icon collections somebody can choose on purpose. */
export const COLLECTIONS = [['tabler', 'Tabler'], ['ph', 'Phosphor'], ['mdi', 'Material Design'], ['material-symbols', 'Material Symbols'], ['solar', 'Solar'], ['fluent', 'Fluent'], ['carbon', 'Carbon'], ['hugeicons', 'Hugeicons'], ['mingcute', 'MingCute'], ['ri', 'Remix'], ['iconoir', 'Iconoir'], ['bi', 'Bootstrap'], ['uil', 'Unicons'], ['healthicons', 'Health Icons'], ['game-icons', 'Game Icons'], ['maki', 'Maki']].map(([id, name]) => ({ id, name }))
/** Brands are filed under their names, so "social media" has to be spelled out. Marks belong to their owners. */
const SOCIAL = 'facebook instagram tiktok youtube whatsapp x linkedin pinterest snapchat telegram threads discord reddit messenger spotify twitch vimeo wechat line viber signal tumblr quora medium behance dribbble github mastodon bluesky'.split(' ')
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const isIcon = (id) => { const [p, n, rest] = String(id).split(':'); return rest === undefined && NAME.test(p) && NAME.test(n ?? '') && id.length <= 90 }

/** Pictures only: nothing that runs, loads something from elsewhere or styles the page around it. */
const LIVE = /<\s*(script|style|foreignObject|iframe|image|a|link)\b|\son\w+\s*=|javascript:|@import|url\(\s*['"]?(?!#)|href\s*=\s*['"](?!#)/i
export const safeSvg = (body, most = 60_000) => typeof body === 'string' && body.length < most && !LIVE.test(body)

/** Whether an icon is drawn with lines or filled in. Every collection says so in its own way. */
export function lineOf(id) {
  const [p, n] = id.split(':'), ends = (re) => re.test(n)
  if (['tabler', 'bi', 'mage'].includes(p)) return ends(/-(fill|filled)$/) ? 'filled' : 'outline'
  if (['ph', 'mingcute', 'ri'].includes(p)) return ends(/-(fill|duotone)$/) ? 'filled' : 'outline'
  if (p === 'solar') return ends(/-(bold|bold-duotone)$/) ? 'filled' : 'outline'
  if (p === 'fluent') return ends(/-filled$/) ? 'filled' : 'outline'
  if (['mdi', 'healthicons', 'material-symbols'].includes(p)) return ends(/-outline(-\w+)*$/) ? 'outline' : 'filled'
  return ['iconoir', 'carbon', 'uil', 'hugeicons', 'streamline-cyber', 'streamline-ultimate', 'streamline-freehand', 'doodle-icons', 'pepicons-pencil'].includes(p) ? 'outline' : 'filled'
}

export function iconify(get) {
  async function draw(prefix, names) {
    const d = await get(`${HOST}/${prefix}.json?icons=${[...names].sort().join(',')}`)
    const out = {}
    for (const n of names) {
      const alias = d.aliases?.[n], i = d.icons?.[n] ?? d.icons?.[alias?.parent]
      if (!i || !safeSvg(i.body)) continue
      // A turned or mirrored copy of another icon is left out; the original is in the results as well.
      if (alias && (alias.rotate || alias.hFlip || alias.vFlip)) continue
      const w = i.width ?? d.width ?? 16, h = i.height ?? d.height ?? 16
      out[n] = { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="${i.left ?? d.left ?? 0} ${i.top ?? d.top ?? 0} ${w} ${h}">${i.body}</svg>` }
    }
    return out
  }
  /** Names with their drawings. A few collections at a time, and one that does not answer costs only its own. */
  async function drawAll(ids, collections) {
    const by = new Map(), art = {}
    for (const id of ids) { const [p, n] = id.split(':'); by.set(p, [...(by.get(p) ?? []), n]) }
    const todo = [...by]
    await Promise.all([0, 1, 2].map(async () => { for (let t = todo.shift(); t; t = todo.shift()) art[t[0]] = await draw(t[0], t[1]).catch(() => ({})) }))
    return ids.flatMap((id) => {
      const [p, n] = id.split(':'), a = art[p]?.[n], c = collections[p], licence = licenceOf(c?.license?.spdx, c?.license?.url)
      if (!a || !licence) return []
      return [{ id, name: n.replace(/-/g, ' '), set: c.name, colorful: !!c.palette, line: lineOf(id), author: c.author?.name ?? c.name, authorUrl: /^https:/.test(c.author?.url ?? '') ? c.author.url : '', licence, page: `https://icon-sets.iconify.design/${p}/${n}/`, width: a.w, height: a.h, svg: a.svg }]
    })
  }
  /** Up to 128 names come back at once, however many are asked for. The drawings follow page by page. */
  const MOST = 128
  const some_ = async (q, prefixes) => {
    const r = await get(`${HOST}/search?query=${encodeURIComponent(q)}&limit=999&prefixes=${prefixes}`), collections = r.collections ?? {}
    return { collections, ids: (Array.isArray(r.icons) ? r.icons : []).filter((id) => isIcon(id) && licenceOf(collections[id.split(':')[0]]?.license?.spdx)), full: (r.icons?.length ?? 0) >= MOST }
  }
  /** When there is more than fits, the collections are asked a few at a time and their answers taken in turns. */
  const names = async (q, prefixes) => {
    const first = await some_(q, prefixes), list = prefixes.split(',')
    if (!first.full || list.length < 2) return first
    const parts = []
    for (let i = 0; i < list.length; i += 3) parts.push(list.slice(i, i + 3).join(','))
    const all = await Promise.all(parts.map((p) => some_(q, p).catch(() => ({ ids: [], collections: {}, full: false })))), ids = new Set(first.ids)
    for (let i = 0; i < MOST; i++) for (const a of all) if (a.ids[i]) ids.add(a.ids[i])
    return { ids: [...ids], collections: Object.assign({}, first.collections, ...all.map((a) => a.collections)), full: all.some((a) => a.full) }
  }

  return {
    async search({ q, set, only, line, sort, page, size }) {
      const prefixes = only ?? SETS[set] ?? SETS.icon, start = (page - 1) * size
      // Flags are named by country, with the word itself in front.
      if (set === 'flag' && !/\bflags?\b/i.test(q)) q = `flag ${q}`
      const spelled = set === 'brand' && /^social( media)?$/i.test(q.trim())
      const first = spelled ? { ids: SOCIAL.flatMap((n) => [`simple-icons:${n}`, `fa7-brands:${n === 'x' ? 'x-twitter' : n === 'messenger' ? 'facebook-messenger' : n}`]), collections: await get(`${HOST}/collections?prefixes=fa7-brands,simple-icons`) } : await names(q, prefixes), collections = { ...first.collections }
      let all = first.ids, near = false
      const list = [...new Set(tokens(q))]
      // The service wants every word to fit. When that finds little, the words are asked one by one, and
      // a word it does not know is replaced by one that means nearly the same.
      if (all.length < 12) {
        const asks = list.length > 1 ? list.slice(0, 4) : all.length ? [] : related(list[0] ?? '').slice(0, 3)
        const more = await Promise.all(asks.map((w) => names(w, prefixes).catch(() => ({ ids: [], collections: {} })))), hits = new Map()
        more.forEach((m) => { Object.assign(collections, m.collections); m.ids.forEach((id, i) => { const h = hits.get(id) ?? { n: 0, at: i }; h.n++; hits.set(id, h) }) })
        const have = new Set(all)
        const extra = [...hits].filter(([id]) => !have.has(id)).sort((a, b) => b[1].n - a[1].n || a[1].at - b[1].at).map(([id]) => id)
        near = !all.length && extra.length > 0
        all = [...all, ...extra].slice(0, 999)
      }
      if (line) all = all.filter((id) => lineOf(id) === line)
      if (sort === 'name') all = [...all].sort((a, b) => a.split(':')[1].localeCompare(b.split(':')[1]))
      return { total: all.length, more: all.length > start + size, near, atLeast: !!first.full, items: await drawAll(all.slice(start, start + size), collections) }
    },
    /** Particular ones, for things that were used or saved before. */
    async some(ids) {
      const good = ids.filter(isIcon), prefixes = [...new Set(good.map((i) => i.split(':')[0]))]
      if (!good.length) return []
      return drawAll(good, await get(`${HOST}/collections?prefixes=${prefixes.sort().join(',')}`))
    },
    /** Words the service knows that start with, or contain, what is being typed. */
    async words(q) {
      const r = await get(`${HOST}/keywords?prefix=${encodeURIComponent(q)}`)
      return (Array.isArray(r.matches) ? r.matches : []).filter((w) => typeof w === 'string' && /^[a-z0-9 -]{2,30}$/.test(w)).slice(0, 12)
    },
  }
}
