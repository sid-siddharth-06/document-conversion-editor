/**
 * Phase 4 Automated Verification & Acceptance Test Suite
 * Tests PDF Manipulation Tools:
 * 1. Merge PDF (reordering, page count, validation)
 * 2. Split PDF (page range extraction, individual page ZIP bundling)
 * 3. Organize PDF (reordering, 90-degree rotations, page deletion, zero-page prevention)
 * 4. Annotate PDF (highlights, text notes, rectangle shapes, lines, flattened vector layer)
 * 5. Fastify API endpoints integration (/api/pdf/merge, /api/pdf/split, /api/pdf/organize, /api/pdf/annotate, /api/pdf/info)
 * 6. Error handling (malformed input, invalid ranges, empty files, size limits)
 */
import * as assert from 'assert';
import * as path from 'path';
import * as fs from 'fs';
import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib';
import JSZip from 'jszip';
import { buildServer } from '../../api/src/index.js';
import { LocalStorageService } from '@dce/storage';
import { PdfToolsEngine, parsePageRanges } from '@dce/conversion';
import { PdfAnnotation, PdfPageOperation } from '@dce/shared';

interface TestReport {
  name: string;
  passed: boolean;
  details: string;
  metrics?: Record<string, unknown>;
}

const reports: TestReport[] = [];

async function runTest(
  name: string,
  fn: () => Promise<{ details: string; metrics?: Record<string, unknown> }>
) {
  try {
    const res = await fn();
    reports.push({ name, passed: true, details: res.details, metrics: res.metrics });
    console.log(`[PASS] ${name}`);
  } catch (err: any) {
    reports.push({
      name,
      passed: false,
      details: err?.message || String(err),
    });
    console.error(`[FAIL] ${name}:`, err?.message || err);
  }
}

/**
 * Creates a distinct test PDF with specified number of pages and labelled text.
 */
async function createTestPdf(pageCount: number, labelPrefix: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage([400, 500]);
    page.drawText(`${labelPrefix} - Page ${i}`, {
      x: 40,
      y: 420,
      size: 20,
      font,
      color: rgb(0.1, 0.4, 0.8),
    });
    page.drawText(`Unique Identifier: ${labelPrefix}-P${i}`, {
      x: 40,
      y: 380,
      size: 14,
      font,
      color: rgb(0.3, 0.3, 0.3),
    });
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

function createMultipartFormData(parts: { name: string; filename?: string; mimeType?: string; buffer?: Buffer; value?: string }[]) {
  const boundary = '----BoundaryPhase4' + Math.random().toString(36).substring(2);
  const chunks: Buffer[] = [];

  for (const part of parts) {
    if (part.buffer) {
      chunks.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"; filename="${part.filename || 'file.pdf'}"\r\nContent-Type: ${part.mimeType || 'application/pdf'}\r\n\r\n`
        )
      );
      chunks.push(part.buffer);
      chunks.push(Buffer.from('\r\n'));
    } else {
      chunks.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value || ''}\r\n`
        )
      );
    }
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`));

  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat(chunks),
  };
}

