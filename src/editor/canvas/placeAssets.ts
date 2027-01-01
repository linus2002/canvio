import type { Point } from 'fabric'
import { createImageAsset, getAsset } from '@/services/assets'
import { fontFamily } from '@/services/fonts'
import { addAssets } from '@/stores/library'
import { useEditor } from '@/stores/editor'
import { toast } from '@/stores/ui'
import type { Asset } from '@/types'
import { errorMessage } from '@/utils'
import { editor } from './EditorController'

/** Puts library files on the page, each in the way that suits its type. */
export async function placeAssets(list: Asset[], at?: Point): Promise<void> {
  for (const a of list) {
    if (a.type === 'pdf') await importPdf(a)
    else if (a.type === 'pptx') await importSlides(a)
    else if (a.type === 'docx') toast('Word files open in the document editor. Choose Use in a new project in the media library.')
    else if (a.type === 'video') await placeStill(a, at)
    else if (a.type === 'audio') toast('Audio can be used in the video editor')
    else if (a.type === 'font') toast(`${fontFamily(a)} is ready in the font list`, 'success')
    else await editor().addImage(a, at)
  }
}

async function placeStill(a: Asset, at?: Point): Promise<void> {
  const full = await getAsset(a.id)
  if (!full?.poster) return
  const bmp = await createImageBitmap(full.poster)
  const still = await createImageAsset(full.poster, `${a.name} still`, bmp.width, bmp.height, { hidden: true })
  addAssets([still])
  await editor().addImage(still, at)
  toast('Added a still frame. Use the video editor for moving clips.')
}

async function importPdf(a: Asset): Promise<void> {
  toast('Reading the PDF')
  try {
    const { pages, total } = await (await import('@/services/pdf')).pdfToPages(a)
    editor().addPages(pages)
    toast(total > pages.length ? `Added the first ${pages.length} of ${total} pages` : `Added ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} from the PDF`, 'success')
  } catch (e) { toast(errorMessage(e), 'error') }
}

/** Slides are fitted to this design, so a wide deck keeps its proportions on any page. */
async function importSlides(a: Asset): Promise<void> {
  toast('Reading the slides')
  try {
    const [{ slidesToPages }, { fitPages }] = await Promise.all([import('@/features/assets/office'), import('@/features/templates/fit')])
    const { pages, width, height } = await slidesToPages(a), to = useEditor.getState().base
    if (!pages.length) throw new Error(`${a.name} has no slides`)
    editor().addPages(await fitPages(pages, { width, height }, { width: to.width, height: to.height }))
    toast(`Added ${pages.length} ${pages.length === 1 ? 'slide' : 'slides'}`, 'success')
  } catch (e) { toast(errorMessage(e), 'error') }
}
