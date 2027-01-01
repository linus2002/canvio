import { BookmarkPlus, Hash, Quote, SmilePlus } from 'lucide-react'
import { useRef } from 'react'
import { hashtagsIn } from '../../../shared/social.mjs'
import { IconButton, Popover } from '@/components/ui'
import { useAct } from '@/features/online/parts'
import { askText } from '@/stores/ui'
import { send, useSocial } from './store'

const EMOJI: [string, string][] = [
  ['Smiles', '😀 😃 😄 😁 😊 🙂 😉 😍 🥰 😘 😋 😎 🤩 🥳 😂 🤣 🥹 😅 😇 🤗 🤔 😴 😮 😢'], ['Hands and hearts', '👍 👏 🙌 👋 🤝 💪 🙏 👇 👉 👆 ✌️ 🤞 ❤️ 🧡 💛 💚 💙 💜 🤍 💕'],
  ['Celebrate and tell', '🎉 🎊 🎁 🎂 🏆 🥇 ⭐ ✨ 🔥 💥 💯 🚀 📣 🔔 📌 📅 ⏰ ✅ ❗ ❓ 💡 📈 🛒 🏷️'], ['Life', '☕ 🍞 🍰 🍕 🥗 🍎 🌱 🌸 🌞 🌙 🌊 🏖️ 🏠 🚗 ✈️ 📷 🎵 🎬 📚 💻 🐶 🐱 🌍 🌈'],
]
const PANEL = 'p-3'

/** Emoji, saved hashtags and saved captions, put in where the cursor is. */
export function WriteTools({ box, value, onChange, tags = [] }: { box: React.RefObject<HTMLTextAreaElement | null>; value: string; onChange: (s: string) => void; tags?: string[] }) {
  const { saved, teamId, reload } = useSocial(), [, act] = useAct(), at = useRef(value.length)
  const note = () => { at.current = box.current?.selectionStart ?? value.length }
  const put = (s: string, spaced = false) => {
    const i = Math.min(at.current, value.length), before = value.slice(0, i), gap = spaced && before && !/\s$/.test(before) ? ' ' : '', next = before + gap + s + value.slice(i), end = i + gap.length + s.length
    onChange(next); at.current = end
    requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(end, end) })
  }
  const groups = saved.filter((s) => s.type === 'hashtags'), captions = saved.filter((s) => s.type === 'caption'), used = hashtagsIn(value)
  const keep = async (type: 'hashtags' | 'caption') => { const name = await askText({ title: type === 'caption' ? 'Save this caption' : 'Save these hashtags', label: 'Name', value: '', confirmLabel: 'Save' }); if (name) void act(async () => { await send('POST', '/social/saved', { team: teamId, type, name, data: type === 'caption' ? { text: value } : { tags: used } }); reload() }, 'Saved') }
  return (
    <div className="flex gap-0.5" onPointerDownCapture={note} onKeyDownCapture={note}>
      <Popover width={300} panelClass={PANEL} trigger={({ open, toggle }) => <IconButton icon={SmilePlus} label="Emoji" active={open || undefined} onClick={toggle} />}>
        {EMOJI.map(([name, list]) => <section key={name} className="mb-2"><h3 className="mb-1 text-xs text-soft">{name}</h3><div className="grid grid-cols-8">{list.split(' ').map((e) => <button key={e} type="button" aria-label={`Insert ${e}`} className="grid size-8 place-items-center rounded-lg text-lg hover:bg-ground" onClick={() => put(e)}>{e}</button>)}</div></section>)}
      </Popover>
      <Popover width={320} panelClass={PANEL} trigger={({ open, toggle }) => <IconButton icon={Hash} label="Hashtags" active={open || undefined} onClick={toggle} />}>
        {(close) => (
          <div className="space-y-1">
            {tags.length > 0 && <button type="button" className="block w-full rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-ground" onClick={() => { put(tags.map((t) => `#${t}`).join(' '), true); close() }}><span className="font-medium">Tags of the campaign</span><span className="line-clamp-2 text-xs text-soft">{tags.map((t) => `#${t}`).join(' ')}</span></button>}
            {groups.map((g) => <button key={g.id} type="button" className="block w-full rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-ground" onClick={() => { put((g.data.tags ?? []).map((t) => `#${t}`).join(' '), true); close() }}><span className="font-medium">{g.name}</span>{g.data.group && <span className="text-soft">, {g.data.group}</span>}<span className="line-clamp-2 text-xs text-soft">{g.data.tags?.map((t) => `#${t}`).join(' ')}</span></button>)}
            {!groups.length && !tags.length && <p className="px-2.5 py-2 text-[13px] text-soft">No saved hashtags yet. Write some in the text and save them here.</p>}
            {used.length > 0 && <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-brand-deep hover:bg-ground" onClick={() => { close(); void keep('hashtags') }}><BookmarkPlus size={15} />Save the {used.length} in this text</button>}
          </div>
        )}
      </Popover>
      <Popover width={320} panelClass={PANEL} trigger={({ open, toggle }) => <IconButton icon={Quote} label="Saved captions" active={open || undefined} onClick={toggle} />}>
        {(close) => (
          <div className="space-y-1">
            {captions.map((c) => <button key={c.id} type="button" className="block w-full rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-ground" onClick={() => { put(c.data.text ?? '', true); close() }}><span className="font-medium">{c.name}</span><span className="line-clamp-2 text-xs text-soft">{c.data.text}</span></button>)}
            {!captions.length && <p className="px-2.5 py-2 text-[13px] text-soft">No saved captions yet.</p>}
            {value.trim() && <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-brand-deep hover:bg-ground" onClick={() => { close(); void keep('caption') }}><BookmarkPlus size={15} />Save this text</button>}
          </div>
        )}
      </Popover>
    </div>
  )
}
