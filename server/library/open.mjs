import { rank } from '../../shared/rank.mjs'
import { STOCK, licenceOf } from './licences.mjs'

/*
 * Open collections that need no key: 3D pictures, real materials, space, and drawn characters. Each one
 * answers `search` with the same shape as the photo libraries, so a new one only has to be added here.
 */
const query = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString()
const https = (u) => String(u ?? '').replace(/^http:/, 'https:')
const cut = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/* Microsoft's Fluent emoji as 3D pictures. The list of files is joined with the words people use for each. */
const F3D = 'https://cdn.jsdelivr.net/npm/@lobehub/fluent-emoji-3d@1.1.0', WORDS = 'https://cdn.jsdelivr.net/npm/emojibase-data@16.0.3/en/data.json'
const PLAIN = (h) => String(h).toLowerCase().replace(/-fe0f/g, '')
const TOPIC = ['emoji', 'people', '', 'animal nature', 'food drink', 'travel place', 'activity event', 'object', 'symbol', 'flag']

/* Names for characters. The same name always gives the same drawing. */
const NAMES = 'Ada Amir Ana Anton Aya Ben Bianca Carlos Chen Clara Dana Diego Dina Elif Emil Emma Esra Fatima Felix Femi Gita Grace Hana Hugo Ines Ivan Jade Jamal Jin Jonas Kai Kemal Kira Lars Leila Leo Lina Luca Maja Malik Mara Mateo Mei Mia Milan Mona Nadia Nico Nina Noor Olga Omar Owen Paula Pedro Priya Rana Rosa Ruben Sami Sara Sofia Tariq Tessa Theo Tim Uma Vera Victor Wen Yara Yuki Yusuf Zara Zoe'.split(' ')
const STYLES = [['open-peeps', 'Open Peeps', 'Pablo Stanley', 'portrait hand drawn'], ['notionists', 'Notionists', 'Zoish', 'black white sketch'], ['lorelei', 'Lorelei', 'Lisa Wischofsky', 'line face']]

