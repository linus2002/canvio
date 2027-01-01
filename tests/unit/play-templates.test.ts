import { describe, expect, it } from 'vitest'
import { canGrade } from '@shared/player.mjs'
import { openEnds, questionsIn } from '@/features/interactive/ask'
import { PLAY_GROUPS, PLAY_TEMPLATES } from '@/features/interactive/templates'
import { ART } from '@/editor/elements/art'
import type { Interaction, PageDoc } from '@/types'

const acts = (p: PageDoc) => p.objects.flatMap((o) => (o.act as Interaction[] | undefined) ?? [])

describe('interactive templates', () => {
  it('has at least one of every kind, each with a name of its own', () => {
    expect(PLAY_GROUPS.filter((g) => !PLAY_TEMPLATES.some((t) => t.group === g))).toEqual([])
    expect(new Set(PLAY_TEMPLATES.map((t) => t.id)).size).toBe(PLAY_TEMPLATES.length)
  })
  it.each(PLAY_TEMPLATES.map((t) => [t.name, t] as const))('%s works from the start', (_n, t) => {
    const pages = t.build()
    expect(openEnds(pages).map((e) => `${e.page.name}: ${e.why}`)).toEqual([])
    const ids = pages.flatMap((p) => [p.id, ...p.objects.map((o) => o.id)])
    expect(new Set(ids).size).toBe(ids.length)
    const known = new Set(ART.map((a) => a.id))
    expect(pages.flatMap((p) => p.objects.filter((o) => o.type === 'Art' && !known.has(String(o.art))).map((o) => o.art))).toEqual([])
    expect(pages.some((p) => acts(p).length || p.objects.some((o) => o.type === 'Block'))).toBe(true)
  })
  it.each(PLAY_TEMPLATES.map((t) => [t.name, t] as const))('%s has no page that nobody can reach', (_n, t) => {
    const pages = t.build(), run = pages.filter((p) => !p.popup && !p.hidden), seen = new Set([run[0].id]), line = [run[0]]
    const add = (p: PageDoc | undefined) => { if (p && !seen.has(p.id)) { seen.add(p.id); line.push(p) } }
    while (line.length) {
      const p = line.shift()!, i = run.indexOf(p)
      if (t.play.nav === 'free' && i >= 0) { add(run[i + 1]); add(run[i - 1]) }
      for (const a of acts(p)) add(a.do === 'next' ? run[i + 1] : a.do === 'section' ? run.find((x) => x.section === a.section) : a.do === 'page' || a.do === 'popup' ? pages.find((x) => x.id === a.page) : undefined)
    }
    expect(pages.filter((p) => !seen.has(p.id)).map((p) => p.name)).toEqual([])
  })
  it('makes new pages every time, and only asks for a pass where points can be had', () => {
    for (const t of PLAY_TEMPLATES) {
      expect(t.build()[0].id).not.toBe(t.build()[0].id)
      if (t.play.pass) expect(questionsIn(t.build()).some((q) => canGrade(q.b)), t.id).toBe(true)
    }
  })
})
