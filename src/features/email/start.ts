import type { NavigateFunction } from 'react-router'
import { designPath } from '@/features/projects/actions'
import { createDesign, loadContent, logActivity, saveContent, settleDraft, useLibrary } from '@/stores/library'
import { useProfile } from '@/stores/profile'
import { toast, useUi } from '@/stores/ui'
import type { Asset, DesignMeta, EmailDoc } from '@/types'
import { errorMessage } from '@/utils'
import { block, box, cleanEmail, emptyEmail } from './model'
import { picOf, settleArt } from './pictures'
import { emailTemplate } from './templates'

/* Making emails, and adding to ones that are not open. */

const make = async (title: string, doc: EmailDoc, extra: Partial<DesignMeta> = {}): Promise<DesignMeta | undefined> =>
  createDesign({ title, categoryId: 'email', kind: 'email', width: doc.style.width, height: Math.round(doc.style.width * 1.25), email: doc, extra })

/** A blank email, or one from a template with its own copies of the pictures. */
export async function startEmail(go: NavigateFunction, templateId?: string): Promise<void> {
  try {
    const t = templateId ? emailTemplate(templateId) : undefined
    const made = t ? await make(t.name, await settleArt(t.make()), { templateId: t.id }) : await make('Untitled email', emptyEmail())
    useUi.getState().setCreateOpen(false)
    if (!made) return
    if (t) useProfile.getState().countUse(t.id)
    void go(designPath(made))
  } catch (e) { toast(errorMessage(e), 'error') }
}

const imageBlock = (a: Asset) => block('image', { pic: picOf(a), width: 100, align: 'center', href: '', box: box(12) })
export async function emailFromPictures(title: string, assets: Asset[]): Promise<DesignMeta | undefined> {
  const good = assets.filter((a) => a.type === 'image' || a.type === 'svg' || a.type === 'gif')
  if (!good.length) throw new Error('Pick pictures to start an email')
  return make(title, emptyEmail({ blocks: good.slice(0, 40).map(imageBlock) }))
}

/** Adds pictures to the end of a saved email, before its footer. */
export async function appendToEmail(id: string, assets: Asset[]): Promise<void> {
  await settleDraft(id)
  const d = useLibrary.getState().designs.find((x) => x.id === id), c = await loadContent(id)
  if (!d || !c?.email) throw new Error('This email could not be opened')
  const doc = cleanEmail(c.email), last = doc.blocks.at(-1), cut = last && ((last.type === 'columns' && last.name === 'Footer') || last.type === 'unsubscribe' || last.type === 'contact') ? doc.blocks.length - 1 : doc.blocks.length
  const email = { ...doc, blocks: [...doc.blocks.slice(0, cut), ...assets.map(imageBlock), ...doc.blocks.slice(cut)] }
  const thumbnail = await (await import('./cover')).emailCover(email).catch(() => undefined), facts = { title: d.title, width: d.width, height: d.height, pageCount: 1, ...(thumbnail ? { thumbnail } : {}) }
  await saveContent(id, { pages: [], email }, facts)
  if (d.online) await (await import('@/features/online/whole')).pushWhole(id, { email }, facts)
  void logActivity(d, 'Edited')
}
