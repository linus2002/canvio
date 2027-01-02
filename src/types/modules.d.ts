declare module 'gifenc' {
  type Palette = number[][]
  export function GIFEncoder(opts?: { auto?: boolean }): {
    writeFrame(index: Uint8Array, width: number, height: number, opts?: { palette?: Palette; delay?: number; repeat?: number; transparent?: boolean; transparentIndex?: number; dispose?: number }): void
    finish(): void
    bytes(): Uint8Array<ArrayBuffer>
  }
  export function quantize(rgba: Uint8ClampedArray, max: number, opts?: { format?: 'rgb565' | 'rgb444' | 'rgba4444'; oneBitAlpha?: boolean }): Palette
  export function applyPalette(rgba: Uint8ClampedArray, palette: Palette, format?: 'rgb565' | 'rgb444' | 'rgba4444'): Uint8Array
}

declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  const make: () => { HeifDecoder: new () => { decode(data: Uint8Array): unknown[] } } | Promise<{ HeifDecoder: new () => { decode(data: Uint8Array): unknown[] } }>
  export default make
}
