import * as docx from 'docx';
import {
  ConversionDirection,
  ConversionErrorCode,
  DocumentFormat,
} from '@dce/shared';
import {
  ConversionProvider,
  ConversionRequest,
  ConversionResult,
  ProviderCapability,
} from '../types.js';
import { validateFileSignature } from '../validator.js';

interface RawTextItem {
  str: string;
  x: number;
  y: number; // PDF coordinates (from bottom)
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
}

interface ParsedLineItem {
  str: string;
  x: number;
  width: number;
}

interface ParsedLine {
  y: number;
  fontSize: number;
  items: ParsedLineItem[];
  fullText: string;
}

interface InferredTable {
  type: 'table';
  rows: string[][];
}

interface InferredParagraph {
  type: 'heading' | 'bullet' | 'paragraph';
  level?: (typeof docx.HeadingLevel)[keyof typeof docx.HeadingLevel];
  text: string;
  fontSize?: number;
}

type InferredBlock = InferredTable | InferredParagraph;

export class PdfToWordProvider implements ConversionProvider {
  public readonly id = 'pdf-to-word-native';
  public readonly name = 'PDF to Word Native Structural Reconstruction Engine';

  private readonly capabilities: ProviderCapability[] = [
    {
      direction: 'pdf_to_word',
      status: 'READY FOR IMPLEMENTATION',
      fidelity: 'Medium',
      notes:
        'Page-by-page text stream extraction, flowing paragraph assembly, simple table inference, and OpenXML DOCX generation via pdfjs-dist and docx',
      isAvailable: true,
    },
  ];

  public getCapabilities(): ProviderCapability[] {
    return this.capabilities;
  }

  public supports(direction: ConversionDirection): boolean {
    return direction === 'pdf_to_word';
  }

  public async isHealthy(): Promise<boolean> {
    return true;
  }

  public async convert(request: ConversionRequest): Promise<ConversionResult> {
    if (!this.supports(request.direction)) {
      return {
        success: false,
        outputFormat: request.targetFormat,
        mimeType: 'application/octet-stream',
        error: `PdfToWordProvider does not support conversion direction '${request.direction}'.`,
        errorCode: 'DIRECTION_UNSUPPORTED',
      };
    }

    // 1. Validate PDF binary signature (%PDF-)
    const sigValidation = validateFileSignature(request.fileBuffer, 'pdf');
    if (!sigValidation.valid) {
      return {
        success: false,
        outputFormat: request.targetFormat,
        mimeType: 'application/octet-stream',
        error: sigValidation.error || 'Input file is not a valid PDF document.',
        errorCode: 'FILE_SIGNATURE_MISMATCH',
      };
    }

    try {
      // 2. Load PDF document via pdfjs-dist in legacy Node mode
      const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(request.fileBuffer),
        disableFontFace: true,
      });

      const pdfDoc = await loadingTask.promise;
      const numPages = pdfDoc.numPages;

      if (numPages === 0) {
        return {
          success: false,
          outputFormat: request.targetFormat,
          mimeType: 'application/octet-stream',
          error: 'PDF document contains 0 pages.',
          errorCode: 'FILE_CORRUPTED',
        };
      }

      // Safety limit: cap oversized documents to prevent memory exhaustion
      const MAX_PAGES = 100;
      const pagesToProcess = Math.min(numPages, MAX_PAGES);

      let totalExtractedChars = 0;
      const pagesBlocks: InferredBlock[][] = [];

      for (let pageNum = 1; pageNum <= pagesToProcess; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();

        const rawItems: RawTextItem[] = [];

        for (const item of textContent.items as any[]) {
          const text = (item.str || '').replace(/\u0000/g, ''); // strip null bytes
          if (!text && item.height === 0) continue;

          const transform = item.transform || [1, 0, 0, 1, 0, 0];
          const x = transform[4] || 0;
          const y = transform[5] || 0;
          const fontSize = Math.hypot(transform[0], transform[1]) || item.height || 10;

          rawItems.push({
            str: text,
            x,
            y,
            width: item.width || 0,
            height: item.height || fontSize,
            fontSize,
            fontName: item.fontName || '',
          });

          totalExtractedChars += text.trim().length;
        }

        // Group raw items on this page into structured blocks
        const pageBlocks = this.reconstructPageBlocks(rawItems);
        pagesBlocks.push(pageBlocks);
      }

