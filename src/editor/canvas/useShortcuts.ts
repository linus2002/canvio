import { useEffect } from 'react'
import { useEditor } from '@/stores/editor'
import { uploadFiles } from '@/stores/uploads'
import { isControl, isTyping } from '@/utils'
import { addText, insert } from '@/editor/elements/insert'
import { editorOrNull } from './EditorController'
import { placeAssets } from './placeAssets'

export const SHORTCUTS: [string, string][] = [
  ['Undo', 'Ctrl Z'], ['Redo', 'Ctrl Y'], ['Copy, cut, paste', 'Ctrl C, X, V'], ['Duplicate', 'Ctrl D'], ['Select all', 'Ctrl A'], ['Group', 'Ctrl G'], ['Ungroup', 'Ctrl Shift G'],
  ['Lock or unlock', 'Ctrl L'], ['Bring forward, send backward', '] and ['], ['Bring to front, send to back', 'Ctrl ] and ['], ['Move by 1 or 10', 'Arrows, Shift arrows'], ['Delete', 'Delete'], ['Bold, italic, underline', 'Ctrl B, I, U'],
  ['Add text', 'T'], ['Add rectangle', 'R'], ['Add circle', 'C'], ['Add line', 'L'], ['Sticky note, connector (whiteboard)', 'N, K'], ['Add a branch, or one beside it (whiteboard)', 'Tab, Enter'], ['Pan', 'Space and drag'], ['Zoom', 'Ctrl scroll, Ctrl + and -'], ['Fit to screen', 'Ctrl 0'], ['Zoom to selection', 'Shift 2'], ['Full screen', 'F'], ['Place without snapping', 'Hold Ctrl while dragging'],
  ['Previous or next page', 'Page Up, Page Down'], ['First or last page', 'Home, End'], ['All pages', 'G'], ['Play or pause the animation', 'P'], ['Present', 'Ctrl Alt P'], ['Download', 'Ctrl Shift E'], ['This list', '?'],
]