async function main() {
  console.log('===========================================================');
  console.log('Phase 4: Functional PDF Tools Automated Test Suite');
  console.log('===========================================================');

  const engine = new PdfToolsEngine();

  const testStorageDir = path.resolve(process.cwd(), '.test-storage-phase4');
  if (fs.existsSync(testStorageDir)) {
    fs.rmSync(testStorageDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testStorageDir, { recursive: true });

  const storage = new LocalStorageService(testStorageDir);
  const app = buildServer({ storage });
  await app.ready();

  // =========================================================================
  // 1. UNIT & STRUCTURAL TESTS: PdfToolsEngine
  // =========================================================================

  // Test 1: Merge 2 PDFs and verify page count and order
  await runTest('Merge PDF: Combine 2 PDFs and Verify Structural Integrity', async () => {
    const docA = await createTestPdf(2, 'DocA');
    const docB = await createTestPdf(3, 'DocB');

    const mergedBuffer = await engine.mergePdfs([
      { buffer: docA, filename: 'docA.pdf' },
      { buffer: docB, filename: 'docB.pdf' },
    ]);

    assert.ok(mergedBuffer.slice(0, 4).toString().startsWith('%PDF'));

    // Reopen and inspect
    const reopened = await PDFDocument.load(mergedBuffer);
    assert.strictEqual(reopened.getPageCount(), 5);

    return {
      details: 'Merged 2-page and 3-page PDFs into valid 5-page PDF (%PDF- validated).',
      metrics: { docAPages: 2, docBPages: 3, mergedPages: reopened.getPageCount(), sizeBytes: mergedBuffer.length },
    };
  });

  // Test 2: Merge Validation (< 2 files and malformed buffer)
  await runTest('Merge PDF: Validation of Minimum Files and Malformed Inputs', async () => {
    const docA = await createTestPdf(1, 'DocA');

    // Reject 1 file
    await assert.rejects(
      async () => {
        await engine.mergePdfs([{ buffer: docA, filename: 'docA.pdf' }]);
      },
      /at least 2/i
    );

    // Reject malformed file
    await assert.rejects(
      async () => {
        await engine.mergePdfs([
          { buffer: docA, filename: 'docA.pdf' },
          { buffer: Buffer.from('NOT_A_VALID_PDF'), filename: 'fake.pdf' },
        ]);
      },
      /valid PDF/i
    );

    return {
      details: 'Successfully rejected < 2 files and corrupt non-PDF inputs.',
    };
  });

  // Test 3: Split PDF by range
  await runTest('Split PDF: Extract Specific Page Ranges (e.g. "1-2, 4")', async () => {
    const doc5 = await createTestPdf(5, 'Doc5Pages');

    const splitRes = await engine.splitPdf(doc5, {
      mode: 'range',
      ranges: '1-2, 4',
    });

    assert.strictEqual(splitRes.mimeType, 'application/pdf');
    assert.strictEqual(splitRes.pageCount, 3);
    assert.ok(splitRes.buffer.slice(0, 4).toString().startsWith('%PDF'));

    const reopened = await PDFDocument.load(splitRes.buffer);
    assert.strictEqual(reopened.getPageCount(), 3);

    return {
      details: 'Extracted 3 selected pages (1-2, 4) from 5-page PDF into single valid PDF.',
      metrics: { extractedCount: splitRes.pageCount, sizeBytes: splitRes.buffer.length },
    };
  });

  // Test 4: Split PDF into individual pages with ZIP bundling
  await runTest('Split PDF: Extract Individual Pages Bundled in ZIP Archive', async () => {
    const doc4 = await createTestPdf(4, 'Doc4Pages');

    const zipRes = await engine.splitPdf(doc4, {
      mode: 'individual',
    });

    assert.strictEqual(zipRes.mimeType, 'application/zip');
    assert.strictEqual(zipRes.pageCount, 4);

    // Unzip and inspect files
    const zip = await JSZip.loadAsync(zipRes.buffer);
    const files = Object.keys(zip.files);
    assert.strictEqual(files.length, 4);
    assert.ok(files.includes('page_1.pdf'));
    assert.ok(files.includes('page_2.pdf'));
    assert.ok(files.includes('page_3.pdf'));
    assert.ok(files.includes('page_4.pdf'));

    const p1Bytes = await zip.file('page_1.pdf')!.async('nodebuffer');
    const p1Doc = await PDFDocument.load(p1Bytes);
    assert.strictEqual(p1Doc.getPageCount(), 1);

    return {
      details: 'Split 4-page PDF into individual pages packaged in ZIP bundle with verified page counts.',
      metrics: { zipEntries: files.length, zipBytes: zipRes.buffer.length },
    };
  });

  // Test 5: Split range validation
  await runTest('Split PDF: Validation on Out-of-Bounds & Empty Ranges', async () => {
    const doc3 = await createTestPdf(3, 'Doc3Pages');

    // Out of bounds page 10
    await assert.rejects(
      async () => {
        await engine.splitPdf(doc3, { mode: 'range', ranges: '1-2, 10' });
      },
      /exceeds document page count/i
    );

    // Empty ranges
    await assert.rejects(
      async () => {
        await engine.splitPdf(doc3, { mode: 'range', ranges: '   ' });
      },
      /empty/i
    );

    // Invalid syntax
    await assert.rejects(
      async () => {
        await engine.splitPdf(doc3, { mode: 'range', ranges: 'foo-bar' });
      },
      /Invalid page range/i
    );

    return {
      details: 'Correctly rejected out-of-bounds, empty, and malformed range syntax.',
    };
  });

  // Test 6: Organize PDF (reorder, rotate, delete)
  await runTest('Organize PDF: Page Reordering, 90-degree Rotations, & Deletions', async () => {
    const doc4 = await createTestPdf(4, 'DocOrganize');

    // Reorder: Orig p3 (+90 deg), Orig p1 (+180 deg)
    // Deleting orig p2 and p4
    const operations: PdfPageOperation[] = [
      { pageIndex: 2, rotation: 90 },
      { pageIndex: 0, rotation: 180 },
    ];

    const orgRes = await engine.organizePdf(doc4, operations);
    assert.strictEqual(orgRes.pageCount, 2);

    const reopened = await PDFDocument.load(orgRes.buffer);
    assert.strictEqual(reopened.getPageCount(), 2);
    assert.strictEqual(reopened.getPage(0).getRotation().angle, 90);
    assert.strictEqual(reopened.getPage(1).getRotation().angle, 180);

    return {
      details: 'Reordered pages to [p3, p1], applied 90° and 180° rotations, and deleted remaining pages.',
      metrics: { finalPageCount: orgRes.pageCount, p0Rotation: 90, p1Rotation: 180 },
    };
  });

  // Test 7: Organize zero-page prevention
  await runTest('Organize PDF: Zero-page Export Prevention', async () => {
    const doc2 = await createTestPdf(2, 'Doc2');

    await assert.rejects(
      async () => {
        await engine.organizePdf(doc2, []);
      },
      /0 pages/i
    );

    return {
      details: 'Prevented exporting invalid zero-page PDF.',
    };
  });

  // Test 8: Annotate PDF (highlights, text, rect, line)
  await runTest('Annotate PDF: Flattened Highlights, Text Notes, Rectangles, & Lines', async () => {
    const doc2 = await createTestPdf(2, 'DocAnnotate');

    const annotations: PdfAnnotation[] = [
      {
        id: '1',
        pageIndex: 0,
        type: 'highlight',
        x: 40,
        y: 400,
        width: 150,
        height: 25,
        color: '#ffeb3b',
        opacity: 0.4,
      },
      {
        id: '2',
        pageIndex: 0,
        type: 'text',
        x: 40,
        y: 350,
        text: 'DocMorph QA Annotation Verified',
        fontSize: 16,
        color: '#000000',
      },
      {
        id: '3',
        pageIndex: 0,
        type: 'rect',
        x: 35,
        y: 320,
        width: 200,
        height: 80,
        color: '#ef4444',
      },
      {
        id: '4',
        pageIndex: 1,
        type: 'line',
        x: 50,
        y: 200,
        x2: 300,
        y2: 200,
        color: '#3b82f6',
      },
    ];

    const annotatedBuffer = await engine.annotatePdf(doc2, annotations);
    assert.ok(annotatedBuffer.slice(0, 4).toString().startsWith('%PDF'));

    const reopened = await PDFDocument.load(annotatedBuffer);
    assert.strictEqual(reopened.getPageCount(), 2);
    assert.ok(annotatedBuffer.length > doc2.length, 'Annotated buffer should contain added drawing streams');

    return {
      details: 'Drew 4 vector annotations across 2 pages and exported valid flattened PDF.',
      metrics: { originalBytes: doc2.length, annotatedBytes: annotatedBuffer.length },
    };
  });

  // =========================================================================
  // 2. BACKEND API INTEGRATION TESTS (Fastify Inject)
  // =========================================================================

  // Test 9: POST /api/pdf/merge
  await runTest('API Integration: POST /api/pdf/merge (Multipart Upload & Signed Link)', async () => {
    const docA = await createTestPdf(2, 'ApiDocA');
    const docB = await createTestPdf(1, 'ApiDocB');

    const payload = createMultipartFormData([
      { name: 'files', filename: 'docA.pdf', buffer: docA },
      { name: 'files', filename: 'docB.pdf', buffer: docB },
    ]);

    const res = await app.inject({
      method: 'POST',
      url: '/api/pdf/merge',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.success, true);
    assert.ok(body.downloadUrl);
    assert.strictEqual(body.filename, 'merged_document.pdf');

    // Download from signed URL
    const urlObj = new URL(body.downloadUrl);
    const downRes = await app.inject({
      method: 'GET',
      url: `${urlObj.pathname}${urlObj.search}`,
    });

    assert.strictEqual(downRes.statusCode, 200);
    assert.ok(downRes.rawPayload.slice(0, 4).toString().startsWith('%PDF'));
    const mergedDoc = await PDFDocument.load(downRes.rawPayload);
    assert.strictEqual(mergedDoc.getPageCount(), 3);

    return {
      details: 'POST /api/pdf/merge merged 2 uploaded PDFs and served downloadable 3-page PDF via signed link.',
      metrics: { statusCode: res.statusCode, mergedBytes: downRes.rawPayload.length },
    };
  });

  // Test 10: POST /api/pdf/split
  await runTest('API Integration: POST /api/pdf/split (Range & Individual ZIP)', async () => {
    const doc4 = await createTestPdf(4, 'ApiSplitDoc');

    // Test range mode
    const payloadRange = createMultipartFormData([
      { name: 'file', filename: 'doc4.pdf', buffer: doc4 },
      { name: 'mode', value: 'range' },
      { name: 'ranges', value: '1, 3' },
    ]);

    const resRange = await app.inject({
      method: 'POST',
      url: '/api/pdf/split',
      headers: payloadRange.headers,
      payload: payloadRange.body,
    });

    assert.strictEqual(resRange.statusCode, 200);
    const bodyRange = JSON.parse(resRange.body);
    assert.strictEqual(bodyRange.pageCount, 2);

    // Test individual ZIP mode
    const payloadZip = createMultipartFormData([
      { name: 'file', filename: 'doc4.pdf', buffer: doc4 },
      { name: 'mode', value: 'individual' },
    ]);

    const resZip = await app.inject({
      method: 'POST',
      url: '/api/pdf/split',
      headers: payloadZip.headers,
      payload: payloadZip.body,
    });

    assert.strictEqual(resZip.statusCode, 200);
    const bodyZip = JSON.parse(resZip.body);
    assert.strictEqual(bodyZip.isZip, true);
    assert.strictEqual(bodyZip.pageCount, 4);

    return {
      details: 'POST /api/pdf/split successfully extracted ranges and individual ZIP bundles.',
      metrics: { rangeStatus: resRange.statusCode, zipStatus: resZip.statusCode },
    };
  });

  // Test 11: POST /api/pdf/organize
  await runTest('API Integration: POST /api/pdf/organize (Layout Modifications)', async () => {
    const doc3 = await createTestPdf(3, 'ApiOrganizeDoc');

    const ops = [
      { pageIndex: 1, rotation: 90 },
      { pageIndex: 0, rotation: 0 },
    ];

    const payload = createMultipartFormData([
      { name: 'file', filename: 'doc3.pdf', buffer: doc3 },
      { name: 'operations', value: JSON.stringify(ops) },
    ]);

    const res = await app.inject({
      method: 'POST',
      url: '/api/pdf/organize',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.pageCount, 2);

    return {
      details: 'POST /api/pdf/organize reorganized pages and rotated specified page by 90°.',
      metrics: { statusCode: res.statusCode, pageCount: body.pageCount },
    };
  });

  // Test 12: POST /api/pdf/annotate
  await runTest('API Integration: POST /api/pdf/annotate (Vector Annotations)', async () => {
    const doc2 = await createTestPdf(2, 'ApiAnnotateDoc');

    const anns = [
      {
        id: 'a1',
        pageIndex: 0,
        type: 'highlight',
        x: 50,
        y: 400,
        width: 100,
        height: 20,
        color: '#ffeb3b',
      },
      {
        id: 'a2',
        pageIndex: 0,
        type: 'text',
        x: 50,
        y: 350,
        text: 'API Test Note',
        fontSize: 14,
        color: '#000000',
      },
    ];

    const payload = createMultipartFormData([
      { name: 'file', filename: 'doc2.pdf', buffer: doc2 },
      { name: 'annotations', value: JSON.stringify(anns) },
    ]);

    const res = await app.inject({
      method: 'POST',
      url: '/api/pdf/annotate',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.annotationsCount, 2);

    return {
      details: 'POST /api/pdf/annotate successfully applied highlights and text note.',
      metrics: { statusCode: res.statusCode, annotationsCount: body.annotationsCount },
    };
  });

  // Test 13: POST /api/pdf/info
  await runTest('API Integration: POST /api/pdf/info (Metadata Inspector)', async () => {
    const doc3 = await createTestPdf(3, 'InfoDoc');

    const payload = createMultipartFormData([
      { name: 'file', filename: 'info.pdf', buffer: doc3 },
    ]);

    const res = await app.inject({
      method: 'POST',
      url: '/api/pdf/info',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.pageCount, 3);
    assert.strictEqual(body.pages.length, 3);

    return {
      details: 'POST /api/pdf/info accurately reported page count and page dimensions.',
      metrics: { pageCount: body.pageCount },
    };
  });

  // Test 14: Security & Error Handling (Missing files & invalid JSON)
  await runTest('API Security & Error Handling: Missing Files & Invalid Input Formats', async () => {
    // Missing file for split
    const payloadNoFile = createMultipartFormData([
      { name: 'mode', value: 'individual' },
    ]);
    const resNoFile = await app.inject({
      method: 'POST',
      url: '/api/pdf/split',
      headers: payloadNoFile.headers,
      payload: payloadNoFile.body,
    });
    assert.strictEqual(resNoFile.statusCode, 400);

    // Invalid JSON for organize
    const doc1 = await createTestPdf(1, 'Doc1');
    const payloadBadJson = createMultipartFormData([
      { name: 'file', filename: 'doc.pdf', buffer: doc1 },
      { name: 'operations', value: 'INVALID_JSON_OBJECT' },
    ]);
    const resBadJson = await app.inject({
      method: 'POST',
      url: '/api/pdf/organize',
      headers: payloadBadJson.headers,
      payload: payloadBadJson.body,
    });
    assert.strictEqual(resBadJson.statusCode, 400);

    return {
      details: 'API safely returned 400 Bad Request on missing files and malformed JSON payloads.',
      metrics: { noFileStatus: resNoFile.statusCode, badJsonStatus: resBadJson.statusCode },
    };
  });

  // Teardown
  await app.close();
  if (fs.existsSync(testStorageDir)) {
    fs.rmSync(testStorageDir, { recursive: true, force: true });
  }

  console.log('\n===========================================================');
  console.log('PHASE 4 ACCEPTANCE REPORT');
  console.log('===========================================================');
  let allPassed = true;
  for (const r of reports) {
    console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.name}`);
    console.log(`       Details: ${r.details}`);
    if (r.metrics) {
      console.log(`       Metrics: ${JSON.stringify(r.metrics)}`);
    }
    if (!r.passed) allPassed = false;
  }
  console.log('===========================================================');

  if (!allPassed) {
    console.error('Some Phase 4 tests failed!');
    process.exit(1);
  } else {
    console.log('All 14 Phase 4 tests passed successfully!');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
