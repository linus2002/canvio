import { Editor, Extension } from '@tiptap/core'
import { BackgroundColor, Color, FontFamily, TextStyle } from '@tiptap/extension-text-style'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { StarterKit } from '@tiptap/starter-kit'
import type { EmailBlock, EmailDoc, RichNode } from '@/types'
import { gapOf, stack, typeOf } from './html'
import { cleanHref, TAG } from './merge'
import { cleanRich } from './rich'

/* Typing inside a block. Only what an email can hold is allowed, also when text is pasted from elsewhere. */

declare module '@tiptap/core' { interface Commands<ReturnType> { mailText: { setPixels: (size: number | null) => ReturnType } } }

const Pixels = Extension.create({
  name: 'pixels',
  addGlobalAttributes: () => [{ types: ['textStyle'], attributes: { fontSize: { default: null, parseHTML: (el) => { const n = parseFloat(el.style.fontSize); return /px$/.test(el.style.fontSize) && n >= 8 && n <= 96 ? Math.round(n) : null }, renderHTML: (a) => (a.fontSize ? { style: `font-size:${Number(a.fontSize)}px` } : {}) } } }],
  addCommands: () => ({ setPixels: (size) => ({ chain }) => chain().setMark('textStyle', { fontSize: size }).removeEmptyTextStyle().run() }),
})
/** Shows fields such as {{first_name}} as one thing. */
const Fields = Extension.create({
  name: 'mailFields',
  addProseMirrorPlugins: () => [new Plugin({ props: { decorations: (state) => {
    const found: Decoration[] = []
    state.doc.descendants((n, pos) => { if (n.isText) for (const m of n.text!.matchAll(TAG)) found.push(Decoration.inline(pos + m.index, pos + m.index + m[0].length, { class: 'mail-tag' })) })
    return DecorationSet.create(state.doc, found)
  } } })],
})
/** A heading is one line of text; Enter starts a new line in it. */
const OneBlock = Extension.create({ name: 'oneBlock', addKeyboardShortcuts() { return { Enter: () => this.editor.commands.setHardBreak() } } })

const hex = (c: unknown): string | undefined => {
  if (typeof c !== 'string') return undefined
  if (/^#[0-9a-f]{6}$/i.test(c)) return c
  const m = /^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(c)
  return m ? `#${m.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}` : undefined
}
/** What the text editor holds, as the email keeps it. */
export const toRich = (json: unknown): RichNode => cleanRich(JSON.parse(JSON.stringify(json), (k, v) => (k === 'color' || k === 'backgroundColor' ? hex(v) ?? null : v) as unknown))

type TextBlock = Extract<EmailBlock, { type: 'heading' | 'text' }>
export function textEditor(host: HTMLElement, b: TextBlock, onText: (t: RichNode) => void, label: string): Editor {
  const plainHeading = b.type === 'heading'
  const editor = new Editor({
    element: host,
    extensions: [
      StarterKit.configure({ undoRedo: false, code: false, codeBlock: false, horizontalRule: false, dropcursor: false, gapcursor: false, trailingNode: false, heading: plainHeading ? false : { levels: [2, 3] }, ...(plainHeading ? { blockquote: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false } as const : {}), link: { openOnClick: false, autolink: false, linkOnPaste: true, isAllowedUri: (u) => !!cleanHref(u) } }),
      TextStyle, Color, BackgroundColor, FontFamily, Pixels, Fields, ...(plainHeading ? [OneBlock] : []),
    ],
    content: b.text,
    editorProps: { attributes: { class: 'mail-typing', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, spellcheck: 'true' } },
  })
  editor.on('update', () => onText(toRich(editor.getJSON())))
  return editor
}

/** The looks the HTML writer puts on every element, as rules for the text being typed. */
export function typingCss(doc: EmailDoc, b: TextBlock): string {
  const s = doc.style, t = typeOf(s, b.look, b.type === 'heading' ? b.level : undefined), gap = gapOf(t), at = '.mail-typing'
  const h = (k: 2 | 3) => { const x = typeOf(s, {}, k); return `${at} h${k}{margin:0 0 ${Math.round(gap * 0.6)}px;font-family:${stack(x.font)};font-size:${x.size}px;font-weight:${x.weight};line-height:${x.line};color:${x.color}}` }
  return `${at}{outline:none;white-space:pre-wrap;min-height:1em}${at} p{margin:0 0 ${b.type === 'heading' ? 0 : gap}px}${h(2)}${h(3)}${at} ul,${at} ol{margin:0 0 ${gap}px;padding:0 0 0 ${Math.round(t.size * 1.5)}px;text-align:left}${at} ul{list-style:disc}${at} ol{list-style:decimal}${at} li{margin:0 0 ${Math.round(t.size * 0.35)}px}${at} li p{margin:0}${at} blockquote{margin:0 0 ${gap}px;padding:2px 0 2px 16px;border-left:3px solid ${s.link}}${at} blockquote p:last-child{margin:0}${at}>:last-child,${at} li:last-child{margin-bottom:0}${at} a{color:${s.link};text-decoration:underline}${at} strong{font-weight:bold}`
}
