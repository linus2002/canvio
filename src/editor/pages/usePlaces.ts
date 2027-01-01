import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useEditor } from '@/stores/editor'
import { layOut, seenPage, type Room, type Slot } from './layout'

export interface Places { slots: Slot[]; x: number; y: number; zoom: number; room: Room; pageId: string }

/** Where all pages are on screen right now. Changes with every bit of scrolling, so only small layers use it. */
export function usePlaces(): Places {
  const { pages, base, view, pageId, rulers } = useEditor(useShallow((s) => ({ pages: s.pages, base: s.base, view: s.view, pageId: s.pageId, rulers: s.rulers })))
  const slots = useMemo(() => layOut(pages, base, view.zoom), [pages, base, view.zoom])
  const own = slots.find((s) => s.id === pageId)
  return { slots, x: view.x - (own?.left ?? 0), y: view.y - (own?.top ?? 0), zoom: view.zoom, room: { w: view.w, h: view.h, inset: rulers ? 22 : 0 }, pageId }
}

/** The page the reader is looking at. It follows the scrolling at once, before that page becomes the live one. */
export function useSeen(): string {
  const { pages, base, pageId, board } = useEditor(useShallow((s) => ({ pages: s.pages, base: s.base, pageId: s.pageId, board: s.kind === 'whiteboard' })))
  return useEditor((s) => {
    if (board || pages.length < 2 || !s.view.h) return pageId
    const slots = layOut(pages, base, s.view.zoom), own = slots.find((x) => x.id === pageId)
    return own ? seenPage(slots, s.view.y - own.top, { w: s.view.w, h: s.view.h, inset: s.rulers ? 22 : 0 }, pageId) : pageId
  })
}
