import { GlobalWorkerOptions, getDocument, PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

export type LoadedPdf = { document: PDFDocumentProxy; destroy: () => Promise<void> };

export async function loadPdf(data: ArrayBuffer | Blob): Promise<LoadedPdf> {
  if (data instanceof Blob) return loadPdf(await data.arrayBuffer());
  // PDF.js transfers its input to its worker, so keep the library-owned buffer intact.
  const task = getDocument({ data: new Uint8Array(data.slice(0)) });
  return { document: await task.promise, destroy: () => task.destroy() };
}

export async function pdfCover(document: PDFDocumentProxy): Promise<Blob | undefined> {
  const page = await document.getPage(1);
  const natural = page.getViewport({ scale: 1 });
  const scale = Math.min(2, 520 / natural.width);
  const viewport = page.getViewport({ scale });
  const canvas = window.document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return;
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? undefined), "image/jpeg", .88));
}
