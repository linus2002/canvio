import type { PrintSpec, PrintUnit } from '../src/types/print'
export const PRINT_UNITS: PrintUnit[]
export const PROFILES: string[]
export const MAX_GUIDES: number
export const MAX_FOLDS: number
export const MAX_SPOTS: number
export const PRINT_DEFAULTS: PrintSpec
export function cleanPrint(value: unknown): PrintSpec | null
