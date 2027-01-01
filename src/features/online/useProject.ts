import { useEffect, useRef, useState } from 'react'
import * as Y from 'yjs'
import { readMeta, readPages } from '@shared/pages.mjs'
import { isSheetDoc } from '@shared/sheets.mjs'
import { api } from '@/services/workspace/api'
import type { Peer } from '@/stores/editor'
import { loadContent } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { DesignContent, DocumentDoc, EmailDoc, OnlineLevel, PageDoc, PlaySpec, PrintSpec, ProjectKind, PublicUser, VideoDoc, WorkbookDoc } from '@/types'
import { debounce } from '@/utils'
import { setLevel } from './live'
import { dropCopy, find, getFiles, isLiveKind, revs } from './projects'
import { openRoom, type At, type Person, type Room } from './room'
import { sendWaiting, useWhole } from './whole'

/** What a viewer needs to know about a project. Guests do not have it in their library. */
export interface Shown { id: string; title: string; kind: ProjectKind; width: number; height: number; level: OnlineLevel; owner: PublicUser | null }
export interface Seen {
  content: { pages: PageDoc[]; video?: VideoDoc; document?: DocumentDoc; /** Whole, or the shared document itself, which goes on changing. */ sheet?: WorkbookDoc | Y.Doc; email?: EmailDoc; print?: PrintSpec; play?: PlaySpec; title: string; width: number; height: number } | null
  peers: Peer[]
  link: 'joining' | 'live' | 'offline'
  /** Documents and videos only. */
  turn: { holder: Person | null; yours: boolean } | null
  gone: boolean
  /** Goes up when files arrived that pages may have been drawn without. */
  files: number
  at: (a: At) => void
}

/** Follows a project as others change it. With `edit`, it also asks for the turn to edit. */
export function useProject(p: Shown, edit: boolean): Seen {
  const [seen, setSeen] = useState<Omit<Seen, 'at'>>({ content: null, peers: [], link: 'joining', turn: null, gone: false, files: 0 })
  const room = useRef<Room | null>(null), about = useRef(p)
  about.current = p
  const { id, kind } = p
  useEffect(() => {
    let left = false
    const put = (patch: Partial<Seen>) => { if (!left) setSeen((s) => ({ ...s, ...patch })) }
    setSeen({ content: null, peers: [], link: 'joining', turn: null, gone: false, files: 0 })
    const live = isLiveKind(kind), doc = new Y.Doc(), size = () => { const { title, width, height } = find(id) ?? about.current; return { title, width, height } }
    let pages: PageDoc[] = []
    const files = async () => { const n = await getFiles(id).catch(() => []); if (n.length && !left) setSeen((s) => ({ ...s, files: s.files + 1 })) }
    const show = () => { if (kind === 'sheet') { if (isSheetDoc(doc)) put({ content: { ...readMeta(doc), pages: [], sheet: doc } }); return } pages = readPages(doc, pages); if (pages.length) put({ content: { ...readMeta(doc), pages } }) }
    const showSoon = debounce(show, 40)
    /** Read whole: documents and videos always, the rest only when the connection does not come about. */
    const read = async () => {
      const c = find(id) ? await loadContent(id) : (await api<{ content: DesignContent }>('GET', `/projects/${id}/content`)).content
      if (!find(id)) await files()
      if (c) put({ content: { ...size(), pages: c.pages ?? [], video: c.video, document: c.document, sheet: c.sheet, email: c.email, print: c.print, play: c.play } })
    }
    /** Work from a time without connection goes out first. If someone else has the turn by now, it is kept beside theirs. */
    const waiting = async (yours: boolean) => { if (edit) await sendWaiting(id).catch(() => undefined); if (!yours) readSoon() }
    const readSoon = debounce(() => void read().catch(() => undefined), 60)
    const r = (room.current = openRoom(id, {
      binary(what, data) { if (what === 'ask') r.ask(Y.encodeStateVector(doc)); else { Y.applyUpdate(doc, data); showSoon() } },
      message(m) {
        if (m.type === 'synced') { showSoon.cancel(); void files().then(show); put({ link: 'live' }) }
        else if (m.type === 'level') { setLevel(id, m.level); if (!live) { put({ link: 'live' }); if (!edit) readSoon() } }
        else if (m.type === 'assets') void files()
        else if (m.type === 'turn') { put({ turn: { holder: m.holder, yours: m.yours } }); void waiting(m.yours) }
        else if (m.type === 'content') { if ((revs.get(id) ?? -1) < m.rev) { if (edit && m.by === null) useWhole.setState((s) => ({ fresh: s.fresh + 1 })); readSoon() } }
        else if (m.type === 'removed') { put({ gone: true }); if (find(id)) { toast('You no longer have access to this project'); void dropCopy(id) } }
      },
      people: (peers) => put({ peers }),
      state(open) { if (!open) { put({ link: 'offline', turn: null }); if (!edit && find(id)) setSeen((s) => { if (!s.content) readSoon(); return s }) } },
    }))
    if (edit) r.wantTurn(true)
    r.start()
    return () => { left = true; showSoon.cancel(); readSoon.cancel(); r.close(); doc.destroy(); room.current = null }
  }, [id, kind, edit])
  const [at] = useState(() => { let wait: ReturnType<typeof setTimeout> | undefined, last: At; return (a: At) => { last = a; wait ??= setTimeout(() => { wait = undefined; room.current?.at(last) }, 50) } })
  return { ...seen, at }
}
