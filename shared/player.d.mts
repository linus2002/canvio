import type { Film } from './show.mjs'
import type { BlockSpec, Interaction, PlaySpec, PopupSpec, QuestionBlock } from '../src/types/play'

/** Evenly spaced moments of a movement: across, down, size, turn, and how solid it is. */
export interface ShowMove { ms: number; wait?: number; f: [number, number, number, number, number][] }
export interface ShowLayer {
  id: string; name: string; x: number; y: number; w: number; h: number
  /** The middle that it turns and grows around. */
  cx: number; cy: number
  /** How its picture mixes with what is under it. */
  blend?: string
  pic?: string; alt: string; hidden?: boolean; act?: Interaction[]; in?: ShowMove; out?: ShowMove; loop?: ShowMove
  block?: BlockSpec & { still?: string }
}
export interface ShowPage {
  id: string; name: string; w: number; h: number; color: string; back?: string; alt: string
  transition: string; seconds: number; stay: number; hidden?: boolean; section?: string; popup?: PopupSpec; layers: ShowLayer[]
}
/** A project ready to be played. Pictures and sounds are named by a key and travel apart from it. */
export interface Show { v: 1; title: string; play: PlaySpec; pages: ShowPage[]; /** A video, instead of pages. */ film?: Film }
export interface PlayOptions { files?: Record<string, string>; on?: (kind: string, data: Record<string, unknown>) => void; start?: string; wide?: boolean; bar?: boolean
  /** Where answers and progress are kept for the next visit. */
  keep?: { read(): unknown; write(v: unknown): void }
  /** Sends the answers. Without it they stay with the person, and `note` says so. */
  send?: (answers: Sent) => Promise<unknown>
  note?: string
  /** Answers are kept by whoever published this, on these terms. Null when they are only marked. */
  collect?: { notice: string; line: string; agree: boolean } | null
  closed?: boolean
  /** Sends a file that belongs to an answer, and returns its name for the answer. */
  upload?: ((question: string, file: File) => Promise<{ id: string; name: string }>) | null }
export interface Sent { answers: Record<string, Answer>; points: number; of: number; pass: boolean | null; timed: boolean; seen: string[]; agree?: boolean }
export type Answer = string | string[] | Record<string, string> | { id: string; name: string; size?: number }[]
export interface Grade { right: boolean; points: number; of: number }
export interface PlayHandle { go(id: string): void; state(): { page?: string; at: number; of: number; over: string | null; shown: string[]; answered: number; result: { points: number; of: number; pass: boolean | null; timed: boolean; sent: string | null } | null }; destroy(): void }
export const STYLE: string
export function gapText(text: unknown): { parts: string[]; gaps: string[][] }
export function filled(b: QuestionBlock, v: unknown): boolean
export function oddity(b: QuestionBlock, v: unknown): string | null
export function canGrade(b: BlockSpec): boolean
export function grade(b: QuestionBlock, v: unknown): Grade
export function isAsked(b: BlockSpec, blocks: Map<string, BlockSpec>, answers: Map<string, unknown>): boolean
export function tally(blocks: Map<string, BlockSpec>, answers: Map<string, unknown>, met?: (id: string) => boolean): { rows: ({ id: string; b: QuestionBlock; v: unknown } & Grade)[]; points: number; of: number; share: number | null }
export function inWords(b: QuestionBlock, v: unknown): string
export function rightWords(b: QuestionBlock): string
export function safeUrl(v: unknown): string | null
export function videoFrame(v: unknown): string | null
export function play(host: HTMLElement, show: Show, opts?: PlayOptions): PlayHandle
