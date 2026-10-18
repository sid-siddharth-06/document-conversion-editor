import * as path from 'path';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import * as docx from 'docx';
import mammoth from 'mammoth';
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

interface ExtractedTable {
  title?: string;
  rows: string[][];
}

interface ExtractedDocxContent {
  textItems: { type: string; content: string }[];
  tables: ExtractedTable[];
}

export class OfficeDataProvider implements ConversionProvider {
  public readonly id = 'office-data-native';
  public readonly name = 'Office Data Native Structural Engine';

  private readonly capabilities: ProviderCapability[] = [
    {
      direction: 'word_to_excel',
      status: 'READY FOR IMPLEMENTATION',
      fidelity: 'Medium',
      notes:
        'Structured DOCX table extraction to distinct Excel worksheets with non-table prose cataloging via mammoth and exceljs',
      isAvailable: true,
    },
    {
      direction: 'excel_to_word',
      status: 'READY FOR IMPLEMENTATION',
      fidelity: 'Medium',
      notes:
        'Structured XLSX worksheet transformation to formatted Word tables with landscape/portrait section orientation via exceljs and docx',
      isAvailable: true,
    },
  ];

  public getCapabilities(): ProviderCapability[] {
    return this.capabilities;
  }

  public supports(direction: ConversionDirection): boolean {
    return direction === 'word_to_excel' || direction === 'excel_to_word';
  }

  public async convert(request: ConversionRequest): Promise<ConversionResult> {
    if (!this.supports(request.direction)) {
      return {
        success: false,
        outputFormat: request.targetFormat,
        mimeType: 'application/octet-stream',
        error: `OfficeDataProvider does not support conversion direction '${request.direction}'.`,
        errorCode: 'DIRECTION_UNSUPPORTED',
      };
    }

    try {
      if (request.direction === 'word_to_excel') {
        return await this.convertWordToExcel(request);
      } else {
        return await this.convertExcelToWord(request);
      }
    } catch (err: any) {
      const message = err?.message || String(err);
      const errorCode: ConversionErrorCode = err?.code || 'CONVERSION_FAILED';
      return {
        success: false,
        outputFormat: request.targetFormat,
        mimeType: 'application/octet-stream',
        error: `Office data conversion failed: ${message}`,
        errorCode,
      };
    }
  }

