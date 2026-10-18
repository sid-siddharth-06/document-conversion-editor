import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';

export async function createDocxBuffer(title = 'DocMorph Studio Document'): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r>
        <w:t>${title}</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:r>
        <w:t>Testing Word to PDF conversion powered by local LibreOffice on Windows.</w:t>
      </w:r>
    </w:p>
  </w:body>
</w:document>`
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

export async function createXlsxBuffer(title = 'DocMorph Studio Spreadsheet'): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Sheet1" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>${title}</t></is></c>
      <c r="B1"><v>100</v></c>
    </row>
    <row r="2">
      <c r="A2" t="inlineStr"><is><t>Total Revenue</t></is></c>
      <c r="B2"><v>45000</v></c>
    </row>
  </sheetData>
</worksheet>`
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

export async function createPptxBuffer(title = 'DocMorph Studio Presentation'): Promise<Buffer> {
  const pptx = new (PptxGenJS as any)();
  const slide = pptx.addSlide();
  slide.addText(title, { x: 0.5, y: 1.0, fontSize: 24, color: '363636', bold: true });
  slide.addText('Verified PowerPoint to PDF conversion powered by local LibreOffice on Windows.', {
    x: 0.5,
    y: 2.0,
    fontSize: 14,
    color: '666666',
  });
  const data = await pptx.write({ outputType: 'nodebuffer' });
  return Buffer.from(data as any);
}

