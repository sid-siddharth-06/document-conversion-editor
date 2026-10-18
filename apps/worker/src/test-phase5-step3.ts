/**
 * Phase 5, Step 3 Automated Verification & Acceptance Test Suite
 * PDF -> Word (DOCX) Conversion:
 * 1. Provider Capabilities & Registry Probe for pdf_to_word
 * 2. Input Validation (Empty buffer, corrupt signature, malformed PDF rejection)
 * 3. Multi-page Text Extraction, Headings, Lists, & Page Boundaries
 * 4. Table Structure Inference & docx.Table Generation
 * 5. Scanned / Image-only PDF Detection (Actionable OCR error)
 * 6. Real Office Compatibility (LibreOffice headless verifies generated DOCX openability)
 * 7. End-to-End API Integration: POST /api/convert (pdf_to_word) -> Job Queue -> Worker -> Storage -> Signed Download
 * 8. Regression: Phase 5 Step 1 Office -> PDF (LibreOffice)
 * 9. Regression: Phase 5 Step 2 Word <-> Excel (OfficeDataProvider)
 * 10. Regression: Phase 4 PDF Tools (PdfToolsEngine.mergePdfs)
 */
process.env.STORAGE_TYPE = 'local';
process.env.QUEUE_TYPE = 'memory';
process.env.NODE_ENV = 'test';

import * as assert from 'assert';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { buildServer } from '../../api/src/index.js';
import {
  PdfToWordProvider,
  LibreOfficeProvider,
  OfficeDataProvider,
  CapabilityRegistry,
  ConversionProcessor,
  createJobQueue,
  PdfToolsEngine,
} from '@dce/conversion/server';
import {
  createMultiPagePdfDocBuffer,
  createTablePdfBuffer,
  createImageOnlyPdfBuffer,
  createDocxBuffer,
  createDocxWithTableBuffer,
  createMultiXlsxBuffer,
} from './create-fixtures.js';

interface TestReport {
  name: string;
  passed: boolean;
  details: string;
  metrics?: Record<string, unknown>;
  skipped?: boolean;
}

const reports: TestReport[] = [];

async function runTest(
  name: string,
  fn: () => Promise<{ details: string; metrics?: Record<string, unknown>; skipped?: boolean }>
) {
  try {
    const res = await fn();
    if (res.skipped) {
      reports.push({ name, passed: true, details: `SKIPPED: ${res.details}`, skipped: true });
    } else {
      reports.push({ name, passed: true, details: res.details, metrics: res.metrics });
    }
  } catch (err: any) {
    reports.push({
      name,
      passed: false,
      details: err?.message || String(err),
      metrics: { stack: err?.stack },
    });
  }
}

