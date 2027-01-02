/* Every kind of file people bring, and what CANVIO honestly does with it. The list on screen, the checks and the tests all read this one. */

export type Group = 'pictures' | 'design' | 'documents' | 'slides' | 'sheets' | 'video' | 'audio' | 'fonts'
/** `edit`: its parts can be changed. `picture`: comes in as a flat picture. `media`: plays and can be cut. `no`: cannot be opened. */
export type How = 'edit' | 'picture' | 'media' | 'font' | 'no'
/** What can be made of a file. */
export type Choice = 'project' | 'flat' | 'background' | 'document' | 'sheet' | 'video' | 'pages' | 'library'
export interface Format { id: string; name: string; ext: string[]; group: Group; how: How; /** What comes across, and what does not. */ note: string; /** What to do instead, for a kind that cannot be opened. */ instead?: string; choices: Choice[] }

export const GROUPS: Record<Group, string> = { pictures: 'Pictures', design: 'Design files', documents: 'Documents', slides: 'Presentations', sheets: 'Spreadsheets', video: 'Video', audio: 'Sound', fonts: 'Fonts' }

const pic = (id: string, name: string, ext: string[], note: string): Format => ({ id, name, ext, group: 'pictures', how: 'picture', note, choices: ['library', 'project', 'background'] })
const no = (id: string, name: string, ext: string[], group: Group, instead: string): Format => ({ id, name, ext, group, how: 'no', note: 'Cannot be opened here.', instead, choices: [] })
const film = (id: string, name: string, ext: string[], note: string): Format => ({ id, name, ext, group: 'video', how: 'media', note, choices: ['library', 'video'] })
const sound = (id: string, name: string, ext: string[], note: string): Format => ({ id, name, ext, group: 'audio', how: 'media', note, choices: ['library', 'video'] })
const words = (id: string, name: string, ext: string[], note: string): Format => ({ id, name, ext, group: 'documents', how: 'edit', note, choices: ['document'] })
const font = (id: string, name: string, ext: string): Format => ({ id, name, ext: [ext], group: 'fonts', how: 'font', note: 'Is added to your fonts, for every editor.', choices: ['library'] })

