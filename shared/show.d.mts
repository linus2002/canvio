import type { BlockSpec, Interaction, QuestionBlock } from '../src/types/play'
import type { Answer, Show } from './player.mjs'

export const TRIGGERS: string[]
export const DEEDS: string[]
export const QUESTIONS: string[]
export const WATCHED: { id: string; name: string }[]
export interface Film {
  video: string; poster?: string; w: number; h: number; seconds: number; /** The moment the poster was taken at. */ still: number; about: string; download: boolean
  words: { start: number; end: number; text: string }[]; /** Chapters. */ parts: { at: number; name: string }[]
}
export function cleanAct(a: unknown): Interaction | null
export function cleanBlock(b: unknown): BlockSpec | null
export function cleanShow(v: unknown): Show | null
export function blocksOf(show: Show): Map<string, BlockSpec>
export function filesOf(show: Show): Set<string>
export function isBlind(b: BlockSpec): boolean
export function nameSides(show: Show, name: (pair: string) => string, chance?: () => number): Show
export function withoutAnswers(show: Show, chance?: () => number): Show
export function cleanAnswer(b: QuestionBlock, v: unknown): Answer | undefined