export function open(get) {
  let emoji
  /** Every 3D picture with its name. Skin tones are left out of the list: each picture appears once. */
  const pictures = async () => (emoji ??= (async () => {
    const [files, words] = await Promise.all([get('https://data.jsdelivr.com/v1/packages/npm/@lobehub/fluent-emoji-3d@1.1.0?structure=flat'), get(WORDS)])
    const have = new Map(files.files.map((f) => /^\/assets\/([0-9a-f-]+)\.webp$/.exec(f.name)?.[1]).filter(Boolean).map((h) => [PLAIN(h), h]))
    return words.filter((w) => w.group !== undefined && w.group !== 2 && have.has(PLAIN(w.hexcode))).map((w) => {
      const name = cut(w.label, 60).replace(/^./, (x) => x.toUpperCase()), file = `${F3D}/assets/${have.get(PLAIN(w.hexcode))}.webp`
      return {
        id: PLAIN(w.hexcode), name, group: w.group === 0 ? 'emoji' : w.group >= 8 ? 'symbol' : '3d', kinds: w.group === 0 || w.group >= 8 ? ['sticker'] : ['sticker', 'illustration'], type: 'sticker', tags: [...(w.tags ?? []), TOPIC[w.group], '3d emoji'].join(' '),
        author: 'Microsoft', authorUrl: 'https://github.com/microsoft/fluentui-emoji', page: 'https://github.com/microsoft/fluentui-emoji', licence: licenceOf('MIT', 'https://github.com/microsoft/fluentui-emoji/blob/main/LICENSE'), width: 256, height: 256, thumb: file, preview: file, file, mime: 'image/webp', look: '3d', set: 'Fluent 3D',
      }
    })
  })().catch((e) => { emoji = undefined; throw e }))
  const sorted = (list, sort) => (sort === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name)) : list)
  const page_ = (list, { page, size }) => ({ total: list.length, more: list.length > page * size, items: list.slice((page - 1) * size, page * size) })

  const material = (a) => ({
    id: a.id, name: cut(a.title, 60), type: 'background', group: 'texture', tags: (a.prettyTags ?? a.tags ?? []).filter((t) => /^[a-z ]+$/.test(t)).join(' '), author: 'ambientCG', authorUrl: 'https://ambientcg.com', page: `https://ambientcg.com/a/${encodeURIComponent(a.id)}`,
    licence: licenceOf('CC0-1.0', 'https://docs.ambientcg.com/license/'), width: 2048, height: 2048, thumb: `https://acg-media.struffelproductions.com/file/ambientCG-Web/media/thumbnail/256-JPG-FFFFFF/${a.id}.jpg`,
    preview: `https://f003.backblazeb2.com/file/ambientCG-Web/media/preview/${a.id}/${a.id}_SQ_Color.jpg`, file: `https://f003.backblazeb2.com/file/ambientCG-Web/media/preview/${a.id}/${a.id}_SQ_Color.jpg`, mime: 'image/jpeg', look: 'photo', added: Date.parse(a.releaseDate) || undefined,
  })
  const materials = async (o) => {
    const r = await get(`https://ambientcg.com/api/v3/assets?${query({ type: 'material', q: o.q, id: o.id, sort: { new: 'latest', name: 'alphabet' }[o.sort] ?? 'popular', limit: o.size, offset: (o.page - 1) * o.size, include: 'title,tags,releaseDate,maps' })}`)
    return { total: r.totalResults ?? 0, more: !!r.nextPageHttp && o.page * o.size < (r.totalResults ?? 0), items: (r.assets ?? []).filter((a) => /^[A-Za-z0-9]+$/.test(a.id) && a.maps?.includes('color')).map(material) }
  }

  const person = (seed, [style, name, by, tags]) => {
    const url = `https://api.dicebear.com/9.x/${style}/svg?seed=${encodeURIComponent(seed)}`
    return { id: `${style}-${seed.toLowerCase()}`, name: `${seed}, ${name}`, type: 'illustration', group: 'character', tags: `person people character portrait avatar face human user team ${tags}`, author: by, authorUrl: `https://www.dicebear.com/styles/${style}/`, page: `https://www.dicebear.com/styles/${style}/`, licence: licenceOf('CC0-1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'), width: 704, height: 704, thumb: url, preview: url, file: url, mime: 'image/svg+xml', look: 'hand', set: name }
  }
  const people = NAMES.flatMap((n) => STYLES.map((s) => person(n, s)))

  return {
    fluent: {
      name: 'Fluent 3D', about: '3D pictures from Microsoft', link: 'https://github.com/microsoft/fluentui-emoji', kinds: ['illustration', 'sticker'], sorts: ['name'], blank: true, hosts: ['cdn.jsdelivr.net'], check: `${F3D}/package.json`,
      async search(o) {
        if (o.look && o.look !== '3d' && !(o.look === 'sticker' && o.kind === 'sticker')) return { total: 0, more: false, items: [] }
        const list = (await pictures()).filter((p) => p.kinds.includes(o.kind) && (!o.group || o.group === '3d' || o.group === 'static' || p.group === o.group)).map((p) => (o.kind === p.type ? p : { ...p, type: o.kind }))
        return page_(sorted(rank(o.q, list).items, o.sort), o)
      },
      some: async (ids) => (await pictures()).filter((p) => ids.includes(p.id)),
    },
    ambientcg: {
      name: 'ambientCG', about: 'Real materials: stone, paper, fabric, wood', link: 'https://ambientcg.com', kinds: ['background'], sorts: ['popular', 'new', 'name'], blank: true, hosts: ['f003.backblazeb2.com'], pictures: ['https://acg-media.struffelproductions.com', 'https://f003.backblazeb2.com'], check: 'https://ambientcg.com/api/v3/assets?limit=1',
      search: async (o) => (o.group && o.group !== 'texture' ? { total: 0, more: false, items: [] } : materials(o)),
      some: async (ids) => (await Promise.all(ids.filter((i) => /^[A-Za-z0-9]+$/.test(i)).slice(0, 12).map((id) => materials({ id, page: 1, size: 1 }).then((r) => r.items, () => [])))).flat(),
    },
    nasa: {
      name: 'NASA', about: 'Space, Earth and science', link: 'https://images.nasa.gov', kinds: ['photo', 'video'], sorts: [], hosts: ['images-assets.nasa.gov'], pictures: ['https://images-assets.nasa.gov'], check: 'https://images-api.nasa.gov/search?q=earth&media_type=image&page_size=1',
      async search({ q, kind, page, size }) {
        const film = kind === 'video', n = film ? Math.min(10, size) : size
        const r = await get(`https://images-api.nasa.gov/search?${query({ q, media_type: film ? 'video' : 'image', page, page_size: n })}`), all = r.collection?.items ?? [], total = r.collection?.metadata?.total_hits ?? 0
        const items = await Promise.all(all.map(async (i) => {
          const d = i.data?.[0] ?? {}, links = (i.links ?? []).filter((l) => l.render === 'image' && /\.jpe?g$/i.test(l.href)), by = (w) => links.filter((l) => l.width && l.width <= w).sort((a, b) => b.width - a.width)[0] ?? links[0]
          const text = `${d.title} ${d.description ?? ''}`
          // Pictures of other people's work are marked with a copyright note, and are not NASA's to give.
          if (!links.length || /copyright|©|all rights reserved/i.test(text)) return null
          const small = by(700), large = by(2100), base = { id: cut(d.nasa_id, 90), name: cut(d.title, 90) || 'NASA', type: kind, group: '', tags: (d.keywords ?? []).join(' ').slice(0, 200), author: cut(d.photographer ?? d.secondary_creator, 80) || 'NASA', authorUrl: 'https://www.nasa.gov', page: `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}`, licence: STOCK.nasa, thumb: https(small.href), added: Date.parse(d.date_created) || undefined, note: 'Do not use this in a way that suggests NASA supports a product or service. Ask people who can be recognised before using them in advertising.' }
          if (!film) return { ...base, width: large.width, height: large.height, preview: https(large.href), file: https(large.href), mime: 'image/jpeg', look: 'photo' }
          const files = await get(https(i.href)).catch(() => []), pick = (re) => files.find((f) => re.test(f)), file = pick(/~medium\.mp4$/) ?? pick(/~small\.mp4$/) ?? pick(/~mobile\.mp4$/)
          return file ? { ...base, width: small.width, height: small.height, preview: https(pick(/~preview\.mp4$/) ?? file), file: https(file), mime: 'video/mp4' } : null
        }))
        return { total, more: page * n < Math.min(total, 9000), items: items.filter(Boolean) }
      },
    },
    dicebear: {
      name: 'DiceBear', about: 'Drawn characters', link: 'https://www.dicebear.com', kinds: ['illustration'], sorts: ['name'], blank: true, hosts: ['api.dicebear.com'], pictures: ['https://api.dicebear.com'], check: 'https://api.dicebear.com/9.x/open-peeps/schema.json',
      search: async (o) => (o.group && o.group !== 'character') || (!o.group && !o.q) || (o.look && o.look !== 'hand') ? { total: 0, more: false, items: [] } : page_(sorted(rank(o.q, people).items, o.sort), o),
      some: async (ids) => people.filter((p) => ids.includes(p.id)),
    },
  }
}
