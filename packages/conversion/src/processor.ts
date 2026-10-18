import * as fs from 'fs';
import * as path from 'path';
import { JobPayload, ConversionJob } from '@dce/shared';
import { StorageService } from '@dce/storage';
import { CapabilityRegistry } from './registry.js';
import { validateFileSignature } from './validator.js';
import { JobQueue } from './queue.js';

export interface ProcessorOptions {
  timeoutMs?: number;
  scratchDir?: string;
}

export class ConversionProcessor {
  private timeoutMs: number;
  private scratchBaseDir: string;
  private registry: CapabilityRegistry;

  constructor(options: ProcessorOptions = {}) {
    this.timeoutMs = options.timeoutMs || 120_000;
    this.scratchBaseDir = options.scratchDir || path.resolve(process.cwd(), '.scratch');
    this.registry = CapabilityRegistry.getInstance();

    if (!fs.existsSync(this.scratchBaseDir)) {
      fs.mkdirSync(this.scratchBaseDir, { recursive: true });
    }
  }

  public async processJob(
    payload: JobPayload,
    storage: StorageService,
    queue: JobQueue
  ): Promise<ConversionJob> {
    const jobScratchDir = path.join(this.scratchBaseDir, payload.jobId);
    fs.mkdirSync(jobScratchDir, { recursive: true });

    // Mark job processing
    await queue.updateJob(payload.jobId, {
      status: 'processing',
      progress: 10,
    });

    try {
      // 1. Check capability status in registry
      const capability = this.registry.getCapability(payload.direction);
      if (!capability) {
        throw {
          message: `Conversion direction '${payload.direction}' is not supported.`,
          code: 'DIRECTION_UNSUPPORTED',
        };
      }

      if (capability.status === 'PAUSED — PAID DEPENDENCY') {
        throw {
          message: `Conversion direction '${payload.direction}' is PAUSED: depends on paid commercial dependency (no approved budget).`,
          code: 'DIRECTION_PAUSED_PAID_DEPENDENCY',
        };
      }

      if (capability.status === 'PAUSED — TECHNICAL BLOCKER') {
        throw {
          message: `Conversion direction '${payload.direction}' is PAUSED: no verified acceptable free implementation exists.`,
          code: 'DIRECTION_PAUSED_TECHNICAL_BLOCKER',
        };
      }

      // 2. Fetch input file from storage
      const inputBuffer = await storage.download(payload.inputStorageKey);
      if (!inputBuffer || inputBuffer.length === 0) {
        throw {
          message: 'Input file retrieved from storage is empty.',
          code: 'FILE_CORRUPTED',
        };
      }

      // 3. Validate input file signature
      const inputValidation = validateFileSignature(inputBuffer, payload.sourceFormat);
      if (!inputValidation.valid) {
        throw {
          message: inputValidation.error || 'Input file signature validation failed.',
          code: 'FILE_SIGNATURE_MISMATCH',
        };
      }

      await queue.updateJob(payload.jobId, { progress: 30 });

      // 4. Select provider
      const provider = this.registry.getProviderForDirection(payload.direction);
      if (!provider) {
        throw {
          message: `No active conversion provider registered for direction '${payload.direction}'.`,
          code: 'DIRECTION_UNSUPPORTED',
        };
      }

      // 5. Execute conversion with timeout
      await queue.updateJob(payload.jobId, { progress: 50 });

      const conversionPromise = provider.convert({
        fileBuffer: inputBuffer,
        fileName: payload.sourceFileName,
        sourceFormat: payload.sourceFormat,
        targetFormat: payload.targetFormat,
        direction: payload.direction,
        options: payload.options,
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(
          () =>
            reject({
              message: `Conversion job timed out after ${this.timeoutMs / 1000}s.`,
              code: 'CONVERSION_TIMEOUT',
            }),
          this.timeoutMs
        )
      );

      const result = await Promise.race([conversionPromise, timeoutPromise]);

      if (!result.success || !result.outputBuffer) {
        throw {
          message: result.error || 'Conversion provider returned failure without error message.',
          code: result.errorCode || 'CONVERSION_FAILED',
        };
      }

      await queue.updateJob(payload.jobId, { progress: 80 });

      // 6. Validate generated output file
      const outputValidation = validateFileSignature(result.outputBuffer, result.outputFormat);
      if (!outputValidation.valid) {
        throw {
          message: `Generated output failed signature verification: ${outputValidation.error}`,
          code: 'OUTPUT_VALIDATION_FAILED',
        };
      }

      // 7. Store output file in object storage
      const parsed = path.parse(payload.sourceFileName);
      const outExt = result.outputFormat;
      const outputFileName = `${parsed.name}_converted.${outExt}`;
      const outputStorageKey = `outputs/${payload.jobId}/${outputFileName}`;

      await storage.upload(outputStorageKey, result.outputBuffer, result.mimeType, {
        sourceFileName: payload.sourceFileName,
        direction: payload.direction,
        jobId: payload.jobId,
      });

      // 8. Generate short-lived signed download URL (5-minute expiry)
      const signedUrl = await storage.getSignedDownloadUrl(outputStorageKey, 300);

      // 9. Update job completed
      const completedUpdates = {
        status: 'completed' as const,
        progress: 100,
        outputStorageKey,
        resultUrl: signedUrl,
        completedAt: new Date().toISOString(),
      };

      await queue.updateJob(payload.jobId, completedUpdates);

      const updatedJob = await queue.getJob(payload.jobId);
      return updatedJob!;
    } catch (err: any) {
      const errorMessage = err?.message || String(err);
      const errorCode = err?.code || 'CONVERSION_FAILED';

      await queue.updateJob(payload.jobId, {
        status: 'failed',
        error: errorMessage,
        errorCode,
        progress: 0,
      });

      const failedJob = await queue.getJob(payload.jobId);
      return failedJob!;
    } finally {
      // 10. Clean up temporary files on BOTH success and failure
      try {
        if (fs.existsSync(jobScratchDir)) {
          fs.rmSync(jobScratchDir, { recursive: true, force: true });
        }
      } catch (cleanupErr) {
        console.error(`Failed to clean scratch directory for job ${payload.jobId}:`, cleanupErr);
      }
    }
  }
}
