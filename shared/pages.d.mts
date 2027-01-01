import type * as Y from 'yjs'
import type { PageDoc, PlaySpec, PrintSpec } from '../src/types'

/** `print: null` and `play: null` take those settings away. */
export interface SharedMeta { title: string; width: number; height: number; print?: PrintSpec | null; play?: PlaySpec | null }
export function between(a: string | null, b: string | null): string
export function keepers(keys: (string | undefined)[]): Set<number>
export function editText(text: Y.Text, was: string, next: string): void
export function writePages(doc: Y.Doc, was: PageDoc[], next: PageDoc[], origin?: unknown): void
export function readPages(doc: Y.Doc, old?: PageDoc[]): PageDoc[]
export function readMeta(doc: Y.Doc): SharedMeta & { print?: PrintSpec; play?: PlaySpec }
export function writeMeta(doc: Y.Doc, patch: Partial<SharedMeta>, origin?: unknown): void
export function equal(a: unknown, b: unknown): boolean
export function seed(content: SharedMeta & { pages: PageDoc[] }): Y.Doc
