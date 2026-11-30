declare module "foliate-js/view.js" {
  import type { FoliateBook } from "./book";
  export function makeBook(file: File | Blob | string): Promise<FoliateBook>;
}

declare module "foliate-js/overlayer.js" {
  export class Overlayer {
    static highlight(rects: unknown[], options?: { color?: string; padding?: number }): SVGElement;
    static underline(rects: unknown[], options?: { color?: string; width?: number; padding?: number }): SVGElement;
  }
}
