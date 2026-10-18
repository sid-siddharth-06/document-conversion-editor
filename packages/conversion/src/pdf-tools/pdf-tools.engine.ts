import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib';
import JSZip from 'jszip';
import { PdfAnnotation, PdfPageOperation, PdfSplitOptions } from '@dce/shared';
import { validateFileSignature } from '../validator.js';

export interface SplitResult {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  pageCount: number;
}

export interface PdfPageInfo {
  pageIndex: number;
  width: number;
  height: number;
  rotation: number;
}

export interface PdfInfo {
  pageCount: number;
  pages: PdfPageInfo[];
}

/**
 * Parses a hex color string ('#RRGGBB' or '#RGB') into a pdf-lib rgb Color object.
 */
export function parseHexColor(hex: string = '#000000') {
  let cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    cleaned = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (cleaned.length !== 6) {
    return rgb(0, 0, 0);
  }
  const r = parseInt(cleaned.substring(0, 2), 16) / 255;
  const g = parseInt(cleaned.substring(2, 4), 16) / 255;
  const b = parseInt(cleaned.substring(4, 6), 16) / 255;
  return rgb(isNaN(r) ? 0 : r, isNaN(g) ? 0 : g, isNaN(b) ? 0 : b);
}

/**
 * Parses page ranges string like "1-3, 5, 8-10" into a validated list of 1-based page numbers.
 */
export function parsePageRanges(rangeStr: string, totalPages: number): number[] {
  if (!rangeStr || !rangeStr.trim()) {
    throw new Error('Page range specification is empty.');
  }

  const parts = rangeStr.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) {
    throw new Error('No valid page numbers found in range specification.');
  }

  const selectedPages: number[] = [];

  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-').map((s) => s.trim());
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);

      if (isNaN(start) || isNaN(end)) {
        throw new Error(`Invalid page range syntax: "${part}"`);
      }
      if (start < 1) {
        throw new Error(`Page number ${start} is invalid (must be >= 1).`);
      }
      if (end < start) {
        throw new Error(`Range start (${start}) cannot be greater than range end (${end}).`);
      }
      if (end > totalPages) {
        throw new Error(
          `Page ${end} exceeds document page count (${totalPages} pages available).`
        );
      }

      for (let i = start; i <= end; i++) {
        selectedPages.push(i);
      }
    } else {
      const pageNum = parseInt(part, 10);
      if (isNaN(pageNum)) {
        throw new Error(`Invalid page number: "${part}"`);
      }
      if (pageNum < 1) {
        throw new Error(`Page number ${pageNum} is invalid (must be >= 1).`);
      }
      if (pageNum > totalPages) {
        throw new Error(
          `Page ${pageNum} exceeds document page count (${totalPages} pages available).`
        );
      }
      selectedPages.push(pageNum);
    }
  }

  if (selectedPages.length === 0) {
    throw new Error('No valid pages selected from range specification.');
  }

  return selectedPages;
}

/**
 * High-performance, free-first PDF manipulation engine powered by pdf-lib and JSZip.
 */
