import { useEffect, useState } from 'react'
import { editor } from '@/editor/canvas/EditorController'
import type { PageDoc } from '@/types'
import { cx } from '@/utils'
import { pageTitle } from './layout'

/** The title of a page, changed in place. Left empty, the page goes by its number again. */
export function PageName({ page, index, className }: { page: PageDoc; index: number; className?: string }) {
  const title = pageTitle(page), [text, setText] = useState(title)
  useEffect(() => setText(title), [title])
  const keep = () => { const next = text.trim().slice(0, 80); setText(next); if (next !== title) editor().patchPage(page.id, { name: next || `Page ${index + 1}` }) }
  return (
    <input
      aria-label={`Title of page ${index + 1}`} placeholder="Add a title" value={text} maxLength={80} spellCheck={false} title={title || undefined}
      className={cx('h-7 min-w-0 truncate rounded-md border border-transparent bg-transparent px-1.5 text-[13px] placeholder:text-soft hover:bg-white focus:border-brand focus:bg-white focus:outline-none', className)}
      onChange={(e) => setText(e.target.value)} onBlur={keep}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') { setText(title); const el = e.currentTarget; requestAnimationFrame(() => el.blur()) }
      }}
    />
  )
}
