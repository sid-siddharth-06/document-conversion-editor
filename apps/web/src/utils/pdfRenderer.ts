import * as pdfjsLib from 'pdfjs-dist';
// @ts-ignore
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
}

export interface PdfDocumentHandle {
  pageCount: number;
  getPageSize: (pageNum: number) => Promise<{ width: number; height: number }>;
  renderPageToCanvas: (
    pageNum: number,
    canvas: HTMLCanvasElement,
    scale?: number,
    rotationDelta?: number
  ) => Promise<void>;
  renderThumbnailDataUrl: (pageNum: number, targetWidth?: number) => Promise<string>;
}

/**
 * Loads a PDF from File or ArrayBuffer and returns an interactive wrapper for rendering.
 */
export async function loadPdfDocument(source: File | ArrayBuffer | Uint8Array): Promise<PdfDocumentHandle> {
  let arrayBuffer: ArrayBuffer;
  if (source instanceof File) {
    arrayBuffer = await source.arrayBuffer();
  } else if (source instanceof Uint8Array) {
    arrayBuffer = source.buffer as ArrayBuffer;
  } else {
    arrayBuffer = source;
  }

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;

  return {
    pageCount,

    async getPageSize(pageNum: number) {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.0 });
      return { width: viewport.width, height: viewport.height };
    },

    async renderPageToCanvas(
      pageNum: number,
      canvas: HTMLCanvasElement,
      scale = 1.0,
      rotationDelta = 0
    ) {
      const page = await pdfDoc.getPage(pageNum);
      const currentRotation = page.rotate || 0;
      const effectiveRotation = ((currentRotation + rotationDelta) % 360 + 360) % 360;
      const viewport = page.getViewport({ scale, rotation: effectiveRotation });

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = viewport.width;
      canvas.height = viewport.height;

      const renderContext = {
        canvasContext: ctx,
        viewport,
      };

      await page.render(renderContext).promise;
    },

    async renderThumbnailDataUrl(pageNum: number, targetWidth = 180): Promise<string> {
      const page = await pdfDoc.getPage(pageNum);
      const unscaledViewport = page.getViewport({ scale: 1.0 });
      const scale = targetWidth / unscaledViewport.width;
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      await page.render({ canvasContext: ctx, viewport }).promise;
      return canvas.toDataURL('image/jpeg', 0.85);
    },
  };
}

/**
 * Quick helper to get page count of a PDF file.
 */
export async function getPdfFilePageCount(file: File): Promise<number> {
  const doc = await loadPdfDocument(file);
  return doc.pageCount;
}
