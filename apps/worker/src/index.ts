import { createStorageService } from '@dce/storage';
import {
  createJobQueue,
  ConversionProcessor,
  CapabilityRegistry,
} from '@dce/conversion/server';
import { JobPayload } from '@dce/shared';

export async function startWorker() {
  console.log('Document Conversion Worker starting in Phase 2 mode...');

  const storage = createStorageService();
  const queue = await createJobQueue();
  const processor = new ConversionProcessor();
  const registry = CapabilityRegistry.getInstance();

  console.log(`[Storage] Initialized storage type: ${storage.getStorageType()}`);
  console.log(`[Queue] Initialized queue type: ${queue.getQueueType()}`);
  console.log(`[Registry] Registered ${registry.getAllCapabilities().length} conversion capabilities.`);

  // Start listening to queue
  await queue.startWorker(async (payload: JobPayload) => {
    // Audit log: strictly do NOT log file contents, credentials, or signed URLs
    console.log(`[Worker] Received conversion job: ${payload.jobId} [Direction: ${payload.direction}]`);
    const job = await processor.processJob(payload, storage, queue);
    console.log(`[Worker] Job ${job.id} finished with status: ${job.status}`);
  });

  console.log('Worker is listening for conversion jobs.');

  // Graceful shutdown
  const shutdown = async () => {
    console.log('Shutting down worker gracefully...');
    await queue.close();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (process.env.NODE_ENV !== 'test') {
  startWorker().catch((err) => {
    console.error('Fatal error starting worker:', err);
    process.exit(1);
  });
}
