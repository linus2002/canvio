/** Changes with the same tag that follow each other this closely count as one step. */
const MERGE_MS = 1200

/** Linear undo history over immutable snapshots. Unchanged pages and objects are shared, so entries stay small. */
export class History<T> {
  private past: T[] = []
  private future: T[] = []
  private last: { tag: string; at: number } | null = null
  constructor(private present: T, private limit = 100) {}

  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }
  get current(): T { return this.present }

  /** With a `tag`, a run of small changes such as typing a note becomes a single step. */
  push(next: T, tag?: string, now = Date.now()): void {
    const merge = tag !== undefined && this.last?.tag === tag && now - this.last.at < MERGE_MS && this.past.length > 0
    if (!merge) {
      this.past.push(this.present)
      if (this.past.length > this.limit) this.past.shift()
    }
    this.last = tag === undefined ? null : { tag, at: now }
    this.present = next
    this.future = []
  }

  /** Updates the present without adding a step, for changes that arrive from collaborators. */
  replace(next: T): void { this.present = next }

  undo(): T | null {
    const prev = this.past.pop()
    if (prev === undefined) return null
    this.last = null
    this.future.push(this.present)
    return (this.present = prev)
  }

  redo(): T | null {
    const next = this.future.pop()
    if (next === undefined) return null
    this.last = null
    this.past.push(this.present)
    return (this.present = next)
  }
}
