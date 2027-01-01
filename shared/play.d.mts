import type { PlayKind, PlaySpec } from '../src/types/play'
export const KINDS: PlayKind[]
export const PLAY_DEFAULTS: PlaySpec
export function cleanPlay(v: unknown): PlaySpec | null
