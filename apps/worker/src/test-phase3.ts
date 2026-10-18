/**
 * Phase 3 Automated Verification & Acceptance Test Suite
 * Tests frontend contracts, capability handling, upload, polling, conversion,
 * download, paused direction handling, and Docker offline error messaging.
 */
import * as assert from 'assert';
import * as path from 'path';
import * as fs from 'fs';
import { buildServer } from '../../api/src/index.js';
import {
  CapabilityRegistry,
  MemoryJobQueue,
  createJobQueue,
} from '@dce/conversion/server';
import { LocalStorageService } from '@dce/storage';
import { ConversionDirection, DocumentFormat } from '@dce/shared';
import { CONVERSION_TOOLS } from '../../web/src/utils/toolsConfig.js';
import { formatBytes, getFileExtension } from '../../web/src/utils/formatters.js';

function createMultipartPayload(direction: string, filename: string, mime: string, fileBuffer: Buffer) {
  const boundary = '----Boundary' + Math.random().toString(36).substring(2);
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="direction"\r\n\r\n${direction}\r\n--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`
    ),
    fileBuffer,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body,
  };
}

function createMultipartPayloadFileFirst(direction: string, filename: string, mime: string, fileBuffer: Buffer) {
  const boundary = '----Boundary' + Math.random().toString(36).substring(2);
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`
    ),
    fileBuffer,
    Buffer.from(
      `\r\n--${boundary}\r\nContent-Disposition: form-data; name="direction"\r\n\r\n${direction}\r\n--${boundary}--\r\n`
    ),
  ]);
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body,
  };
}

function createMultipartPayloadWithoutDirection(filename: string, mime: string, fileBuffer: Buffer) {
  const boundary = '----Boundary' + Math.random().toString(36).substring(2);
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`
    ),
    fileBuffer,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body,
  };
}

function createMultipartPayloadWithoutFile(direction: string) {
  const boundary = '----Boundary' + Math.random().toString(36).substring(2);
  const body = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="direction"\r\n\r\n${direction}\r\n--${boundary}--\r\n`
  );
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body,
  };
}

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

