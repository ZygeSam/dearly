declare module "gifenc" {
  type Palette = number[][];
  export function GIFEncoder(): {
    writeFrame(
      pixels: Uint8Array,
      w: number,
      h: number,
      options: { palette: Palette; delay: number; repeat: number },
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  };
  export function quantize(p: Uint8ClampedArray, max: number): Palette;
  export function applyPalette(
    p: Uint8ClampedArray,
    palette: Palette,
  ): Uint8Array;
}