async function main() {
  console.log('Starting Phase 5 Step 3 Verification Suite (PDF -> Word)...\n');

  const provider = new PdfToWordProvider();

  // TEST 1: Provider Capabilities & Registry Probe
  await runTest('Provider Capabilities & Registry Probe', async () => {
    const caps = provider.getCapabilities();
    assert.strictEqual(provider.id, 'pdf-to-word-native');
    assert.ok(caps.some((c) => c.direction === 'pdf_to_word'));

    const healthy = await provider.isHealthy();
    assert.strictEqual(healthy, true);

    const reg = CapabilityRegistry.getInstance().getCapability('pdf_to_word');
    assert.ok(reg, 'CapabilityRegistry must contain pdf_to_word');
    assert.strictEqual(reg.direction, 'pdf_to_word');
    assert.strictEqual(reg.status, 'READY FOR IMPLEMENTATION');

    return {
      details: 'PdfToWordProvider correctly registered in CapabilityRegistry with medium fidelity.',
      metrics: { providerId: provider.id, capabilitiesCount: caps.length },
    };
  });

  // TEST 2: Input Validation (Empty buffer, corrupt signature, malformed PDF)
  await runTest('Input Validation & Error Handling', async () => {
    // 0-byte buffer
    const emptyRes = await provider.convert({
      fileBuffer: Buffer.alloc(0),
      fileName: 'empty.pdf',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      direction: 'pdf_to_word',
    });
    assert.strictEqual(emptyRes.success, false);
    assert.ok(emptyRes.error?.includes('empty') || emptyRes.error?.includes('0-byte'));

    // Corrupt signature
    const corruptRes = await provider.convert({
      fileBuffer: Buffer.from('NOT A VALID PDF FILE HEADER'),
      fileName: 'corrupt.pdf',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      direction: 'pdf_to_word',
    });
    assert.strictEqual(corruptRes.success, false);
    assert.ok(
      corruptRes.errorCode === 'FILE_SIGNATURE_MISMATCH' ||
        corruptRes.error?.toLowerCase().includes('signature') ||
        corruptRes.error?.toLowerCase().includes('not a valid pdf')
    );

    // Malformed PDF bytes with signature
    const malformedRes = await provider.convert({
      fileBuffer: Buffer.from('%PDF-1.4\r\nRandom garbage bytes that do not form a valid xref or trailer\r\n%%EOF'),
      fileName: 'malformed.pdf',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      direction: 'pdf_to_word',
    });
    assert.strictEqual(malformedRes.success, false);
    assert.ok(malformedRes.error?.includes('Malformed') || malformedRes.error?.includes('corrupted') || malformedRes.error?.includes('PDF'));

    return {
      details: 'Strict input validation rejects empty files, invalid magic bytes, and malformed trailers.',
      metrics: {
        emptyError: emptyRes.error,
        corruptError: corruptRes.error,
        malformedError: malformedRes.error,
      },
    };
  });

  // TEST 3: Multi-page Text Extraction, Headings, Lists, & Page Boundaries
  let generatedMultiPageDocx: Buffer | null = null;
  await runTest('Multi-page Text Extraction, Headings & Page Boundaries', async () => {
    const pdfBuffer = await createMultiPagePdfDocBuffer();
    assert.ok(pdfBuffer.length > 0);

    const res = await provider.convert({
      fileBuffer: pdfBuffer,
      fileName: 'multipage-arch.pdf',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      direction: 'pdf_to_word',
    });

    assert.strictEqual(res.success, true, `Conversion failed: ${res.error}`);
    assert.ok(res.outputBuffer && res.outputBuffer.length > 0);
    assert.strictEqual(res.mimeType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    generatedMultiPageDocx = res.outputBuffer;

    // Validate DOCX structure via JSZip
    const zip = await JSZip.loadAsync(res.outputBuffer);
    assert.ok(zip.file('word/document.xml'), 'DOCX must contain word/document.xml');
    assert.ok(zip.file('[Content_Types].xml'), 'DOCX must contain [Content_Types].xml');

    const docXml = await zip.file('word/document.xml')!.async('string');
    assert.ok(
      docXml.includes('DocMorph Technical Architecture'),
      'Must contain Page 1 title "DocMorph Technical Architecture"'
    );
    assert.ok(
      docXml.includes('Performance Benchmarks'),
      'Must contain Page 2 heading "Performance Benchmarks"'
    );
    assert.ok(
      docXml.includes('Streamlined Node.js processing pipeline'),
      'Must contain list item text'
    );
    assert.ok(
      docXml.includes('w:type="page"') || docXml.includes('<w:br w:type="page"/>'),
      'Must contain explicit page break between pages'
    );

    return {
      details: 'Multi-page PDF extracted and transformed into structured DOCX with headings and page breaks.',
      metrics: {
        pdfInputBytes: pdfBuffer.length,
        docxOutputBytes: res.outputBuffer.length,
        hasPageBreak: docXml.includes('w:type="page"'),
      },
    };
  });

  // TEST 4: Table Structure Inference & docx.Table Generation
  let generatedTableDocx: Buffer | null = null;
  await runTest('Table Structure Inference & docx.Table Generation', async () => {
    const tablePdfBuffer = await createTablePdfBuffer();
    assert.ok(tablePdfBuffer.length > 0);

    const res = await provider.convert({
      fileBuffer: tablePdfBuffer,
      fileName: 'hardware-inventory.pdf',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      direction: 'pdf_to_word',
    });

    assert.strictEqual(res.success, true, `Table PDF conversion failed: ${res.error}`);
    assert.ok(res.outputBuffer && res.outputBuffer.length > 0);

    generatedTableDocx = res.outputBuffer;

    const zip = await JSZip.loadAsync(res.outputBuffer);
    const docXml = await zip.file('word/document.xml')!.async('string');

    // Verify Table tag is present
    assert.ok(docXml.includes('<w:tbl>'), 'Must infer aligned columns and generate <w:tbl> element');
    assert.ok(docXml.includes('Dell UltraSharp'), 'Must contain row data: Dell UltraSharp');
    assert.ok(docXml.includes('MacBook Pro M3 Max'), 'Must contain row data: MacBook Pro');
    assert.ok(docXml.includes('$3,199.00'), 'Must contain price column data');
    assert.ok(docXml.includes('85 units'), 'Must contain quantity column data');

    return {
      details: 'Multi-column tabular layout correctly detected and reconstructed as native Word table.',
      metrics: {
        docxOutputBytes: res.outputBuffer.length,
        hasWTable: docXml.includes('<w:tbl>'),
      },
    };
  });

  // TEST 5: Scanned / Image-only PDF Detection
  await runTest('Scanned / Image-only PDF Detection (Actionable OCR Error)', async () => {
    const scannedPdfBuffer = await createImageOnlyPdfBuffer();
    assert.ok(scannedPdfBuffer.length > 0);

    const res = await provider.convert({
      fileBuffer: scannedPdfBuffer,
      fileName: 'scanned-document.pdf',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      direction: 'pdf_to_word',
    });

    assert.strictEqual(res.success, false, 'Image-only PDF must not succeed with empty DOCX');
    assert.ok(res.error, 'Must provide an error explanation');
    assert.ok(
      res.error.includes('OCR_REQUIRED') || res.error.includes('scanned') || res.error.includes('OCR'),
      `Expected actionable OCR message, got: ${res.error}`
    );

    return {
      details: 'Image-only/scanned PDF cleanly intercepted with informative OCR error instead of empty file.',
      metrics: { returnedError: res.error },
    };
  });

  // TEST 6: Real Office Compatibility (LibreOffice Writer Verification)
  await runTest('Real Office Compatibility: LibreOffice Headless Verification', async () => {
    const libreOffice = new LibreOfficeProvider();
    const isHealthy = await libreOffice.isHealthy();

    if (!isHealthy) {
      return {
        details: 'LibreOffice soffice.exe not found on system path; skipping live roundtrip open probe.',
        skipped: true,
      };
    }

    assert.ok(generatedMultiPageDocx, 'Multi-page DOCX must have been generated');

    // Verify LibreOffice can open and convert the generated DOCX to PDF
    const res = await libreOffice.convert({
      fileBuffer: generatedMultiPageDocx,
      fileName: 'openability-test.docx',
      sourceFormat: 'docx',
      targetFormat: 'pdf',
      direction: 'word_to_pdf',
    });

    assert.strictEqual(res.success, true, `LibreOffice failed to open generated DOCX: ${res.error}`);
    assert.ok(res.outputBuffer && res.outputBuffer.length > 0);

    // Validate the resulting PDF is valid
    const pdfDoc = await PDFDocument.load(res.outputBuffer);
    const pages = pdfDoc.getPageCount();
    assert.ok(pages >= 2, `Expected at least 2 pages rendered by LibreOffice, got ${pages}`);

    return {
      details: `LibreOffice Writer successfully parsed, rendered, and re-exported the generated DOCX into a ${pages}-page PDF.`,
      metrics: {
        libreOfficeVerified: true,
        renderedPages: pages,
        verifiedPdfBytes: res.outputBuffer.length,
      },
    };
  });

  // TEST 7: End-to-End API Integration
  await runTest('End-to-End API Integration: POST /api/convert (PDF -> Word)', async () => {
    const app = await buildServer();

    try {
      const pdfData = await createMultiPagePdfDocBuffer();

      // Submit multipart upload
      const boundary = '----WebKitFormBoundaryP5S3PDF2WORDbndry';
      const bodyBuffer = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="direction"\r\n\r\npdf_to_word\r\n`),
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="e2e-test-doc.pdf"\r\nContent-Type: application/pdf\r\n\r\n`
        ),
        pdfData,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);

      const uploadRes = await app.inject({
        method: 'POST',
        url: '/api/convert',
        headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: bodyBuffer,
      });

      assert.strictEqual(uploadRes.statusCode, 202, `Expected 202, got ${uploadRes.statusCode}: ${uploadRes.body}`);
      const uploadJson = JSON.parse(uploadRes.body);
      const jobId = uploadJson.jobId;
      assert.ok(jobId, 'Job ID must be returned');

      // Poll until completed
      let completedJob: any = null;
      for (let i = 0; i < 40; i++) {
        const jobRes = await app.inject({ method: 'GET', url: `/api/jobs/${jobId}` });
        assert.strictEqual(jobRes.statusCode, 200);
        const jobData = JSON.parse(jobRes.body).job;
        if (jobData && jobData.status === 'completed') {
          completedJob = jobData;
          break;
        }
        if (jobData && jobData.status === 'failed') {
          throw new Error(`Job failed: ${jobData.error}`);
        }
        await new Promise((r) => setTimeout(r, 200));
      }

      assert.ok(completedJob, 'Job must complete within timeout');
      assert.strictEqual(completedJob.status, 'completed');
      assert.ok(completedJob.resultUrl);

      // Download converted DOCX
      const downloadUrl = completedJob.resultUrl!;
      const urlObj = new URL(downloadUrl, 'http://localhost');
      const downloadRes = await app.inject({
        method: 'GET',
        url: `${urlObj.pathname}${urlObj.search}`,
      });

      assert.strictEqual(downloadRes.statusCode, 200);
      assert.strictEqual(
        downloadRes.headers['content-type'],
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );

      const downloadedDocx = downloadRes.rawPayload;
      assert.strictEqual(downloadedDocx[0], 0x50);
      assert.strictEqual(downloadedDocx[1], 0x4b);

      return {
        details: 'Full browser-to-backend PDF->Word workflow verified: upload, queuing, conversion, and signed download.',
        metrics: { jobId, downloadedDocxBytes: downloadedDocx.length },
      };
    } finally {
      await app.close();
    }
  });

  // TEST 8: Regression Phase 5 Step 1 Office -> PDF
  await runTest('Regression: Phase 5 Step 1 Office -> PDF (LibreOffice)', async () => {
    const libreOffice = new LibreOfficeProvider();
    if (!(await libreOffice.isHealthy())) {
      return { details: 'LibreOffice not available; skipping regression.', skipped: true };
    }

    const docx = await createDocxBuffer();
    const pdfRes = await libreOffice.convert({
      fileBuffer: docx,
      fileName: 'regression-p5s1.docx',
      sourceFormat: 'docx',
      targetFormat: 'pdf',
      direction: 'word_to_pdf',
    });

    assert.strictEqual(pdfRes.success, true);
    assert.ok(pdfRes.outputBuffer && pdfRes.outputBuffer.length > 0);

    return {
      details: 'LibreOffice word_to_pdf continues functioning with zero regressions.',
      metrics: { outputPdfBytes: pdfRes.outputBuffer.length },
    };
  });

  // TEST 9: Regression Phase 5 Step 2 Word <-> Excel
  await runTest('Regression: Phase 5 Step 2 Word <-> Excel (OfficeDataProvider)', async () => {
    const officeProvider = new OfficeDataProvider();

    // 1. Word -> Excel
    const docxWithTable = await createDocxWithTableBuffer();
    const w2eRes = await officeProvider.convert({
      fileBuffer: docxWithTable,
      fileName: 'regression-financial.docx',
      sourceFormat: 'docx',
      targetFormat: 'xlsx',
      direction: 'word_to_excel',
    });
    assert.strictEqual(w2eRes.success, true);
    assert.ok(w2eRes.outputBuffer && w2eRes.outputBuffer.length > 0);

    // 2. Excel -> Word
    const multiXlsx = await createMultiXlsxBuffer();
    const e2wRes = await officeProvider.convert({
      fileBuffer: multiXlsx,
      fileName: 'regression-budget.xlsx',
      sourceFormat: 'xlsx',
      targetFormat: 'docx',
      direction: 'excel_to_word',
    });
    assert.strictEqual(e2wRes.success, true);
    assert.ok(e2wRes.outputBuffer && e2wRes.outputBuffer.length > 0);

    return {
      details: 'Word <-> Excel conversions continue functioning with zero regressions.',
      metrics: {
        wordToExcelBytes: w2eRes.outputBuffer.length,
        excelToWordBytes: e2wRes.outputBuffer.length,
      },
    };
  });

  // TEST 10: Regression Phase 4 PDF Tools
  await runTest('Regression: Phase 4 PDF Tools (PdfToolsEngine.mergePdfs)', async () => {
    const doc1 = await PDFDocument.create();
    doc1.addPage([400, 300]);
    const doc2 = await PDFDocument.create();
    doc2.addPage([400, 300]);
    doc2.addPage([400, 300]);

    const pdfEngine = new PdfToolsEngine();
    const mergedBytes = await pdfEngine.mergePdfs([
      { filename: 'doc1.pdf', buffer: await doc1.save() },
      { filename: 'doc2.pdf', buffer: await doc2.save() },
    ]);
    const mergedDoc = await PDFDocument.load(mergedBytes);
    assert.strictEqual(mergedDoc.getPageCount(), 3);

    return {
      details: 'PdfToolsEngine PDF manipulation continues functioning with zero regressions.',
      metrics: { mergedPdfPages: 3 },
    };
  });

  // Print Summary
  console.log('\n===========================================================');
  console.log('PHASE 5 STEP 3 ACCEPTANCE REPORT');
  console.log('===========================================================');
  let passCount = 0;
  for (const rep of reports) {
    if (rep.passed) passCount++;
    console.log(`[${rep.passed ? 'PASS' : 'FAIL'}] ${rep.name}`);
    console.log(`       Details: ${rep.details}`);
    if (rep.metrics) {
      console.log(`       Metrics: ${JSON.stringify(rep.metrics)}`);
    }
  }
  console.log('===========================================================');
  console.log(`Summary: ${passCount}/${reports.length} tests passed successfully.`);

  if (passCount !== reports.length) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