export class PdfToolsEngine {
  /**
   * Inspect PDF metadata and page count.
   */
  public async getPdfInfo(pdfBuffer: Buffer): Promise<PdfInfo> {
    const sig = validateFileSignature(pdfBuffer, 'pdf');
    if (!sig.valid) {
      throw new Error(sig.error || 'Invalid PDF file: Missing %PDF- header signature.');
    }

    try {
      const doc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
      const pageCount = doc.getPageCount();
      const pages: PdfPageInfo[] = [];

      for (let i = 0; i < pageCount; i++) {
        const page = doc.getPage(i);
        const { width, height } = page.getSize();
        pages.push({
          pageIndex: i,
          width,
          height,
          rotation: page.getRotation().angle,
        });
      }

      return { pageCount, pages };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('encrypt') || msg.includes('password')) {
        throw new Error('PDF document is password-protected or encrypted. Please remove password first.');
      }
      throw new Error(`Failed to read PDF document: ${msg}`);
    }
  }

  /**
   * Merge 2 or more PDFs into a single document in specified order.
   */
  public async mergePdfs(
    inputs: { buffer: Buffer; filename?: string }[]
  ): Promise<Buffer> {
    if (!inputs || inputs.length < 2) {
      throw new Error('Merging requires at least 2 PDF documents.');
    }

    const mergedDoc = await PDFDocument.create();

    for (let idx = 0; idx < inputs.length; idx++) {
      const input = inputs[idx];
      const name = input.filename || `Document #${idx + 1}`;

      const sig = validateFileSignature(input.buffer, 'pdf');
      if (!sig.valid) {
        throw new Error(`File "${name}" is not a valid PDF document.`);
      }

      let srcDoc: PDFDocument;
      try {
        srcDoc = await PDFDocument.load(input.buffer, { ignoreEncryption: true });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('encrypt') || msg.includes('password')) {
          throw new Error(`File "${name}" is encrypted or password-protected.`);
        }
        throw new Error(`Failed to parse "${name}": ${msg}`);
      }

      const pageCount = srcDoc.getPageCount();
      if (pageCount === 0) {
        continue;
      }

      const pageIndices = srcDoc.getPageIndices();
      const copiedPages = await mergedDoc.copyPages(srcDoc, pageIndices);
      copiedPages.forEach((page) => mergedDoc.addPage(page));
    }

    if (mergedDoc.getPageCount() === 0) {
      throw new Error('Merged result contains 0 pages.');
    }

    const mergedBytes = await mergedDoc.save();
    return Buffer.from(mergedBytes);
  }

  /**
   * Split a PDF by page ranges into a single PDF, or extract all individual pages into a ZIP bundle.
   */
  public async splitPdf(
    pdfBuffer: Buffer,
    options: PdfSplitOptions
  ): Promise<SplitResult> {
    const sig = validateFileSignature(pdfBuffer, 'pdf');
    if (!sig.valid) {
      throw new Error(sig.error || 'Invalid PDF file: Missing %PDF- header signature.');
    }

    let srcDoc: PDFDocument;
    try {
      srcDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('encrypt') || msg.includes('password')) {
        throw new Error('PDF document is encrypted or password-protected.');
      }
      throw new Error(`Failed to parse PDF: ${msg}`);
    }

    const totalPages = srcDoc.getPageCount();
    if (totalPages === 0) {
      throw new Error('PDF document contains 0 pages.');
    }

    if (options.mode === 'individual') {
      // Split each page into separate PDF packaged in a ZIP archive
      const zip = new JSZip();

      for (let i = 0; i < totalPages; i++) {
        const singleDoc = await PDFDocument.create();
        const [copiedPage] = await singleDoc.copyPages(srcDoc, [i]);
        singleDoc.addPage(copiedPage);
        const singleBytes = await singleDoc.save();
        zip.file(`page_${i + 1}.pdf`, singleBytes);
      }

      const zipBytes = await zip.generateAsync({ type: 'nodebuffer' });
      return {
        buffer: zipBytes,
        mimeType: 'application/zip',
        filename: 'split_pages.zip',
        pageCount: totalPages,
      };
    }

    // Default: Range mode -> Extract specified pages into a single PDF
    const selected1Based = parsePageRanges(options.ranges || '1', totalPages);
    const zeroBasedIndices = selected1Based.map((p) => p - 1);

    const splitDoc = await PDFDocument.create();
    const copiedPages = await splitDoc.copyPages(srcDoc, zeroBasedIndices);
    copiedPages.forEach((p) => splitDoc.addPage(p));

    const splitBytes = await splitDoc.save();
    return {
      buffer: Buffer.from(splitBytes),
      mimeType: 'application/pdf',
      filename: 'split_document.pdf',
      pageCount: selected1Based.length,
    };
  }

  /**
   * Reorder, rotate, and delete pages to create an organized PDF.
   */
  public async organizePdf(
    pdfBuffer: Buffer,
    operations: PdfPageOperation[]
  ): Promise<{ buffer: Buffer; pageCount: number }> {
    if (!operations || operations.length === 0) {
      throw new Error('Cannot export a PDF with 0 pages. At least 1 page must be retained.');
    }

    const sig = validateFileSignature(pdfBuffer, 'pdf');
    if (!sig.valid) {
      throw new Error(sig.error || 'Invalid PDF file: Missing %PDF- header signature.');
    }

    let srcDoc: PDFDocument;
    try {
      srcDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('encrypt') || msg.includes('password')) {
        throw new Error('PDF document is encrypted or password-protected.');
      }
      throw new Error(`Failed to parse PDF: ${msg}`);
    }

    const totalPages = srcDoc.getPageCount();

    // Validate page operations
    for (const op of operations) {
      if (op.pageIndex < 0 || op.pageIndex >= totalPages) {
        throw new Error(
          `Page index ${op.pageIndex} is out of bounds (document has ${totalPages} pages).`
        );
      }
      if (op.rotation % 90 !== 0) {
        throw new Error(`Rotation must be a multiple of 90 degrees (got ${op.rotation}).`);
      }
    }

    const organizedDoc = await PDFDocument.create();

    for (const op of operations) {
      const [copiedPage] = await organizedDoc.copyPages(srcDoc, [op.pageIndex]);
      const currentRotation = copiedPage.getRotation().angle;
      const targetRotation = ((currentRotation + op.rotation) % 360 + 360) % 360;
      copiedPage.setRotation(degrees(targetRotation));
      organizedDoc.addPage(copiedPage);
    }

    const outBytes = await organizedDoc.save();
    return {
      buffer: Buffer.from(outBytes),
      pageCount: operations.length,
    };
  }

  /**
   * Add text, highlight, rectangle, and line annotations as a flattened content layer on the PDF.
   */
  public async annotatePdf(
    pdfBuffer: Buffer,
    annotations: PdfAnnotation[]
  ): Promise<Buffer> {
    const sig = validateFileSignature(pdfBuffer, 'pdf');
    if (!sig.valid) {
      throw new Error(sig.error || 'Invalid PDF file: Missing %PDF- header signature.');
    }

    let doc: PDFDocument;
    try {
      doc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('encrypt') || msg.includes('password')) {
        throw new Error('PDF document is encrypted or password-protected.');
      }
      throw new Error(`Failed to parse PDF: ${msg}`);
    }

    const totalPages = doc.getPageCount();
    if (totalPages === 0) {
      throw new Error('PDF document contains 0 pages.');
    }

    if (!annotations || annotations.length === 0) {
      // Nothing to annotate, return original
      return pdfBuffer;
    }

    const helvetica = await doc.embedFont(StandardFonts.Helvetica);

    for (const ann of annotations) {
      if (ann.pageIndex < 0 || ann.pageIndex >= totalPages) {
        continue;
      }

      const page = doc.getPage(ann.pageIndex);
      const color = parseHexColor(ann.color);

      switch (ann.type) {
        case 'highlight': {
          page.drawRectangle({
            x: ann.x,
            y: ann.y,
            width: ann.width || 100,
            height: ann.height || 18,
            color: color,
            opacity: ann.opacity ?? 0.35,
          });
          break;
        }

        case 'text': {
          if (ann.text) {
            page.drawText(ann.text, {
              x: ann.x,
              y: ann.y,
              size: ann.fontSize || 12,
              font: helvetica,
              color: color,
              opacity: ann.opacity ?? 1,
            });
          }
          break;
        }

        case 'rect': {
          page.drawRectangle({
            x: ann.x,
            y: ann.y,
            width: ann.width || 120,
            height: ann.height || 80,
            borderColor: color,
            borderWidth: 2,
            opacity: ann.opacity ?? 1,
          });
          break;
        }

        case 'line': {
          page.drawLine({
            start: { x: ann.x, y: ann.y },
            end: { x: ann.x2 ?? ann.x + 100, y: ann.y2 ?? ann.y },
            thickness: 2,
            color: color,
            opacity: ann.opacity ?? 1,
          });
          break;
        }
      }
    }

    const annotatedBytes = await doc.save();
    return Buffer.from(annotatedBytes);
  }
}
