import type { ReviewState } from '@/types'

/** What the steps of a review are called, here and in lists of projects. */
export const REVIEW: Record<ReviewState, { name: string; tone: string }> = {
  none: { name: 'Not reviewed', tone: 'bg-ground text-soft' }, waiting: { name: 'Waiting for review', tone: 'bg-amber-100 text-amber-900' }, approved: { name: 'Approved', tone: 'bg-emerald-50 text-emerald-800' },
  changes: { name: 'Changes asked', tone: 'bg-danger/10 text-danger' }, outdated: { name: 'Changed after approval', tone: 'bg-amber-100 text-amber-900' },
}
