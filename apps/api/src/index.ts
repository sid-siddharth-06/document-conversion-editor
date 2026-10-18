import 'dotenv/config';
import Fastify, { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import sensible from '@fastify/sensible';
import multipart from '@fastify/multipart';
import * as crypto from 'crypto';
import * as path from 'path';
import {
  HealthResponse,
  ConversionDirection,
  DocumentFormat,
  JobPayload,
  KNOWN_SIGNATURES,
} from '@dce/shared';
import {
  CapabilityRegistry,
  validateFileSignature,
  getJobQueue,
  createJobQueue,
  JobQueue,
  ConversionProcessor,
} from '@dce/conversion/server';
import { PdfToolsEngine } from '@dce/conversion';
import { createStorageService, StorageService, LocalStorageService } from '@dce/storage';

const startTime = Date.now();
const MAX_FILE_SIZE = Number(process.env.MAX_FILE_SIZE_BYTES || 50 * 1024 * 1024); // 50 MB default

export interface ServerDependencies {
  storage?: StorageService;
  queue?: JobQueue;
}

export function buildServer(deps: ServerDependencies = {}): FastifyInstance {
  const app = Fastify({
    logger: process.env.NODE_ENV === 'test' ? false : true,
    bodyLimit: MAX_FILE_SIZE + 1024 * 1024, // Allow multipart envelope
  });

  const storage = deps.storage || createStorageService();
  let queue = deps.queue;
  const processor = new ConversionProcessor();
  const pdfEngine = new PdfToolsEngine();

  // Register core plugins
  app.register(cors, { origin: '*' });
  app.register(sensible);
  app.register(multipart, {
    limits: {
      fileSize: MAX_FILE_SIZE,
      files: 30,
    },
  });

  // Ensure queue is initialized and worker is listening
  app.addHook('onReady', async () => {
    if (!queue) {
      queue = await createJobQueue();
    }
    // If running with memory queue in API or dev mode, start worker listener
    if (queue.getQueueType() === 'memory') {
      await queue.startWorker(async (payload: JobPayload) => {
        await processor.processJob(payload, storage, queue!);
      });
    }
  });

  // Health endpoint
  app.get<{ Reply: HealthResponse }>('/health', async () => {
    const isStorageOk = await storage.isAvailable().catch(() => false);
    const registry = CapabilityRegistry.getInstance();
    const gotenberg = registry.getProvider('gotenberg-libreoffice') as
      | { isHealthy: () => Promise<boolean> }
      | undefined;
    const isGotenbergOk = gotenberg ? await gotenberg.isHealthy().catch(() => false) : false;

    const libreOffice = registry.getProvider('libreoffice-local') as
      | { isHealthy: () => Promise<boolean> }
      | undefined;
    const isLibreOfficeOk = libreOffice ? await libreOffice.isHealthy().catch(() => false) : false;

    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: Math.floor((Date.now() - startTime) / 1000),
      services: {
        api: true,
        postgres: false,
        redis: queue?.getQueueType() === 'bullmq',
        gotenberg: isGotenbergOk,
        libreoffice: isLibreOfficeOk,
        minio: storage.getStorageType() === 'minio' && isStorageOk,
      },
    };
  });

  // Capabilities endpoint
  app.get('/api/capabilities', async () => {
    const registry = CapabilityRegistry.getInstance();
    const gotenberg = registry.getProvider('gotenberg-libreoffice') as
      | { isHealthy: () => Promise<boolean> }
      | undefined;
    const isGotenbergHealthy = gotenberg ? await gotenberg.isHealthy().catch(() => false) : false;

    const libreOffice = registry.getProvider('libreoffice-local') as
      | { isHealthy: () => Promise<boolean> }
      | undefined;
    const isLibreOfficeHealthy = libreOffice ? await libreOffice.isHealthy().catch(() => false) : false;

    return {
      success: true,
      capabilities: registry.getAllCapabilities(),
      systemStatus: {
        gotenbergOnline: isGotenbergHealthy,
        libreofficeOnline: isLibreOfficeHealthy,
      },
    };
  });

  // Multipart File Upload & Conversion Dispatch
  app.post('/api/convert', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.isMultipart()) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Request must be multipart/form-data',
      });
    }

    let fileBuffer: Buffer | null = null;
    let fileName = '';
    let fileMimeType = '';
    let fileTruncated = false;
    let fileUploaded = false;
    const fields: Record<string, string> = {};

    try {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          fileUploaded = true;
          fileBuffer = await part.toBuffer();
          fileName = part.filename;
          fileMimeType = part.mimetype;
          fileTruncated = part.file.truncated;
        } else {
          fields[part.fieldname] = typeof part.value === 'string' ? part.value : String(part.value ?? '');
        }
      }
    } catch (err: any) {
      if (err.code === 'FST_REQ_FILE_TOO_LARGE' || err.statusCode === 413) {
        return reply.status(413).send({
          statusCode: 413,
          error: 'Payload Too Large',
          errorCode: 'FILE_SIZE_LIMIT_EXCEEDED',
          message: `Uploaded file exceeds maximum limit of ${MAX_FILE_SIZE / (1024 * 1024)} MB`,
        });
      }
      throw err;
    }

    if (!fileUploaded || !fileBuffer) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'No file uploaded',
      });
    }

    const direction = (fields.direction || '') as ConversionDirection;

    if (!direction) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        errorCode: 'DIRECTION_UNSUPPORTED',
        message: "Missing 'direction' field in multipart form",
      });
    }

    const registry = CapabilityRegistry.getInstance();
    const capability = registry.getCapability(direction);

    // Explicit error for unsupported or paused directions
    if (!capability) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        errorCode: 'DIRECTION_UNSUPPORTED',
        message: `Conversion direction '${direction}' is not supported.`,
      });
    }

    if (capability.status === 'PAUSED — PAID DEPENDENCY') {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        errorCode: 'DIRECTION_PAUSED_PAID_DEPENDENCY',
        message: `Conversion direction '${direction}' is PAUSED: requires a paid commercial dependency (no approved budget).`,
      });
    }

    if (capability.status === 'PAUSED — TECHNICAL BLOCKER') {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        errorCode: 'DIRECTION_PAUSED_TECHNICAL_BLOCKER',
        message: `Conversion direction '${direction}' is PAUSED: no verified acceptable free open-source implementation exists.`,
      });
    }

    // Check file size limits
    if (fileTruncated || fileBuffer.length > MAX_FILE_SIZE) {
      return reply.status(413).send({
        statusCode: 413,
        error: 'Payload Too Large',
        errorCode: 'FILE_SIZE_LIMIT_EXCEEDED',
        message: `Uploaded file exceeds maximum limit of ${MAX_FILE_SIZE / (1024 * 1024)} MB`,
      });
    }

    // Derive source and target formats from direction
    const parts = direction.split('_to_');
    const sourceFormat = (parts[0] === 'powerpoint' ? 'pptx' : parts[0] === 'excel' ? 'xlsx' : parts[0] === 'word' ? 'docx' : parts[0] === 'text' ? 'txt' : parts[0]) as DocumentFormat;
    const targetFormat = (parts[1] === 'powerpoint' ? 'pptx' : parts[1] === 'excel' ? 'xlsx' : parts[1] === 'word' ? 'docx' : parts[1] === 'text' ? 'txt' : parts[1]) as DocumentFormat;

    // Validate file signature / magic bytes
    const sigValidation = validateFileSignature(fileBuffer, sourceFormat);
    if (!sigValidation.valid) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        errorCode: 'FILE_SIGNATURE_MISMATCH',
        message: sigValidation.error || 'Binary magic bytes do not match declared file format.',
      });
    }

    const jobId = crypto.randomUUID();
    const sourceFileName = fileName || `upload.${sourceFormat}`;
    const inputStorageKey = `inputs/${jobId}/${sourceFileName}`;

    // Upload to private object storage
    await storage.upload(inputStorageKey, fileBuffer, fileMimeType, {
      sourceFileName,
      direction,
      jobId,
    });

    // Create job payload
    let options: Record<string, unknown> | undefined;
    if (fields.options) {
      try {
        options = JSON.parse(fields.options);
      } catch {
        // Ignore invalid JSON in options
      }
    }

    const payload: JobPayload = {
      jobId,
      direction,
      sourceFileName,
      sourceFormat,
      targetFormat,
      inputStorageKey,
      options,
    };

    if (!queue) {
      queue = getJobQueue();
    }

    const job = await queue.addJob(payload);

    return reply.status(202).send({
      success: true,
      jobId: job.id,
      status: job.status,
      direction: job.direction,
      sourceFileName: job.sourceFileName,
      createdAt: job.createdAt,
    });
  });

  // Job Status Tracking
  app.get<{ Params: { id: string } }>('/api/jobs/:id', async (req, reply) => {
    if (!queue) {
      queue = getJobQueue();
    }

    const job = await queue.getJob(req.params.id);
    if (!job) {
      return reply.status(404).send({
        statusCode: 404,
        error: 'Not Found',
        message: `Conversion job '${req.params.id}' was not found.`,
      });
    }

    return {
      success: true,
      job,
    };
  });

  // =========================================================================
  // Phase 4: PDF Manipulation Endpoints (Merge, Split, Organize, Annotate, Info)
  // =========================================================================

  // A. Merge PDF
  app.post('/api/pdf/merge', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.isMultipart()) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Request must be multipart/form-data',
      });
    }

    const files: { buffer: Buffer; filename: string }[] = [];
    const fields: Record<string, string> = {};

    try {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          const buf = await part.toBuffer();
          files.push({ buffer: buf, filename: part.filename });
        } else {
          fields[part.fieldname] = String(part.value ?? '');
        }
      }
    } catch (err: any) {
      if (err.code === 'FST_REQ_FILE_TOO_LARGE' || err.statusCode === 413) {
        return reply.status(413).send({
          statusCode: 413,
          error: 'Payload Too Large',
          message: `Uploaded files exceed size limit of ${MAX_FILE_SIZE / (1024 * 1024)} MB`,
        });
      }
      throw err;
    }

    if (files.length < 2) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'At least 2 PDF documents are required to merge.',
      });
    }

    try {
      const mergedBuffer = await pdfEngine.mergePdfs(files);
      const jobId = crypto.randomUUID();
      const filename = 'merged_document.pdf';
      const outputKey = `outputs/${jobId}/${filename}`;

      await storage.upload(outputKey, mergedBuffer, 'application/pdf', {
        jobId,
        action: 'merge',
        fileCount: String(files.length),
      });

      const downloadUrl = await storage.getSignedDownloadUrl(outputKey);

      return reply.status(200).send({
        success: true,
        jobId,
        downloadUrl,
        filename,
        sizeBytes: mergedBuffer.length,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({
        statusCode: 400,
        error: 'Merge Failed',
        message: msg,
      });
    }
  });

  // B. Split PDF
  app.post('/api/pdf/split', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.isMultipart()) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Request must be multipart/form-data',
      });
    }

    let fileBuffer: Buffer | null = null;
    let fileName = '';
    const fields: Record<string, string> = {};

    try {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          fileBuffer = await part.toBuffer();
          fileName = part.filename;
        } else {
          fields[part.fieldname] = String(part.value ?? '');
        }
      }
    } catch (err: any) {
      if (err.code === 'FST_REQ_FILE_TOO_LARGE' || err.statusCode === 413) {
        return reply.status(413).send({
          statusCode: 413,
          error: 'Payload Too Large',
          message: `Uploaded file exceeds size limit of ${MAX_FILE_SIZE / (1024 * 1024)} MB`,
        });
      }
      throw err;
    }

    if (!fileBuffer) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'No PDF file uploaded.',
      });
    }

    const mode = (fields.mode === 'individual' ? 'individual' : 'range') as 'range' | 'individual';
    const ranges = fields.ranges || '';

    try {
      const splitRes = await pdfEngine.splitPdf(fileBuffer, { mode, ranges });
      const jobId = crypto.randomUUID();
      const outputKey = `outputs/${jobId}/${splitRes.filename}`;

      await storage.upload(outputKey, splitRes.buffer, splitRes.mimeType, {
        jobId,
        action: 'split',
        mode,
      });

      const downloadUrl = await storage.getSignedDownloadUrl(outputKey);

      return reply.status(200).send({
        success: true,
        jobId,
        downloadUrl,
        filename: splitRes.filename,
        pageCount: splitRes.pageCount,
        sizeBytes: splitRes.buffer.length,
        isZip: splitRes.mimeType === 'application/zip',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({
        statusCode: 400,
        error: 'Split Failed',
        message: msg,
      });
    }
  });

  // C. Organize PDF
  app.post('/api/pdf/organize', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.isMultipart()) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Request must be multipart/form-data',
      });
    }

    let fileBuffer: Buffer | null = null;
    let fileName = '';
    const fields: Record<string, string> = {};

    try {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          fileBuffer = await part.toBuffer();
          fileName = part.filename;
        } else {
          fields[part.fieldname] = String(part.value ?? '');
        }
      }
    } catch (err: any) {
      if (err.code === 'FST_REQ_FILE_TOO_LARGE' || err.statusCode === 413) {
        return reply.status(413).send({
          statusCode: 413,
          error: 'Payload Too Large',
          message: `Uploaded file exceeds size limit of ${MAX_FILE_SIZE / (1024 * 1024)} MB`,
        });
      }
      throw err;
    }

    if (!fileBuffer) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'No PDF file uploaded.',
      });
    }

    let operations: any[] = [];
    try {
      operations = JSON.parse(fields.operations || '[]');
    } catch {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Invalid operations JSON format.',
      });
    }

    if (!Array.isArray(operations) || operations.length === 0) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Operations array is required with at least 1 page retained.',
      });
    }

    try {
      const orgRes = await pdfEngine.organizePdf(fileBuffer, operations);
      const jobId = crypto.randomUUID();
      const filename = 'organized_document.pdf';
      const outputKey = `outputs/${jobId}/${filename}`;

      await storage.upload(outputKey, orgRes.buffer, 'application/pdf', {
        jobId,
        action: 'organize',
        pageCount: String(orgRes.pageCount),
      });

      const downloadUrl = await storage.getSignedDownloadUrl(outputKey);

      return reply.status(200).send({
        success: true,
        jobId,
        downloadUrl,
        filename,
        pageCount: orgRes.pageCount,
        sizeBytes: orgRes.buffer.length,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({
        statusCode: 400,
        error: 'Organize Failed',
        message: msg,
      });
    }
  });

  // D. PDF Annotations
  app.post('/api/pdf/annotate', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.isMultipart()) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Request must be multipart/form-data',
      });
    }

    let fileBuffer: Buffer | null = null;
    let fileName = '';
    const fields: Record<string, string> = {};

    try {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          fileBuffer = await part.toBuffer();
          fileName = part.filename;
        } else {
          fields[part.fieldname] = String(part.value ?? '');
        }
      }
    } catch (err: any) {
      if (err.code === 'FST_REQ_FILE_TOO_LARGE' || err.statusCode === 413) {
        return reply.status(413).send({
          statusCode: 413,
          error: 'Payload Too Large',
          message: `Uploaded file exceeds size limit of ${MAX_FILE_SIZE / (1024 * 1024)} MB`,
        });
      }
      throw err;
    }

    if (!fileBuffer) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'No PDF file uploaded.',
      });
    }

    let annotations: any[] = [];
    try {
      annotations = JSON.parse(fields.annotations || '[]');
    } catch {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Invalid annotations JSON format.',
      });
    }

    try {
      const annBuffer = await pdfEngine.annotatePdf(fileBuffer, annotations);
      const jobId = crypto.randomUUID();
      const filename = 'annotated_document.pdf';
      const outputKey = `outputs/${jobId}/${filename}`;

      await storage.upload(outputKey, annBuffer, 'application/pdf', {
        jobId,
        action: 'annotate',
        annotationsCount: String(annotations.length),
      });

      const downloadUrl = await storage.getSignedDownloadUrl(outputKey);

      return reply.status(200).send({
        success: true,
        jobId,
        downloadUrl,
        filename,
        sizeBytes: annBuffer.length,
        annotationsCount: annotations.length,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({
        statusCode: 400,
        error: 'Annotation Failed',
        message: msg,
      });
    }
  });

  // E. PDF Info Inspector
  app.post('/api/pdf/info', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.isMultipart()) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Request must be multipart/form-data',
      });
    }

    let fileBuffer: Buffer | null = null;

    try {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          fileBuffer = await part.toBuffer();
          break;
        }
      }
    } catch (err: any) {
      if (err.code === 'FST_REQ_FILE_TOO_LARGE' || err.statusCode === 413) {
        return reply.status(413).send({
          statusCode: 413,
          error: 'Payload Too Large',
          message: `Uploaded file exceeds size limit of ${MAX_FILE_SIZE / (1024 * 1024)} MB`,
        });
      }
      throw err;
    }

    if (!fileBuffer) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'No PDF file uploaded.',
      });
    }

    try {
      const info = await pdfEngine.getPdfInfo(fileBuffer);
      return reply.status(200).send({
        success: true,
        pageCount: info.pageCount,
        pages: info.pages,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({
        statusCode: 400,
        error: 'Inspection Failed',
        message: msg,
      });
    }
  });

  // Local Signed Download URL Resolver (when running without S3/MinIO)
  app.get<{ Querystring: { key: string; expires: string; signature: string } }>(
    '/api/files/download',
    async (req, reply) => {
      const { key, expires, signature } = req.query;
      if (!key || !expires || !signature) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Missing key, expires, or signature in query',
        });
      }

      if (storage instanceof LocalStorageService) {
        const isValid = storage.verifySignedUrl(key, Number(expires), signature);
        if (!isValid) {
          return reply.status(403).send({
            statusCode: 403,
            error: 'Forbidden',
            message: 'Signed download link is invalid or has expired.',
          });
        }
      }

      try {
        const fileBuffer = await storage.download(key);
        const fileName = path.basename(key);
        const ext = path.extname(fileName).replace('.', '').toLowerCase();
        const mimeType = KNOWN_SIGNATURES[ext]?.mimeType || 'application/octet-stream';
        return reply
          .header('Content-Type', mimeType)
          .header('Content-Disposition', `attachment; filename="${fileName}"`)
          .send(fileBuffer);
      } catch {
        return reply.status(404).send({
          statusCode: 404,
          error: 'Not Found',
          message: 'File not found in storage',
        });
      }
    }
  );

  return app;
}

// Start server if run directly
const isDirectRun =
  require.main === module ||
  (Boolean(process.argv[1]) &&
    !process.argv[1].includes('test') &&
    (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js')));

if (isDirectRun) {
  const port = Number(process.env.PORT || process.env.API_PORT || 3000);
  const server = buildServer();

  server.listen({ port, host: '0.0.0.0' }, (err, address) => {
    if (err) {
      server.log.error(err);
      process.exit(1);
    }
    server.log.info(`API server listening on ${address}`);
  });
}
