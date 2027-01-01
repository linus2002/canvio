/* The part of the Little CMS bindings that is used here. */
export const TYPE_RGB_8: number
export const TYPE_CMYK_8: number
export const INTENT_PERCEPTUAL: number
export const INTENT_RELATIVE_COLORIMETRIC: number
export const cmsFLAGS_BLACKPOINTCOMPENSATION: number
export interface Lcms {
  cmsOpenProfileFromMem(data: Uint8Array, length: number): number
  cmsCloseProfile(profile: number): void
  cmsCreate_sRGBProfile(): number
  cmsCreateLab4Profile(): number
  cmsCreateTransform(from: number, fromType: number, to: number, toType: number, intent: number, flags: number): number
  cmsDeleteTransform(transform: number): void
  cmsDoTransform(transform: number, pixels: Uint8Array, count: number): Uint8Array & Float32Array
  cmsGetColorSpaceASCII(profile: number): string
  cmsGetProfileInfoASCII(profile: number, kind: number, language: string, country: string): string
}
export function instantiate(o: { wasmBinary?: Uint8Array | ArrayBuffer; locateFile?: (name: string) => string }): Promise<Lcms>