export const FORMATS: Format[] = [
  { id: 'canvio', name: 'CANVIO project', ext: ['canvio'], group: 'design', how: 'edit', note: 'A project somebody saved or shared as a file. Everything in it can be edited.', choices: ['project'] },
  pic('png', 'PNG', ['png'], 'Kept as it is, with its transparency.'),
  pic('jpg', 'JPG', ['jpg', 'jpeg', 'jfif'], 'Kept as it is.'),
  pic('webp', 'WebP', ['webp'], 'Kept as it is, with its transparency.'),
  pic('gif', 'GIF', ['gif'], 'Kept as it is, and keeps moving.'),
  pic('bmp', 'BMP', ['bmp', 'dib'], 'Becomes a PNG of the same quality.'),
  pic('tiff', 'TIFF', ['tif', 'tiff'], 'Becomes a PNG, or a JPG when it is very large. The first page is used.'),
  pic('ico', 'Icon', ['ico'], 'The largest size in the file becomes a PNG.'),
  pic('heic', 'HEIC', ['heic', 'heif', 'hif'], 'Photos from a phone. Becomes a JPG in high quality.'),
  { id: 'svg', name: 'SVG', ext: ['svg'], group: 'design', how: 'picture', note: 'Kept as a sharp drawing whose colours can be changed. Programs and links to other sites are taken out.', choices: ['library', 'project', 'background'] },
  { id: 'pdf', name: 'PDF', ext: ['pdf'], group: 'design', how: 'picture', note: 'Each page becomes a picture that fills a page.', choices: ['flat', 'pages', 'library'] },
  no('eps', 'EPS', ['eps', 'ps'], 'design', 'Open it in Illustrator, Affinity or Inkscape and save it as PDF or SVG.'),
  no('ai', 'Illustrator', ['ai'], 'design', 'In Illustrator, choose File, Save As and pick PDF or SVG.'),
  no('psd', 'Photoshop', ['psd', 'psb'], 'design', 'In Photoshop, export it as PNG, which keeps transparency.'),
  no('sketch', 'Sketch', ['sketch'], 'design', 'In Sketch, export the artboards as SVG or PDF.'),
  no('fig', 'Figma', ['fig'], 'design', 'In Figma, select the frames and export them as SVG or PDF.'),
  no('xd', 'Adobe XD', ['xd'], 'design', 'In XD, export the artboards as SVG or PDF.'),
  no('indd', 'InDesign', ['indd', 'idml'], 'design', 'In InDesign, export it as PDF.'),
  no('cdr', 'CorelDRAW', ['cdr'], 'design', 'In CorelDRAW, export it as SVG or PDF.'),
  { ...words('docx', 'Word', ['docx'], 'Headings, text, lists, tables, links and pictures can be edited. Columns, text boxes and comments do not come across.'), choices: ['document', 'library'] },
  words('odt', 'OpenDocument text', ['odt'], 'From LibreOffice or Google Docs. Headings, text, lists, tables, links and pictures can be edited.'),
  words('rtf', 'Rich text', ['rtf'], 'Text, bold, italic, underline, colours, sizes, alignment and pictures can be edited. Headers and footers do not come across.'),
  words('txt', 'Plain text', ['txt', 'text', 'log'], 'Every line can be edited.'),
  words('md', 'Markdown', ['md', 'markdown'], 'Headings, lists, tables, links and emphasis become real formatting.'),
  words('html', 'Web page', ['html', 'htm'], 'The text and the pictures inside the file. Nothing is loaded from other websites.'),
  no('doc', 'Word 97 to 2003', ['doc'], 'documents', 'Open it in Word, LibreOffice or Google Docs and save it as DOCX.'),
  no('pages', 'Apple Pages', ['pages'], 'documents', 'In Pages, choose File, Export To, Word.'),
  { id: 'pptx', name: 'PowerPoint', ext: ['pptx'], group: 'slides', how: 'edit', note: 'Text, pictures, plain shapes, backgrounds and notes can be edited.', choices: ['project', 'flat', 'library'] },
  no('ppt', 'PowerPoint 97 to 2003', ['ppt'], 'slides', 'Open it in PowerPoint, LibreOffice or Google Slides and save it as PPTX.'),
  no('key', 'Apple Keynote', ['key'], 'slides', 'In Keynote, choose File, Export To, PowerPoint.'),
  no('odp', 'OpenDocument slides', ['odp'], 'slides', 'Open it in LibreOffice or Google Slides and save it as PPTX.'),
  { id: 'xlsx', name: 'Excel', ext: ['xlsx', 'xlsm'], group: 'sheets', how: 'edit', note: 'Cells, formulas, formatting and charts can be edited in Sheets. Macros are never run.', choices: ['sheet'] },
  { id: 'csv', name: 'CSV', ext: ['csv', 'tsv'], group: 'sheets', how: 'edit', note: 'Every cell can be edited in Sheets.', choices: ['sheet'] },
  no('xls', 'Excel 97 to 2003', ['xls'], 'sheets', 'Open it in Excel, LibreOffice or Google Sheets and save it as XLSX.'),
  no('ods', 'OpenDocument sheet', ['ods'], 'sheets', 'Open it in LibreOffice or Google Sheets and save it as XLSX.'),
  film('mp4', 'MP4', ['mp4'], 'Kept as it is, when the browser can play what is inside.'),
  film('webm', 'WebM', ['webm'], 'Kept as it is.'),
  film('mov', 'MOV', ['mov', 'm4v'], 'Is put into an MP4, without losing quality where possible.'),
  film('mkv', 'MKV', ['mkv'], 'Is put into an MP4 or WebM, when the browser can play what is inside.'),
  film('ts', 'TS', ['ts'], 'Is put into an MP4.'),
  no('avi', 'AVI, WMV, FLV, MPG', ['avi', 'wmv', 'flv', 'mpg', 'mpeg', 'vob', '3gp', 'mts', 'm2ts'], 'video', 'Turn it into an MP4 first, for example with the free program HandBrake.'),
  sound('mp3', 'MP3', ['mp3'], 'Kept as it is.'),
  sound('wav', 'WAV', ['wav'], 'Kept as it is.'),
  sound('m4a', 'M4A', ['m4a'], 'Kept as it is.'),
  sound('aac', 'AAC', ['aac'], 'Is put into an M4A.'),
  sound('ogg', 'OGG and Opus', ['ogg', 'oga', 'opus'], 'Is put into a file every browser can play.'),
  sound('flac', 'FLAC', ['flac'], 'Is put into a file every browser can play.'),
  no('wma', 'WMA', ['wma', 'aiff', 'aif', 'amr'], 'audio', 'Turn it into an MP3 or WAV first, for example with the free program Audacity.'),
  font('ttf', 'TrueType', 'ttf'), font('otf', 'OpenType', 'otf'), font('woff', 'WOFF', 'woff'), font('woff2', 'WOFF2', 'woff2'),
]
const BY_ID = new Map(FORMATS.map((f) => [f.id, f])), BY_EXT = new Map(FORMATS.flatMap((f) => f.ext.map((e) => [e, f] as const)))
export const format = (id: string): Format | undefined => BY_ID.get(id)
export const endingOf = (name: string): string => /\.([^./\\]+)$/.exec(name)?.[1].toLowerCase() ?? ''
export const byName = (name: string): Format | undefined => BY_EXT.get(endingOf(name))
/** For the file window of the system. Kinds that cannot be opened are in it too, so people hear what to do instead. */
export const ACCEPT = [...BY_EXT.keys()].map((e) => `.${e}`).join(',')

export const CHOICES: Record<Choice, { name: string; note: string }> = {
  project: { name: 'Editable project', note: 'Opens in the editor, with parts you can change' },
  flat: { name: 'Pages as pictures', note: 'Looks exactly the same. The text on it cannot be changed' },
  background: { name: 'Background of a design', note: 'Fills the page, with room to put things on top' },
  document: { name: 'Editable document', note: 'Opens in the document editor' },
  sheet: { name: 'Spreadsheet', note: 'Opens in Sheets' },
  video: { name: 'Video project', note: 'Opens in Video Studio' },
  pages: { name: 'Separate pictures', note: 'Each page becomes a picture in your library' },
  library: { name: 'File in your library', note: 'Keeps the file as it is, for any project' },
}

/** "1-3, 7" as page numbers, in order and once each. Null when it cannot be read. */
export function pagesOf(text: string, total: number): number[] | null {
  const t = text.trim()
  if (!t) return Array.from({ length: total }, (_, i) => i + 1)
  const out = new Set<number>()
  for (const part of t.split(/[,;\s]+(?=\d)|[,;]/).map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*[-–]\s*(\d+)?)?$/.exec(part)
    if (!m) return null
    const from = Number(m[1]), to = /[-–]/.test(part) ? Number(m[2] ?? total) : from
    if (from < 1 || to < from || from > total) return null
    for (let n = from; n <= Math.min(to, total); n++) out.add(n)
  }
  return out.size ? [...out].sort((a, b) => a - b) : null
}
