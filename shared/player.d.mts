import type { BlockSpec, Interaction, PlaySpec, PopupSpec } from '../src/types/play'

/** Evenly spaced moments of a movement: across, down, size, turn, and how solid it is. */
export interface ShowMove { ms: number; wait?: number; f: [number, number, number, number, number][] }
export interface ShowLayer {
  id: string; name: string; x: number; y: number; w: number; h: number
  /** The middle that it turns and grows around. */
  cx: number; cy: number
  pic?: string; alt: string; hidden?: boolean; act?: Interaction[]; in?: ShowMove; out?: ShowMove; loop?: ShowMove
  block?: BlockSpec & { still?: string }
}
export interface ShowPage {
  id: string; name: string; w: number; h: number; color: string; back?: string; alt: string
  transition: string; seconds: number; stay: number; hidden?: boolean; section?: string; popup?: PopupSpec; layers: ShowLayer[]
}
/** A project ready to be played. Pictures and sounds are named by a key and travel apart from it. */
export interface Show { v: 1; title: string; play: PlaySpec; pages: ShowPage[] }
export interface PlayOptions { files?: Record<string, string>; on?: (kind: string, data: Record<string, unknown>) => void; start?: string; wide?: boolean; bar?: boolean }
export interface PlayHandle { go(id: string): void; state(): { page?: string; at: number; of: number; over: string | null; shown: string[] }; destroy(): void }
export const STYLE: string
export function safeUrl(v: unknown): string | null
export function videoFrame(v: unknown): string | null
export function play(host: HTMLElement, show: Show, opts?: PlayOptions): PlayHandle