async function main() {
  console.log('===========================================================');
  console.log('Phase 3 Automated Verification & Acceptance Test Suite');
  console.log('===========================================================');

  const testStorageDir = path.resolve(process.cwd(), '.test-storage-phase3');
  if (fs.existsSync(testStorageDir)) {
    fs.rmSync(testStorageDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testStorageDir, { recursive: true });

  const storage = new LocalStorageService(testStorageDir);

  const queue = new MemoryJobQueue();
  const app = buildServer({ storage, queue });
  await app.ready();

  // Test 1: Capabilities & System Status Endpoint
  await runTest('API Capabilities & Dynamic Engine Status Contract', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/capabilities',
    });

    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.capabilities));
    assert.strictEqual(body.capabilities.length, 13);
    assert.ok(typeof body.systemStatus === 'object');
    assert.strictEqual(typeof body.systemStatus.gotenbergOnline, 'boolean');

    return {
      details: `Successfully fetched all 13 registered capabilities. Gotenberg status: ${
        body.systemStatus.gotenbergOnline ? 'online' : 'offline (expected)'
      }.`,
      metrics: { capabilitiesCount: body.capabilities.length, gotenbergOnline: body.systemStatus.gotenbergOnline },
    };
  });

  // Test 2: Tools Configuration & Client-Side Mapping
  await runTest('Client-Side Tool Registry & Metadata Consistency', async () => {
    assert.ok(CONVERSION_TOOLS.length >= 13);
    const registry = CapabilityRegistry.getInstance();

    for (const tool of CONVERSION_TOOLS) {
      const cap = registry.getCapability(tool.direction);
      assert.ok(cap, `Tool ${tool.id} has no registered capability in registry!`);
      assert.ok(tool.acceptedExtensions.length > 0, `Tool ${tool.id} has no accepted extensions!`);
      assert.ok(tool.title, `Tool ${tool.id} has no title!`);
      assert.ok(tool.category, `Tool ${tool.id} has no category!`);
    }

    return {
      details: `Validated ${CONVERSION_TOOLS.length} UI tool definitions against CapabilityRegistry.`,
      metrics: { toolsCount: CONVERSION_TOOLS.length },
    };
  });

  // Test 3: Formatting & Validation Utilities
  await runTest('Client Formatting Utilities & Extension Handling', async () => {
    assert.strictEqual(formatBytes(0), '0 Bytes');
    assert.strictEqual(formatBytes(1024), '1 KB');
    assert.strictEqual(formatBytes(1024 * 1024 * 5), '5 MB');
    assert.strictEqual(getFileExtension('sample.document.pdf'), 'pdf');
    assert.strictEqual(getFileExtension('photo.JPEG'), 'jpeg');
    assert.strictEqual(getFileExtension('noextension'), '');

    return {
      details: 'Validated formatBytes and getFileExtension logic.',
    };
  });

  // Test 4: Reject Paused and Unsupported Conversion Directions
  await runTest('Rejection of Paused Directions (pdf_to_word)', async () => {
    const payload = createMultipartPayload(
      'pdf_to_word',
      'sample.pdf',
      'application/pdf',
      Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF')
    );

    const res = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.errorCode, 'DIRECTION_PAUSED_PAID_DEPENDENCY');
    assert.ok(body.message.includes('PAUSED'));

    return {
      details: 'Correctly rejected paused conversion with DIRECTION_PAUSED_PAID_DEPENDENCY error.',
      metrics: { errorCode: body.errorCode },
    };
  });

  // Test 5: End-to-End Real Conversion & Polling: JPG -> PDF
  await runTest('End-to-End JPG -> PDF Conversion, Polling, & Signed Download', async () => {
    // Generate valid 1x1 JPEG buffer
    const sharp = (await import('sharp')).default;
    const jpgBuffer = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 0, g: 180, b: 250 } },
    })
      .jpeg()
      .toBuffer();

    const payload = createMultipartPayload('jpg_to_pdf', 'photo.jpg', 'image/jpeg', jpgBuffer);

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(createRes.statusCode, 202);
    const { jobId } = JSON.parse(createRes.body);
    assert.ok(jobId);

    // Poll until completed
    let completedJob: any;
    for (let i = 0; i < 20; i++) {
      const pollRes = await app.inject({ method: 'GET', url: `/api/jobs/${jobId}` });
      const { job } = JSON.parse(pollRes.body);
      if (job.status === 'completed') {
        completedJob = job;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(completedJob, 'Job did not complete in time');
    assert.strictEqual(completedJob.status, 'completed');
    assert.ok(completedJob.resultUrl, 'Job missing resultUrl');

    // Download output file via resultUrl
    const urlObj = new URL(completedJob.resultUrl);
    const downloadRes = await app.inject({
      method: 'GET',
      url: `${urlObj.pathname}${urlObj.search}`,
    });

    assert.strictEqual(downloadRes.statusCode, 200);
    assert.ok(downloadRes.rawPayload.slice(0, 4).toString().startsWith('%PDF'));

    return {
      details: `JPG converted to PDF (${downloadRes.rawPayload.length} bytes). Verified signed download link.`,
      metrics: { jobId, pdfBytes: downloadRes.rawPayload.length },
    };
  });

  // Test 6: End-to-End Real Conversion: Text -> PDF
  await runTest('End-to-End Text -> PDF Conversion, Polling, & Signed Download', async () => {
    const textContent = Buffer.from(
      'Document Conversion Platform Phase 3\n\nUnicode Character Test: 🚀 Antigravity Monorepo\n\nPage line content for testing.',
      'utf-8'
    );

    const payload = createMultipartPayload('text_to_pdf', 'notes.txt', 'text/plain', textContent);

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(createRes.statusCode, 202);
    const { jobId } = JSON.parse(createRes.body);

    let completedJob: any;
    for (let i = 0; i < 20; i++) {
      const pollRes = await app.inject({ method: 'GET', url: `/api/jobs/${jobId}` });
      const { job } = JSON.parse(pollRes.body);
      if (job.status === 'completed') {
        completedJob = job;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(completedJob);
    assert.strictEqual(completedJob.status, 'completed');

    const urlObj = new URL(completedJob.resultUrl);
    const downloadRes = await app.inject({
      method: 'GET',
      url: `${urlObj.pathname}${urlObj.search}`,
    });

    assert.strictEqual(downloadRes.statusCode, 200);
    assert.ok(downloadRes.rawPayload.slice(0, 4).toString().startsWith('%PDF'));

    return {
      details: `Text converted to PDF (${downloadRes.rawPayload.length} bytes).`,
      metrics: { jobId, pdfBytes: downloadRes.rawPayload.length },
    };
  });

  // Test 7: Multi-Page PDF -> Raster Images (ZIP bundle)
  await runTest('End-to-End PDF -> PNG Multi-Page Rendering & ZIP Archive', async () => {
    // Generate a multi-page PDF with pdf-lib
    const { PDFDocument, rgb } = await import('pdf-lib');
    const pdfDoc = await PDFDocument.create();
    for (let p = 1; p <= 2; p++) {
      const page = pdfDoc.addPage([400, 300]);
      page.drawText(`Page ${p} of Document`, { x: 50, y: 250, size: 18, color: rgb(0, 0, 0) });
    }
    const pdfBytes = Buffer.from(await pdfDoc.save());

    const payload = createMultipartPayload('pdf_to_png', 'multi-page.pdf', 'application/pdf', pdfBytes);

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(createRes.statusCode, 202);
    const { jobId } = JSON.parse(createRes.body);

    let completedJob: any;
    for (let i = 0; i < 60; i++) {
      const pollRes = await app.inject({ method: 'GET', url: `/api/jobs/${jobId}` });
      const { job } = JSON.parse(pollRes.body);
      if (job.status === 'completed') {
        completedJob = job;
        break;
      }
      if (job.status === 'failed') {
        throw new Error(`PDF -> PNG job failed: ${job.error} (${job.errorCode})`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    assert.ok(completedJob);
    assert.strictEqual(completedJob.status, 'completed');
    assert.ok(completedJob.outputStorageKey.endsWith('.zip'), 'Multi-page should generate .zip');

    const urlObj = new URL(completedJob.resultUrl);
    const downloadRes = await app.inject({
      method: 'GET',
      url: `${urlObj.pathname}${urlObj.search}`,
    });

    assert.strictEqual(downloadRes.statusCode, 200);
    // Verify ZIP magic bytes PK\x03\x04
    assert.strictEqual(downloadRes.rawPayload[0], 0x50);
    assert.strictEqual(downloadRes.rawPayload[1], 0x4b);

    return {
      details: `Multi-page PDF rendered and bundled into ZIP (${downloadRes.rawPayload.length} bytes).`,
      metrics: { jobId, zipBytes: downloadRes.rawPayload.length },
    };
  });

  // Test 8: Gotenberg Offline Handling & Graceful Error Message
  await runTest('Gotenberg Graceful Error Handling When Docker Offline', async () => {
    // Valid DOCX zip buffer
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types></Types>');
    const docxBuffer = await zip.generateAsync({ type: 'nodebuffer' });

    const payload = createMultipartPayload(
      'word_to_pdf',
      'sample.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      docxBuffer
    );

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(createRes.statusCode, 202);
    const { jobId } = JSON.parse(createRes.body);

    let failedJob: any;
    for (let i = 0; i < 20; i++) {
      const pollRes = await app.inject({ method: 'GET', url: `/api/jobs/${jobId}` });
      const { job } = JSON.parse(pollRes.body);
      if (job.status === 'failed') {
        failedJob = job;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(failedJob, 'Job should fail because Gotenberg container is offline');
    assert.strictEqual(failedJob.status, 'failed');
    assert.ok(
      failedJob.error.includes('unreachable') ||
        failedJob.error.includes('offline') ||
        failedJob.error.includes('ECONNREFUSED'),
      `Expected container offline message, received: ${failedJob.error}`
    );

    return {
      details: `Gracefully handled offline Docker engine: "${failedJob.error}"`,
      metrics: { errorCode: failedJob.errorCode, error: failedJob.error },
    };
  });

  // =========================================================================
  // REGRESSION TESTS: Multipart Contract & Direction Validation
  // =========================================================================

  // Test 9: Regression - Multipart File Upload with File Part Before Direction
  await runTest('Regression: Multipart Order Resilience (File Before Direction)', async () => {
    const sharp = (await import('sharp')).default;
    const jpgBuffer = await sharp({
      create: { width: 50, height: 50, channels: 3, background: { r: 10, g: 150, b: 200 } },
    })
      .jpeg()
      .toBuffer();

    // Payload has 'file' before 'direction' in the multipart stream
    const payload = createMultipartPayloadFileFirst('jpg_to_pdf', 'test_order.jpg', 'image/jpeg', jpgBuffer);

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(createRes.statusCode, 202);
    const body = JSON.parse(createRes.body);
    assert.ok(body.jobId, 'Expected jobId to be returned');
    assert.strictEqual(body.direction, 'jpg_to_pdf');

    // Poll until completed to ensure full pipeline handles it
    let completedJob: any;
    for (let i = 0; i < 20; i++) {
      const pollRes = await app.inject({ method: 'GET', url: `/api/jobs/${body.jobId}` });
      const { job } = JSON.parse(pollRes.body);
      if (job.status === 'completed') {
        completedJob = job;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(completedJob, 'Job did not complete');
    assert.strictEqual(completedJob.status, 'completed');

    // Verify downloaded file starts with %PDF-
    const urlObj = new URL(completedJob.resultUrl);
    const downloadRes = await app.inject({
      method: 'GET',
      url: `${urlObj.pathname}${urlObj.search}`,
    });
    assert.strictEqual(downloadRes.statusCode, 200);
    assert.ok(downloadRes.rawPayload.slice(0, 4).toString().startsWith('%PDF'));

    return {
      details: 'Successfully parsed direction when file preceded direction; output validated as %PDF-.',
      metrics: { jobId: body.jobId, pdfSize: downloadRes.rawPayload.length },
    };
  });

  // Test 10: Canonical Direction ID - PNG -> PDF
  await runTest('Canonical Direction ID & File Inclusion: PNG -> PDF', async () => {
    const sharp = (await import('sharp')).default;
    const pngBuffer = await sharp({
      create: { width: 60, height: 60, channels: 4, background: { r: 255, g: 50, b: 50, alpha: 0.8 } },
    })
      .png()
      .toBuffer();

    const payload = createMultipartPayload('png_to_pdf', 'image.png', 'image/png', pngBuffer);

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(createRes.statusCode, 202);
    const body = JSON.parse(createRes.body);
    assert.strictEqual(body.direction, 'png_to_pdf');

    return {
      details: 'Accepted valid png_to_pdf direction and created job.',
      metrics: { jobId: body.jobId },
    };
  });

  // Test 11: Validation Error on Missing Direction
  await runTest('Validation Error on Missing Direction Field', async () => {
    const sharp = (await import('sharp')).default;
    const jpgBuffer = await sharp({
      create: { width: 20, height: 20, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .jpeg()
      .toBuffer();

    const payload = createMultipartPayloadWithoutDirection('sample.jpg', 'image/jpeg', jpgBuffer);

    const res = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.errorCode, 'DIRECTION_UNSUPPORTED');
    assert.ok(body.message.includes("Missing 'direction' field"));

    return {
      details: 'Rejected request with missing direction returning HTTP 400 and DIRECTION_UNSUPPORTED.',
      metrics: { statusCode: res.statusCode, errorCode: body.errorCode },
    };
  });

  // Test 12: Validation Error on Invalid/Unsupported Direction
  await runTest('Validation Error on Invalid/Unsupported Direction', async () => {
    const sharp = (await import('sharp')).default;
    const jpgBuffer = await sharp({
      create: { width: 20, height: 20, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .jpeg()
      .toBuffer();

    const payload = createMultipartPayload('unsupported_format_to_pdf', 'sample.jpg', 'image/jpeg', jpgBuffer);

    const res = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.errorCode, 'DIRECTION_UNSUPPORTED');
    assert.ok(body.message.includes('not supported'));

    return {
      details: 'Rejected request with unsupported direction returning HTTP 400 and DIRECTION_UNSUPPORTED.',
      metrics: { statusCode: res.statusCode, errorCode: body.errorCode },
    };
  });

  // Test 13: Validation Error on Missing File
  await runTest('Validation Error on Missing File in Multipart Upload', async () => {
    const payload = createMultipartPayloadWithoutFile('jpg_to_pdf');

    const res = await app.inject({
      method: 'POST',
      url: '/api/convert',
      headers: payload.headers,
      payload: payload.body,
    });

    assert.strictEqual(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.ok(body.message.includes('No file uploaded'));

    return {
      details: 'Rejected request with no file returning HTTP 400 and "No file uploaded".',
      metrics: { statusCode: res.statusCode },
    };
  });

  // Teardown
  await app.close();
  if (fs.existsSync(testStorageDir)) {
    fs.rmSync(testStorageDir, { recursive: true, force: true });
  }

  console.log('\n===========================================================');
  console.log('PHASE 3 ACCEPTANCE REPORT');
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
    console.error('Some tests failed!');
    process.exit(1);
  } else {
    console.log('All Phase 3 tests passed successfully!');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
