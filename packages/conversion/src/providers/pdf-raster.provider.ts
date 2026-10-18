import { ConversionDirection, DocumentFormat } from '@dce/shared';
import { createCanvas } from '@napi-rs/canvas';
import sharp from 'sharp';
import JSZip from 'jszip';
import { ConversionProvider, ConversionRequest, ConversionResult, ProviderCapability } from '../types.js';
import { validateFileSignature } from '../validator.js';

export class PdfRasterProvider implements ConversionProvider {
  public readonly id = 'pdf-raster-local';
  public readonly name = 'Headless Server-Side PDF Rasterization Engine';

  public getCapabilities(): ProviderCapability[] {
    return [
      {
        direction: 'pdf_to_jpg',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Real vector page rasterization via pdfjs-dist and @napi-rs/canvas; multi-page zipped',
        isAvailable: true,
      },
      {
        direction: 'pdf_to_png',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Real vector page rasterization via pdfjs-dist and @napi-rs/canvas; multi-page zipped',
        isAvailable: true,
      },
    ];
  }

  public supports(direction: ConversionDirection): boolean {
    return ['pdf_to_jpg', 'pdf_to_png'].includes(direction);
  }

  public async convert(request: ConversionRequest): Promise<ConversionResult> {
    if (!this.supports(request.direction)) {
      return {
        success: false,
        outputFormat: 'jpg',
        mimeType: 'image/jpeg',
        error: `Unsupported direction for PdfRasterProvider: ${request.direction}`,
        errorCode: 'DIRECTION_UNSUPPORTED',
      };
    }

    const startMemory = process.memoryUsage().heapUsed;
    const startTime = Date.now();

    try {
      // Validate input is a real PDF
      const inputSig = validateFileSignature(request.fileBuffer, 'pdf');
      if (!inputSig.valid) {
        return {
          success: false,
          outputFormat: request.targetFormat,
          mimeType: request.targetFormat === 'png' ? 'image/png' : 'image/jpeg',
          error: `Input is not a valid PDF: ${inputSig.error}`,
          errorCode: 'FILE_SIGNATURE_MISMATCH',
        };
      }

      // Load pdfjs-dist dynamically in legacy Node.js compatible mode
      const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(request.fileBuffer),
        disableFontFace: true,
      });

      const pdfDoc = await loadingTask.promise;
      const totalPages = pdfDoc.numPages;

      if (totalPages === 0) {
        return {
          success: false,
          outputFormat: request.targetFormat,
          mimeType: request.targetFormat === 'png' ? 'image/png' : 'image/jpeg',
          error: 'PDF has 0 pages',
          errorCode: 'FILE_CORRUPTED',
        };
      }

      const scale = request.options?.scale ? Number(request.options.scale) : 1.5;
      const renderedPages: { pageNum: number; buffer: Buffer; width: number; height: number }[] = [];

      // Render each page using canvas
      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale });

        const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
        const context = canvas.getContext('2d');

        // Render vector stream onto canvas context
        const renderParams: any = {
          canvasContext: context,
          canvas: canvas,
          viewport,
        };
        await page.render(renderParams).promise;

        const rawPngBuffer = canvas.toBuffer('image/png');

        let finalPageBuffer: Buffer;
        if (request.direction === 'pdf_to_jpg') {
          // Convert to JPEG with quality option
          finalPageBuffer = await sharp(rawPngBuffer)
            .jpeg({ quality: request.options?.quality ? Number(request.options.quality) : 90 })
            .toBuffer();
        } else {
          finalPageBuffer = rawPngBuffer;
        }

        renderedPages.push({
          pageNum,
          buffer: finalPageBuffer,
          width: Math.round(viewport.width),
          height: Math.round(viewport.height),
        });
      }

      const memoryUsedBytes = process.memoryUsage().heapUsed - startMemory;
      const durationMs = Date.now() - startTime;

      // Handle single-page vs multi-page packaging
      if (totalPages === 1) {
        const single = renderedPages[0];
        const targetFormat: DocumentFormat = request.direction === 'pdf_to_png' ? 'png' : 'jpg';
        const mimeType = targetFormat === 'png' ? 'image/png' : 'image/jpeg';

        // Validate output signature
        const sig = validateFileSignature(single.buffer, targetFormat);
        if (!sig.valid) {
          return {
            success: false,
            outputFormat: targetFormat,
            mimeType,
            error: `Rendered image failed signature validation: ${sig.error}`,
            errorCode: 'OUTPUT_VALIDATION_FAILED',
          };
        }

        return {
          success: true,
          outputBuffer: single.buffer,
          outputFormat: targetFormat,
          mimeType,
          pageCount: 1,
          width: single.width,
          height: single.height,
          details: {
            provider: this.id,
            durationMs,
            memoryUsedBytes,
            scale,
            isMultiPageZip: false,
          },
        };
      } else {
        // Multi-page PDF: Bundle pages into a ZIP archive
        const zip = new JSZip();
        const ext = request.direction === 'pdf_to_png' ? 'png' : 'jpg';

        for (const item of renderedPages) {
          zip.file(`page-${item.pageNum}.${ext}`, item.buffer);
        }

        const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

        // Validate ZIP signature
        const zipSig = validateFileSignature(zipBuffer, 'zip');
        if (!zipSig.valid) {
          return {
            success: false,
            outputFormat: 'zip',
            mimeType: 'application/zip',
            error: `Generated multi-page archive failed ZIP signature validation: ${zipSig.error}`,
            errorCode: 'OUTPUT_VALIDATION_FAILED',
          };
        }

        return {
          success: true,
          outputBuffer: zipBuffer,
          outputFormat: 'zip',
          mimeType: 'application/zip',
          pageCount: totalPages,
          width: renderedPages[0].width,
          height: renderedPages[0].height,
          details: {
            provider: this.id,
            durationMs,
            memoryUsedBytes,
            scale,
            totalPages,
            isMultiPageZip: true,
          },
        };
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        outputFormat: request.targetFormat,
        mimeType: request.targetFormat === 'png' ? 'image/png' : 'image/jpeg',
        error: `PDF rasterization failed: ${message}`,
        errorCode: 'CONVERSION_FAILED',
      };
    }
  }
}