export function useShortcuts(): void {
  useEffect(() => {
    const blocked = () => { const s = useEditor.getState(); return !!s.dialog || s.presenting || !!document.querySelector('dialog[open]') }

    const key = (e: KeyboardEvent) => {
      const ed = editorOrNull()
      const mod = e.ctrlKey || e.metaKey
      if (!ed || (isTyping(e.target) && !(mod && isControl(e.target))) || blocked()) return
      const s = useEditor.getState()
      const k = e.key.toLowerCase()
      const run = (fn: () => unknown) => { e.preventDefault(); void fn() }
      const flipPage = (d: number) => { const next = s.pages[s.pages.findIndex((p) => p.id === s.pageId) + d]; if (next) void ed.goToPage(next.id) }
      // The overview has keys of its own; only undoing and redoing reach the design from there.
      if (s.overview && !(mod && (k === 'z' || k === 'y')) && !(k === 'g' && !mod)) return

      if (mod) {
        if (e.altKey && k === 'p') return run(() => useEditor.setState({ presenting: true }))
        if (e.shiftKey && k === 'e') return run(() => useEditor.setState({ dialog: 'export' }))
        if (k === 'z') return run(() => (e.shiftKey ? ed.redo() : ed.undo()))
        if (k === 'y') return run(() => ed.redo())
        if (k === 'a') return run(() => ed.selectAll())
        if (k === 'd') return run(() => ed.duplicate())
        if (k === 'g') return run(() => (e.shiftKey ? ed.ungroup() : ed.group()))
        if (k === 'l') return run(() => ed.toggleLock())
        if (k === 's') return run(() => ed.flush())
        if (k === ']') return run(() => ed.arrange('front'))
        if (k === '[') return run(() => ed.arrange('back'))
        if (k === '0') return run(() => ed.fit())
        if (k === '=' || k === '+') return run(() => ed.zoomTo(s.view.zoom * 1.2))
        if (k === '-') return run(() => ed.zoomTo(s.view.zoom / 1.2))
        const t = s.selection?.text
        if (t && k === 'b') return run(() => ed.setText({ fontWeight: t.fontWeight >= 600 ? 400 : 700 }))
        if (t && k === 'i') return run(() => ed.setText({ italic: !t.italic }))
        if (t && k === 'u') return run(() => ed.setText({ underline: !t.underline }))
        return
      }
      if (s.selection?.card && s.selection.ids.length === 1 && !e.shiftKey && (e.key === 'Tab' || e.key === 'Enter')) return run(() => ed.branch(e.key === 'Tab' ? 'child' : 'sibling'))
      const step = e.shiftKey ? 10 : 1
      switch (e.key) {
        case ' ': return run(() => ed.holdSpace(true))
        case 'Delete': case 'Backspace': return run(() => ed.remove())
        case 'Escape': return run(() => { ed.setTool('select'); ed.deselect(); useEditor.setState({ menuAt: null }) })
        case 'ArrowLeft': return run(() => (s.selection ? ed.nudge(-step, 0) : flipPage(-1)))
        case 'ArrowRight': return run(() => (s.selection ? ed.nudge(step, 0) : flipPage(1)))
        case 'ArrowUp': return run(() => (s.selection || s.kind === 'whiteboard' ? ed.nudge(0, -step) : ed.pan(0, 80)))
        case 'ArrowDown': return run(() => (s.selection || s.kind === 'whiteboard' ? ed.nudge(0, step) : ed.pan(0, -80)))
        case 'PageUp': return run(() => flipPage(-1))
        case 'PageDown': return run(() => flipPage(1))
        case 'Home': return run(() => ed.goToPage(s.pages[0].id))
        case 'End': return run(() => ed.goToPage(s.pages[s.pages.length - 1].id))
        case ']': return run(() => ed.arrange('forward'))
        case '[': return run(() => ed.arrange('backward'))
        case '?': return run(() => useEditor.setState({ dialog: 'shortcuts' }))
      }
      if (e.repeat || e.altKey) return
      if (e.shiftKey && e.code === 'Digit2') return run(() => ed.zoomToSelection())
      if (k === 'g' && s.kind !== 'whiteboard') run(() => { ed.finishEdits(); useEditor.setState({ overview: !s.overview }) })
      if (k === 'f') run(() => ed.toggleFullscreen())
      if (k === 't') run(() => addText('body'))
      if (k === 'r') run(() => insert({ type: 'shape', id: 'square' }))
      if (k === 'c') run(() => insert({ type: 'shape', id: 'circle' }))
      if (k === 'l') run(() => insert({ type: 'line', index: 0 }))
      if (k === 'n' && s.kind === 'whiteboard') run(() => insert({ type: 'card', kind: 'note' }))
      if (k === 'k' && s.kind === 'whiteboard') run(() => ed.setTool('connector'))
      if (k === 'p' && s.kind !== 'whiteboard') run(() => ed.motion.toggle())
    }

    const copy = (e: ClipboardEvent) => {
      const ed = editorOrNull()
      if (!ed || (isTyping(e.target) && !isControl(e.target)) || blocked()) return
      const data = ed.copy()
      if (!data) return
      e.clipboardData?.setData('text/plain', data)
      e.preventDefault()
      if (e.type === 'cut') ed.remove()
    }

    const paste = (e: ClipboardEvent) => {
      const ed = editorOrNull()
      if (!ed || (isTyping(e.target) && !isControl(e.target)) || blocked()) return
      e.preventDefault()
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) return void uploadFiles(files.map((f) => (f.name === 'image.png' ? new File([f], 'Pasted image.png', { type: f.type }) : f))).then((a) => placeAssets(a))
      const text = e.clipboardData?.getData('text/plain')
      void ed.paste(text).then((done) => { if (!done && text?.trim()) void addText('body', undefined, text.trim().slice(0, 5000)) })
    }

    addEventListener('keydown', key)
    document.addEventListener('copy', copy)
    document.addEventListener('cut', copy)
    document.addEventListener('paste', paste)
    return () => {
      removeEventListener('keydown', key)
      document.removeEventListener('copy', copy)
      document.removeEventListener('cut', copy)
      document.removeEventListener('paste', paste)
    }
  }, [])
}