      // 3. Detect scanned / image-only PDFs with zero or minimal extractable text
      if (totalExtractedChars < 10) {
        return {
          success: false,
          outputFormat: request.targetFormat,
          mimeType: 'application/octet-stream',
          error:
            'This PDF appears to be a scanned or image-only document with no extractable text layer. Optical Character Recognition (OCR) is required to convert image-based PDFs to editable Word documents.',
          errorCode: 'CONVERSION_FAILED',
        };
      }

      // 4. Construct DOCX Document from extracted page blocks
      const docChildren: docx.FileChild[] = [];

      pagesBlocks.forEach((blocks, pageIdx) => {
        // If not first page, add a Page Break
        if (pageIdx > 0 && docChildren.length > 0) {
          docChildren.push(
            new docx.Paragraph({
              children: [new docx.PageBreak()],
            })
          );
        }

        blocks.forEach((block) => {
          if (block.type === 'heading') {
            docChildren.push(
              new docx.Paragraph({
                text: block.text,
                heading: block.level || docx.HeadingLevel.HEADING_1,
                spacing: { before: 240, after: 120 },
              })
            );
          } else if (block.type === 'bullet') {
            docChildren.push(
              new docx.Paragraph({
                text: block.text,
                bullet: { level: 0 },
                spacing: { before: 60, after: 60 },
              })
            );
          } else if (block.type === 'paragraph') {
            docChildren.push(
              new docx.Paragraph({
                children: [
                  new docx.TextRun({
                    text: block.text,
                    size: 22, // 11pt
                  }),
                ],
                spacing: { before: 80, after: 120, line: 276 }, // 1.15 line spacing
              })
            );
          } else if (block.type === 'table') {
            // Build docx table
            const tableRows: docx.TableRow[] = block.rows.map((rowVals, rIdx) => {
              const isHeader = rIdx === 0;
              const cells = rowVals.map((cellText) => {
                return new docx.TableCell({
                  children: [
                    new docx.Paragraph({
                      children: [
                        new docx.TextRun({
                          text: cellText.trim(),
                          bold: isHeader,
                          size: isHeader ? 20 : 18,
                          color: isHeader ? '0F172A' : '334155',
                        }),
                      ],
                      spacing: { before: 60, after: 60 },
                    }),
                  ],
                  shading: {
                    fill: isHeader ? 'F1F5F9' : rIdx % 2 === 0 ? 'F8FAFC' : 'FFFFFF',
                  },
                  margins: {
                    top: 100,
                    bottom: 100,
                    left: 120,
                    right: 120,
                  },
                  borders: {
                    top: { style: docx.BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    left: { style: docx.BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    bottom: { style: docx.BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    right: { style: docx.BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                  },
                });
              });

              return new docx.TableRow({
                children: cells,
                tableHeader: isHeader,
              });
            });

            docChildren.push(
              new docx.Table({
                rows: tableRows,
                width: { size: 100, type: docx.WidthType.PERCENTAGE },
              })
            );

            // Spacing after table
            docChildren.push(new docx.Paragraph({ spacing: { after: 160 } }));
          }
        });
      });

      // If no content generated
      if (docChildren.length === 0) {
        docChildren.push(
          new docx.Paragraph({
            text: 'Empty Document',
            heading: docx.HeadingLevel.HEADING_1,
          })
        );
      }

      const doc = new docx.Document({
        sections: [
          {
            properties: {
              page: {
                margin: {
                  top: 1440, // 1 inch
                  bottom: 1440,
                  left: 1440,
                  right: 1440,
                },
              },
            },
            children: docChildren,
          },
        ],
      });

      const docxBuffer = Buffer.from(await docx.Packer.toBuffer(doc));

      return {
        success: true,
        outputBuffer: docxBuffer,
        outputFormat: 'docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        pageCount: numPages,
        details: {
          pagesProcessed: pagesToProcess,
          totalExtractedChars,
          reconstructedBlocks: docChildren.length,
        },
      };
    } catch (err: any) {
      const message = err?.message || String(err);
      return {
        success: false,
        outputFormat: request.targetFormat,
        mimeType: 'application/octet-stream',
        error: `PDF to Word conversion failed: ${message}`,
        errorCode: 'CONVERSION_FAILED',
      };
    }
  }

  // =========================================================================
  // Block Reconstruction: Lines, Headings, Paragraphs, and Tables
  // =========================================================================
  private reconstructPageBlocks(items: RawTextItem[]): InferredBlock[] {
    if (items.length === 0) return [];

    // 1. Sort items primarily by Y descending (top-to-bottom), then X ascending (left-to-right)
    const sorted = [...items].sort((a, b) => {
      const yDiff = b.y - a.y;
      if (Math.abs(yDiff) > 3) {
        return yDiff; // Different visual lines
      }
      return a.x - b.x; // Same line, left to right
    });

    // 2. Cluster into lines
    const lines: ParsedLine[] = [];
    let currentLine: ParsedLine | null = null;

    for (const item of sorted) {
      const isWhitespace = !item.str.trim();
      if (isWhitespace && item.width < 2) continue; // ignore invisible empty markers

      if (!currentLine) {
        if (isWhitespace) continue;
        currentLine = {
          y: item.y,
          fontSize: item.fontSize,
          items: [{ str: item.str, x: item.x, width: item.width }],
          fullText: item.str,
        };
      } else {
        const yDist = Math.abs(currentLine.y - item.y);
        if (yDist <= 3.5) {
          // Same line
          if (isWhitespace) {
            if (!currentLine.fullText.endsWith(' ')) {
              currentLine.fullText += ' ';
            }
          } else {
            const prevItem = currentLine.items[currentLine.items.length - 1];
            if (prevItem) {
              const gap = item.x - (prevItem.x + prevItem.width);
              if (gap > 3 && !currentLine.fullText.endsWith(' ') && !item.str.startsWith(' ')) {
                currentLine.fullText += ' ';
              }
            }
            currentLine.items.push({ str: item.str, x: item.x, width: item.width });
            currentLine.fullText += item.str;
            currentLine.fontSize = Math.max(currentLine.fontSize, item.fontSize);
          }
        } else {
          // New line
          lines.push(currentLine);
          if (isWhitespace) {
            currentLine = null;
          } else {
            currentLine = {
              y: item.y,
              fontSize: item.fontSize,
              items: [{ str: item.str, x: item.x, width: item.width }],
              fullText: item.str,
            };
          }
        }
      }
    }
    if (currentLine) {
      lines.push(currentLine);
    }

    if (lines.length === 0) return [];

    // 3. Detect and infer simple tables
    // A table candidate sequence is 2 or more consecutive lines having multiple aligned column positions
    const blocks: InferredBlock[] = [];
    let lineIdx = 0;

    while (lineIdx < lines.length) {
      // Check if current line starts a multi-column table
      const tableLines = this.extractTableSequence(lines, lineIdx);
      if (tableLines && tableLines.length >= 2) {
        // Build table block
        const tableBlock = this.buildTableFromLines(tableLines);
        blocks.push(tableBlock);
        lineIdx += tableLines.length;
        continue;
      }

      // Regular line: Check if heading, bullet list, or paragraph
      const line = lines[lineIdx];
      const text = line.fullText.trim();

      if (!text) {
        lineIdx++;
        continue;
      }

      // Check Heading (Large font size)
      if (line.fontSize >= 18) {
        blocks.push({
          type: 'heading',
          level: docx.HeadingLevel.HEADING_1,
          text,
          fontSize: line.fontSize,
        });
        lineIdx++;
        continue;
      } else if (line.fontSize >= 14) {
        blocks.push({
          type: 'heading',
          level: docx.HeadingLevel.HEADING_2,
          text,
          fontSize: line.fontSize,
        });
        lineIdx++;
        continue;
      }

      // Check Bullet item
      if (text.startsWith('•') || text.startsWith('- ') || text.startsWith('* ')) {
        const bulletText = text.replace(/^[•\-\*]\s*/, '').trim();
        blocks.push({
          type: 'bullet',
          text: bulletText,
        });
        lineIdx++;
        continue;
      }

      // Flowing Paragraph assembly
      // Group consecutive non-heading lines into a flowing paragraph until a large vertical gap occurs
      let paragraphText = text;
      let nextIdx = lineIdx + 1;

      while (nextIdx < lines.length) {
        const nextLine = lines[nextIdx];
        const nextText = nextLine.fullText.trim();

        // Stop if next line is candidate table, heading, or bullet
        if (
          this.isTableCandidate(nextLine) ||
          nextLine.fontSize >= 14 ||
          nextText.startsWith('•') ||
          nextText.startsWith('- ') ||
          nextText.startsWith('* ')
        ) {
          break;
        }

        const prevLine = lines[nextIdx - 1];
        const vGap = prevLine.y - nextLine.y; // distance downward in points
        const expectedLineHeight = prevLine.fontSize * 1.35;

        // If vertical gap is noticeably greater than standard line height (e.g. > 1.8x line height), start new paragraph
        if (vGap > expectedLineHeight * 1.8) {
          break;
        }

        // Join to paragraph
        if (paragraphText.endsWith('-')) {
          // Hyphenated word break
          paragraphText = paragraphText.slice(0, -1) + nextText;
        } else {
          paragraphText += ' ' + nextText;
        }

        nextIdx++;
      }

      blocks.push({
        type: 'paragraph',
        text: paragraphText,
      });

      lineIdx = nextIdx;
    }

    return blocks;
  }

  // =========================================================================
  // Table Inference Helpers
  // =========================================================================
  private isTableCandidate(line: ParsedLine): boolean {
    if (line.items.length < 2) return false;
    // Check if there are distinct columns with gaps
    let gaps = 0;
    for (let i = 1; i < line.items.length; i++) {
      const prev = line.items[i - 1];
      const curr = line.items[i];
      const gap = curr.x - (prev.x + prev.width);
      if (gap > 25) {
        gaps++;
      }
    }
    return gaps >= 1;
  }

  private extractTableSequence(lines: ParsedLine[], startIdx: number): ParsedLine[] | null {
    if (!this.isTableCandidate(lines[startIdx])) return null;

    const matchedLines: ParsedLine[] = [lines[startIdx]];
    let idx = startIdx + 1;

    while (idx < lines.length) {
      const line = lines[idx];
      if (!this.isTableCandidate(line)) break;

      const prevLine = lines[idx - 1];
      const vDist = prevLine.y - line.y;
      // In tables, rows are spaced tightly (e.g. <= 35 points)
      if (vDist <= 0 || vDist > 40) break;

      matchedLines.push(line);
      idx++;
    }

    return matchedLines.length >= 2 ? matchedLines : null;
  }

  private buildTableFromLines(lines: ParsedLine[]): InferredTable {
    // 1. Identify common column boundaries across lines
    const colPositions: number[] = [];
    lines.forEach((line) => {
      let currentColX = line.items[0]?.x || 0;
      colPositions.push(currentColX);

      for (let i = 1; i < line.items.length; i++) {
        const prev = line.items[i - 1];
        const curr = line.items[i];
        const gap = curr.x - (prev.x + prev.width);
        if (gap > 25) {
          colPositions.push(curr.x);
        }
      }
    });

    // Cluster column positions within 20 points
    colPositions.sort((a, b) => a - b);
    const clusteredCols: number[] = [];
    for (const pos of colPositions) {
      if (
        clusteredCols.length === 0 ||
        Math.abs(clusteredCols[clusteredCols.length - 1] - pos) > 20
      ) {
        clusteredCols.push(pos);
      }
    }

    // 2. Assign items to columns for each row
    const rows: string[][] = [];

    lines.forEach((line) => {
      const rowCells: string[] = new Array(clusteredCols.length).fill('');

      line.items.forEach((item) => {
        // Find closest column index
        let closestCol = 0;
        let minDiff = Infinity;
        clusteredCols.forEach((colX, cIdx) => {
          const diff = Math.abs(colX - item.x);
          if (diff < minDiff) {
            minDiff = diff;
            closestCol = cIdx;
          }
        });

        if (rowCells[closestCol]) {
          rowCells[closestCol] += ' ' + item.str;
        } else {
          rowCells[closestCol] = item.str;
        }
      });

      rows.push(rowCells.map((c) => c.trim()));
    });

    return { type: 'table', rows };
  }
}
