import { Search } from 'lucide-react'
import { useState } from 'react'
import { cx } from '@/utils'
import { FORMATS, GROUPS, type Group, type How } from './formats'

const HOW: Record<How, [string, string]> = { edit: ['Editable', 'bg-good-tint text-good'], picture: ['As a picture', 'bg-brand-tint text-brand-deep'], media: ['Plays and can be cut', 'bg-brand-tint text-brand-deep'], font: ['Ready to use', 'bg-good-tint text-good'], no: ['Save it differently first', 'bg-warn-tint text-warn'] }

/** What CANVIO opens, what it does with it, and what to do with the rest. */
export function Supported() {
  const [q, setQ] = useState(''), t = q.trim().toLowerCase().replace(/^\./, ''), hits = FORMATS.filter((f) => !t || f.name.toLowerCase().includes(t) || f.ext.some((e) => e.startsWith(t)))
  return (
    <>
      <label className="relative mb-5 block w-full sm:w-64"><span className="sr-only">Search kinds of files</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search, such as psd" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {!hits.length && <p className="py-10 text-center text-[13px] text-soft">CANVIO does not know this kind of file. If its program can save as PDF, SVG or PNG, import that.</p>}
      <div className="gap-5 lg:columns-2">{(Object.keys(GROUPS) as Group[]).filter((g) => hits.some((f) => f.group === g)).map((g) => (
        <section key={g} className="mb-5 break-inside-avoid rounded-xl border border-line bg-card p-4"><h2 className="mb-1 text-sm font-semibold">{GROUPS[g]}</h2>
          <ul className="divide-y divide-line">{hits.filter((f) => f.group === g).map((f) => (
            <li key={f.id} className="py-2.5"><p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]"><span className="font-medium">{f.name}</span><span className="text-xs text-soft">{f.ext.map((e) => `.${e}`).join(' ')}</span><span className={cx('ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium', HOW[f.how][1])}>{HOW[f.how][0]}</span></p>
              <p className="mt-0.5 text-xs text-soft">{f.instead ?? f.note}</p></li>))}
          </ul>
        </section>))}
      </div>
    </>
  )
}