export async function createDocxWithTableBuffer(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:rPr><w:b/></w:rPr><w:t>Quarterly Financial Summary</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>This document contains tabular financial data extracted for analysis.</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tblPr><w:tblW w:w="5000" w:type="pct"/></w:tblPr>
      <w:tr>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Quarter</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Revenue</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Expenses</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Net Profit</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Q1 2026</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>$120,000</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>$80,000</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>$40,000</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Q2 2026</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>$145,000</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>$90,000</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>$55,000</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

export async function createMultiXlsxBuffer(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Budget Summary" sheetId="1" r:id="rId1"/>
    <sheet name="Milestones" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>Item Description</t></is></c>
      <c r="B1" t="inlineStr"><is><t>Allocated Budget</t></is></c>
      <c r="C1" t="inlineStr"><is><t>Actual Spent</t></is></c>
      <c r="D1" t="inlineStr"><is><t>Variance</t></is></c>
    </row>
    <row r="2">
      <c r="A2" t="inlineStr"><is><t>Frontend Development</t></is></c>
      <c r="B2"><v>25000</v></c>
      <c r="C2"><v>22500</v></c>
      <c r="D2"><v>2500</v></c>
    </row>
    <row r="3">
      <c r="A3" t="inlineStr"><is><t>Backend Services</t></is></c>
      <c r="B3"><v>35000</v></c>
      <c r="C3"><v>31000</v></c>
      <c r="D3"><v>4000</v></c>
    </row>
    <row r="4">
      <c r="A4" t="inlineStr"><is><t>QA Testing</t></is></c>
      <c r="B4"><v>15000</v></c>
      <c r="C4"><v>14200</v></c>
      <c r="D4"><v>800</v></c>
    </row>
  </sheetData>
</worksheet>`
  );
  zip.file(
    'xl/worksheets/sheet2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>Milestone Phase</t></is></c>
      <c r="B1" t="inlineStr"><is><t>Delivery Date</t></is></c>
      <c r="C1" t="inlineStr"><is><t>Status</t></is></c>
    </row>
    <row r="2">
      <c r="A2" t="inlineStr"><is><t>Phase 5 Step 1</t></is></c>
      <c r="B2" t="inlineStr"><is><t>2026-10-13</t></is></c>
      <c r="C2" t="inlineStr"><is><t>Completed</t></is></c>
    </row>
    <row r="2">
      <c r="A3" t="inlineStr"><is><t>Phase 5 Step 2</t></is></c>
      <c r="B3" t="inlineStr"><is><t>2026-10-14</t></is></c>
      <c r="C3" t="inlineStr"><is><t>In Progress</t></is></c>
    </row>
  </sheetData>
</worksheet>`
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

export async function createMultiPagePdfDocBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1
  const page1 = doc.addPage([595, 842]);
  page1.drawText('DocMorph Technical Architecture', { x: 50, y: 780, size: 22, font: bold, color: rgb(0.1, 0.2, 0.4) });
  page1.drawText('This document outlines the core architecture of DocMorph Studio platform.', { x: 50, y: 740, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
  page1.drawText('Key engineering highlights include:', { x: 50, y: 715, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
  page1.drawText('• Streamlined Node.js processing pipeline without external binary bloat', { x: 60, y: 690, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
  page1.drawText('• Intelligent text positioning and vertical gap estimation for paragraphing', { x: 60, y: 670, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
  page1.drawText('• Clean boundary preservation preventing trailing blank pages', { x: 60, y: 650, size: 11, font, color: rgb(0.2, 0.2, 0.2) });

  // Page 2
  const page2 = doc.addPage([595, 842]);
  page2.drawText('Performance Benchmarks', { x: 50, y: 780, size: 18, font: bold, color: rgb(0.1, 0.2, 0.4) });
  page2.drawText('Average page extraction latency remains below 50ms across standard digital PDFs.', { x: 50, y: 740, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
  page2.drawText('Memory usage is bounded with strictly isolated scratch spaces per conversion.', { x: 50, y: 720, size: 11, font, color: rgb(0.2, 0.2, 0.2) });

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

export async function createTablePdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const page = doc.addPage([595, 842]);
  page.drawText('Quarterly Hardware Inventory', { x: 50, y: 780, size: 20, font: bold });
  page.drawText('Audited product stock list for Q4 FY2026:', { x: 50, y: 750, size: 11, font });

  // Table Header
  page.drawText('Product Item', { x: 50, y: 710, size: 11, font: bold });
  page.drawText('Unit Price', { x: 260, y: 710, size: 11, font: bold });
  page.drawText('Quantity', { x: 420, y: 710, size: 11, font: bold });

  // Table Row 1
  page.drawText('Dell UltraSharp 27"', { x: 50, y: 685, size: 11, font });
  page.drawText('$450.00', { x: 260, y: 685, size: 11, font });
  page.drawText('120 units', { x: 420, y: 685, size: 11, font });

  // Table Row 2
  page.drawText('MacBook Pro M3 Max', { x: 50, y: 660, size: 11, font });
  page.drawText('$3,199.00', { x: 260, y: 660, size: 11, font });
  page.drawText('35 units', { x: 420, y: 660, size: 11, font });

  // Table Row 3
  page.drawText('Ergonomic Mechanical Keyboard', { x: 50, y: 635, size: 11, font });
  page.drawText('$180.00', { x: 260, y: 635, size: 11, font });
  page.drawText('85 units', { x: 420, y: 635, size: 11, font });

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

export async function createImageOnlyPdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  // Create solid color PNG buffer via sharp
  const pngBuffer = await sharp({
    create: { width: 400, height: 300, channels: 3, background: { r: 240, g: 240, b: 240 } },
  })
    .png()
    .toBuffer();

  const img = await doc.embedPng(pngBuffer);
  const page = doc.addPage([595, 842]);
  page.drawImage(img, { x: 50, y: 400, width: 400, height: 300 });

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

export async function createFixtures() {
  const fixturesDir = path.resolve(process.cwd(), '../../test-fixtures');
  if (!fs.existsSync(fixturesDir)) {
    fs.mkdirSync(fixturesDir, { recursive: true });
  }

  // 1. Text
  fs.writeFileSync(
    path.join(fixturesDir, 'sample.txt'),
    'DocMorph Studio Test Document\n\nTesting UTF-8 Text to PDF conversion.\nLine 3: Antigravity Monorepo QA Dashboard.',
    'utf-8'
  );

  // 2. JPG
  const jpg = await sharp({
    create: { width: 400, height: 300, channels: 3, background: { r: 16, g: 185, b: 129 } },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
  fs.writeFileSync(path.join(fixturesDir, 'sample.jpg'), jpg);

  // 3. PNG
  const png = await sharp({
    create: { width: 400, height: 300, channels: 4, background: { r: 59, g: 130, b: 246, alpha: 0.9 } },
  })
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(fixturesDir, 'sample.png'), png);

  // 4. Multipage PDF
  const pdfDoc = await PDFDocument.create();
  const page1 = pdfDoc.addPage([500, 350]);
  page1.drawText('Sample Document - Page 1\nVerified Antigravity Vector Test', {
    x: 50,
    y: 280,
    size: 18,
    color: rgb(0.1, 0.1, 0.1),
  });
  const page2 = pdfDoc.addPage([500, 350]);
  page2.drawText('Sample Document - Page 2\nSecond page for multi-page ZIP rendering test', {
    x: 50,
    y: 280,
    size: 18,
    color: rgb(0.2, 0.2, 0.2),
  });
  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync(path.join(fixturesDir, 'multipage.pdf'), Buffer.from(pdfBytes));

  // 5. DOCX
  const docx = await createDocxBuffer();
  fs.writeFileSync(path.join(fixturesDir, 'sample.docx'), docx);

  // 6. XLSX
  const xlsx = await createXlsxBuffer();
  fs.writeFileSync(path.join(fixturesDir, 'sample.xlsx'), xlsx);

  // 7. PPTX
  const pptx = await createPptxBuffer();
  fs.writeFileSync(path.join(fixturesDir, 'sample.pptx'), pptx);

  console.log('Fixtures created in:', fixturesDir);
}

if (process.argv[1]?.endsWith('create-fixtures.ts')) {
  createFixtures().catch(console.error);
}
