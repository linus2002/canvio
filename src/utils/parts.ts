/** Collects a file that is written in parts, mostly in order, without holding all of it in memory. */
export class Parts {
  private blob = new Blob([])
  write({ data, position }: { data: Uint8Array<ArrayBuffer>; position: number }): void {
    const { size } = this.blob, end = position + data.length
    this.blob = position === size ? new Blob([this.blob, data])
      : position > size ? new Blob([this.blob, new Uint8Array(position - size), data])
        : new Blob([this.blob.slice(0, position), data, ...(end < size ? [this.blob.slice(end)] : [])])
  }
  done(type: string): Blob { return this.blob.slice(0, this.blob.size, type) }
}