  // =========================================================================
  // Word (DOCX) -> Excel (XLSX) Transformation
  // =========================================================================
  private async convertWordToExcel(request: ConversionRequest): Promise<ConversionResult> {
    const { fileBuffer, fileName } = request;

    // 1. Verify file buffer size and ZIP / OpenXML header
    if (!fileBuffer || fileBuffer.length === 0) {
      throw { message: 'Input Word document is empty (0 bytes).', code: 'FILE_CORRUPTED' };
    }

    if (fileBuffer.length < 4 || fileBuffer[0] !== 0x50 || fileBuffer[1] !== 0x4b) {
      throw {
        message: 'File signature mismatch: expected OpenXML DOCX archive (PK header).',
        code: 'FILE_SIGNATURE_MISMATCH',
      };
    }

    // 2. Validate OpenXML package structure using JSZip
    try {
      const zip = await JSZip.loadAsync(fileBuffer);
      const hasDocXml = zip.file('word/document.xml') !== null;
      const hasContentTypes = zip.file('[Content_Types].xml') !== null;
      if (!hasDocXml && !hasContentTypes) {
        throw new Error('Not a valid DOCX package (missing word/document.xml).');
      }
    } catch (zipErr: any) {
      throw {
        message: `Corrupted DOCX archive: ${zipErr?.message || 'Unable to decompress OpenXML package.'}`,
        code: 'FILE_CORRUPTED',
      };
    }

    // 3. Extract content and tables using mammoth HTML conversion
    let extracted: ExtractedDocxContent;
    try {
      const mammothResult = await mammoth.convertToHtml({ buffer: fileBuffer });
      extracted = this.parseDocxHtml(mammothResult.value);
    } catch (parseErr: any) {
      throw {
        message: `Failed to extract DOCX structure: ${parseErr?.message || String(parseErr)}`,
        code: 'CONVERSION_FAILED',
      };
    }

    // 4. Build Excel workbook using ExcelJS
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'DocMorph Studio';
    workbook.lastModifiedBy = 'DocMorph Studio';
    workbook.created = new Date();
    workbook.modified = new Date();

    const usedSheetNames = new Set<string>();

    const getSafeSheetName = (name: string): string => {
      // Excel sheet names must be <= 31 chars and not contain \ / ? * : [ ]
      let sanitized = name.replace(/[\\/?*:[\]]/g, '').trim();
      if (!sanitized) sanitized = 'Sheet';
      if (sanitized.length > 28) sanitized = sanitized.slice(0, 28);
      let candidate = sanitized;
      let counter = 1;
      while (usedSheetNames.has(candidate.toLowerCase())) {
        candidate = `${sanitized.slice(0, 25)}_${counter++}`;
      }
      usedSheetNames.add(candidate.toLowerCase());
      return candidate;
    };

    // 4A. Populate extracted tables into dedicated worksheets
    if (extracted.tables.length > 0) {
      extracted.tables.forEach((table, index) => {
        const sheetName = getSafeSheetName(table.title || `Table ${index + 1}`);
        const sheet = workbook.addWorksheet(sheetName, {
          views: [{ showGridLines: true }],
        });

        const maxCols = table.rows.reduce((max, row) => Math.max(max, row.length), 0);
        const colWidths: number[] = new Array(maxCols).fill(12);

        table.rows.forEach((row, rowIdx) => {
          const processedRow: (string | number)[] = row.map((cellText, colIdx) => {
            const trimmed = cellText.trim();
            // Track column max width
            colWidths[colIdx] = Math.min(50, Math.max(colWidths[colIdx] || 12, trimmed.length + 3));

            // Safe numeric conversion for non-header rows
            if (rowIdx > 0 && trimmed.length > 0) {
              const numVal = this.parseSafeNumber(trimmed);
              if (numVal !== null) {
                return numVal;
              }
            }
            return trimmed;
          });

          const excelRow = sheet.addRow(processedRow);

          // Style table header row (row 1)
          if (rowIdx === 0) {
            excelRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            excelRow.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FF1E40AF' }, // Blue 800
            };
            excelRow.alignment = { vertical: 'middle', horizontal: 'left' };
          } else {
            // Alternating zebra striping
            if (rowIdx % 2 === 0) {
              excelRow.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFF8FAFC' }, // Slate 50
              };
            }
            excelRow.font = { color: { argb: 'FF1E293B' } };
          }

          // Add subtle cell borders
          excelRow.eachCell({ includeEmpty: true }, (cell) => {
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            };
          });
        });

        // Set column widths
        sheet.columns = colWidths.map((width) => ({ width }));
      });
    }

    // 4B. Populate non-table text items into a "Document Content" worksheet
    if (extracted.textItems.length > 0) {
      const contentSheetName = getSafeSheetName(
        extracted.tables.length === 0 ? 'Document Content' : 'Document Text'
      );
      const contentSheet = workbook.addWorksheet(contentSheetName, {
        views: [{ showGridLines: true }],
      });

      contentSheet.columns = [
        { header: '#', key: 'idx', width: 8 },
        { header: 'Element Type', key: 'type', width: 20 },
        { header: 'Content', key: 'content', width: 70 },
      ];

      // Style header
      const headerRow = contentSheet.getRow(1);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF334155' }, // Slate 700
      };

      extracted.textItems.forEach((item, idx) => {
        const row = contentSheet.addRow({
          idx: idx + 1,
          type: item.type,
          content: item.content,
        });

        if (item.type.startsWith('Heading')) {
          row.font = { bold: true, color: { argb: 'FF0F172A' } };
          row.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF1F5F9' },
          };
        } else {
          row.font = { color: { argb: 'FF334155' } };
        }

        row.eachCell({ includeEmpty: true }, (cell) => {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          };
        });
      });
    }

    // 4C. If document has zero tables and zero text (completely empty)
    if (extracted.tables.length === 0 && extracted.textItems.length === 0) {
      const emptySheet = workbook.addWorksheet('Sheet1');
      emptySheet.addRow(['(Empty Document)']);
      emptySheet.getRow(1).font = { italic: true, color: { argb: 'FF94A3B8' } };
    }

    // 5. Serialize workbook to XLSX buffer
    const xlsxBufferArray = await workbook.xlsx.writeBuffer();
    const outputBuffer = Buffer.from(xlsxBufferArray);

    return {
      success: true,
      outputBuffer,
      outputFormat: 'xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      details: {
        extractedTablesCount: extracted.tables.length,
        extractedTextCount: extracted.textItems.length,
        sheetsCount: workbook.worksheets.length,
      },
    };
  }

  // =========================================================================
  // Excel (XLSX) -> Word (DOCX) Transformation
  // =========================================================================
  private async convertExcelToWord(request: ConversionRequest): Promise<ConversionResult> {
    const { fileBuffer, fileName } = request;

    // 1. Verify file buffer size and ZIP / OpenXML header
    if (!fileBuffer || fileBuffer.length === 0) {
      throw { message: 'Input Excel spreadsheet is empty (0 bytes).', code: 'FILE_CORRUPTED' };
    }

    if (fileBuffer.length < 4 || fileBuffer[0] !== 0x50 || fileBuffer[1] !== 0x4b) {
      throw {
        message: 'File signature mismatch: expected OpenXML XLSX archive (PK header).',
        code: 'FILE_SIGNATURE_MISMATCH',
      };
    }

    // 2. Load workbook with ExcelJS
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(fileBuffer as any);
    } catch (loadErr: any) {
      throw {
        message: `Corrupted XLSX spreadsheet: ${loadErr?.message || 'Unable to parse OpenXML workbook.'}`,
        code: 'FILE_CORRUPTED',
      };
    }

    // 3. Construct DOCX sections
    const sections: docx.ISectionOptions[] = [];

    // Max processing limits for DoS prevention
    const MAX_ROWS = 2500;
    const MAX_COLS = 50;

    workbook.worksheets.forEach((worksheet) => {
      // Collect used rows and max columns
      const sheetRows: string[][] = [];
      let maxCols = 0;

      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber > MAX_ROWS) return;

        const rowValues: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          if (colNumber > MAX_COLS) return;
          maxCols = Math.max(maxCols, colNumber);
          rowValues[colNumber - 1] = this.formatExcelCellValue(cell.value);
        });

        // Fill trailing empty cells in this row up to maxCols
        for (let c = 0; c < rowValues.length; c++) {
          if (rowValues[c] === undefined) {
            rowValues[c] = '';
          }
        }

        sheetRows.push(rowValues);
      });

      // Align all rows to uniform column count
      sheetRows.forEach((r) => {
        while (r.length < maxCols) {
          r.push('');
        }
      });

      const sectionChildren: docx.FileChild[] = [];

      // Section Title: Worksheet Name
      sectionChildren.push(
        new docx.Paragraph({
          text: worksheet.name,
          heading: docx.HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 150 },
        })
      );

      if (sheetRows.length === 0) {
        sectionChildren.push(
          new docx.Paragraph({
            children: [
              new docx.TextRun({
                text: '(This worksheet contains no printable data or rows)',
                italics: true,
                color: '64748B',
              }),
            ],
            spacing: { after: 200 },
          })
        );
      } else {
        // Build Word table
        const docxTableRows: docx.TableRow[] = sheetRows.map((rowVals, rowIdx) => {
          const isHeader = rowIdx === 0;

          const cells: docx.TableCell[] = rowVals.map((cellText) => {
            return new docx.TableCell({
              children: [
                new docx.Paragraph({
                  children: [
                    new docx.TextRun({
                      text: cellText,
                      bold: isHeader,
                      size: isHeader ? 20 : 18, // 10pt header, 9pt body
                      color: isHeader ? '0F172A' : '334155',
                    }),
                  ],
                  spacing: { before: 60, after: 60 },
                }),
              ],
              shading: {
                fill: isHeader ? 'E2E8F0' : rowIdx % 2 === 0 ? 'F8FAFC' : 'FFFFFF',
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

        // Add notice if rows were capped
        if (worksheet.rowCount > MAX_ROWS) {
          sectionChildren.push(
            new docx.Paragraph({
              children: [
                new docx.TextRun({
                  text: `[Notice: Worksheet contains ${worksheet.rowCount} rows. Displaying first ${MAX_ROWS} rows for document clarity.]`,
                  italics: true,
                  color: 'D97706',
                }),
              ],
              spacing: { after: 100 },
            })
          );
        }

        const table = new docx.Table({
          rows: docxTableRows,
          width: {
            size: 100,
            type: docx.WidthType.PERCENTAGE,
          },
        });

        sectionChildren.push(table);
      }

      // Orientation: wide sheets (>6 columns) use LANDSCAPE to prevent clipping
      const orientation =
        maxCols > 6 ? docx.PageOrientation.LANDSCAPE : docx.PageOrientation.PORTRAIT;

      sections.push({
        properties: {
          page: {
            size: {
              orientation,
            },
            margin: {
              top: 720, // 0.5 in
              bottom: 720,
              left: 720,
              right: 720,
            },
          },
        },
        children: sectionChildren,
      });
    });

    // If completely empty workbook
    if (sections.length === 0) {
      sections.push({
        children: [
          new docx.Paragraph({
            text: 'Empty Workbook',
            heading: docx.HeadingLevel.HEADING_1,
          }),
          new docx.Paragraph({
            text: 'The uploaded Excel file contained no worksheets or rows.',
          }),
        ],
      });
    }

    const doc = new docx.Document({
      sections,
    });

    const docxBuffer = Buffer.from(await docx.Packer.toBuffer(doc));

    return {
      success: true,
      outputBuffer: docxBuffer,
      outputFormat: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      details: {
        sectionsCount: sections.length,
      },
    };
  }

  // =========================================================================
  // Helper: Parse DOCX HTML structure into tables & text
  // =========================================================================
  private parseDocxHtml(html: string): ExtractedDocxContent {
    const textItems: { type: string; content: string }[] = [];
    const tables: ExtractedTable[] = [];

    // Tag matching regex
    const blockRegex =
      /<(h[1-6]|p|ul|ol|table)[\s\S]*?>[\s\S]*?<\/\1>/gi;

    let lastHeading = '';
    let match: RegExpExecArray | null;

    while ((match = blockRegex.exec(html)) !== null) {
      const blockHtml = match[0];
      const tagName = match[1].toLowerCase();

      if (tagName.startsWith('h')) {
        const text = this.stripHtml(blockHtml).trim();
        if (text) {
          const level = tagName.charAt(1);
          textItems.push({ type: `Heading ${level}`, content: text });
          lastHeading = text;
        }
      } else if (tagName === 'p') {
        const text = this.stripHtml(blockHtml).trim();
        if (text) {
          textItems.push({ type: 'Paragraph', content: text });
        }
      } else if (tagName === 'ul' || tagName === 'ol') {
        const liMatches = blockHtml.match(/<li[\s\S]*?>([\s\S]*?)<\/li>/gi) || [];
        for (const li of liMatches) {
          const text = this.stripHtml(li).trim();
          if (text) {
            textItems.push({ type: 'List Item', content: text });
          }
        }
      } else if (tagName === 'table') {
        const rows: string[][] = [];
        const trMatches = blockHtml.match(/<tr[\s\S]*?>([\s\S]*?)<\/tr>/gi) || [];

        for (const tr of trMatches) {
          const cells: string[] = [];
          const cellMatches = tr.match(/<t[dh][\s\S]*?>([\s\S]*?)<\/t[dh]>/gi) || [];
          for (const cell of cellMatches) {
            cells.push(this.stripHtml(cell).trim());
          }
          if (cells.length > 0) {
            rows.push(cells);
          }
        }

        if (rows.length > 0) {
          tables.push({
            title: lastHeading ? `Table - ${lastHeading}` : undefined,
            rows,
          });
          lastHeading = ''; // Reset heading so next table doesn't reuse it
        }
      }
    }

    return { textItems, tables };
  }

  // =========================================================================
  // Helper: Strip HTML tags
  // =========================================================================
  private stripHtml(html: string): string {
    return html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }

  // =========================================================================
  // Helper: Safe number parsing
  // =========================================================================
  private parseSafeNumber(val: string): number | null {
    // Check if cleanly numeric (e.g. 100, -25.5, 1,000.50, $5,000, 45%)
    const clean = val.replace(/[\$,€£\s]/g, '');
    if (!clean) return null;

    if (clean.endsWith('%')) {
      const pctVal = Number(clean.slice(0, -1));
      if (!isNaN(pctVal)) {
        return pctVal / 100;
      }
    }

    const num = Number(clean.replace(/,/g, ''));
    if (!isNaN(num) && isFinite(num) && clean.match(/^-?(\d+(\.\d+)?)$/)) {
      return num;
    }

    return null;
  }

  // =========================================================================
  // Helper: Format Excel cell values to string
  // =========================================================================
  private formatExcelCellValue(value: ExcelJS.CellValue): string {
    if (value === null || value === undefined) return '';

    if (typeof value === 'object') {
      // Date object
      if (value instanceof Date) {
        return value.toISOString().split('T')[0];
      }
      // Formula object: { formula: string, result: any }
      if ('result' in value && value.result !== undefined && value.result !== null) {
        return String(value.result);
      }
      // RichText object: { richText: [...] }
      if ('richText' in value && Array.isArray(value.richText)) {
        return value.richText.map((t) => t.text).join('');
      }
      // Hyperlink object: { text: string, hyperlink: string }
      if ('text' in value) {
        return String(value.text);
      }
      return JSON.stringify(value);
    }

    return String(value);
  }
}
