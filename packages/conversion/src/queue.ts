import { ConversionJob, JobPayload, JobStatus } from '@dce/shared';
import { Queue, Worker, Job } from 'bullmq';
import { Redis } from 'ioredis';

export interface JobQueue {
  addJob(payload: JobPayload): Promise<ConversionJob>;
  getJob(jobId: string): Promise<ConversionJob | null>;
  updateJob(jobId: string, updates: Partial<ConversionJob>): Promise<void>;
  startWorker(handler: (payload: JobPayload) => Promise<void>): Promise<void>;
  close(): Promise<void>;
  getQueueType(): 'bullmq' | 'memory';
}

/**
 * BullMQ implementation backed by Redis for production workloads
 */
export class BullMQJobQueue implements JobQueue {
  private queue: Queue;
  private worker?: Worker;
  private redisConnection: Redis;
  private jobStore: Map<string, ConversionJob> = new Map();

  constructor(redisUrl?: string) {
    const host = process.env.REDIS_HOST || 'localhost';
    const port = Number(process.env.REDIS_PORT || 6379);

    this.redisConnection = redisUrl
      ? new Redis(redisUrl, { maxRetriesPerRequest: null })
      : new Redis({ host, port, maxRetriesPerRequest: null });
    this.queue = new Queue('conversion-jobs', {
      connection: this.redisConnection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }

  public getQueueType(): 'bullmq' | 'memory' {
    return 'bullmq';
  }

  public async addJob(payload: JobPayload): Promise<ConversionJob> {
    const now = new Date().toISOString();
    const job: ConversionJob = {
      id: payload.jobId,
      sourceFileName: payload.sourceFileName,
      sourceFormat: payload.sourceFormat,
      targetFormat: payload.targetFormat,
      direction: payload.direction,
      status: 'pending',
      progress: 0,
      inputStorageKey: payload.inputStorageKey,
      createdAt: now,
      updatedAt: now,
    };

    this.jobStore.set(job.id, job);

    await this.queue.add('convert-document', payload, {
      jobId: payload.jobId,
    });

    return job;
  }

  public async getJob(jobId: string): Promise<ConversionJob | null> {
    const stored = this.jobStore.get(jobId);
    if (stored) return stored;

    const bullJob = await this.queue.getJob(jobId);
    if (!bullJob) return null;

    const state = await bullJob.getState();
    const statusMap: Record<string, JobStatus> = {
      completed: 'completed',
      failed: 'failed',
      active: 'processing',
      waiting: 'pending',
      delayed: 'pending',
    };

    const payload = bullJob.data as JobPayload;
    return {
      id: jobId,
      sourceFileName: payload.sourceFileName,
      sourceFormat: payload.sourceFormat,
      targetFormat: payload.targetFormat,
      direction: payload.direction,
      status: statusMap[state] || 'pending',
      progress: (bullJob.progress as number) || 0,
      inputStorageKey: payload.inputStorageKey,
      createdAt: new Date(bullJob.timestamp).toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  public async updateJob(jobId: string, updates: Partial<ConversionJob>): Promise<void> {
    const existing = this.jobStore.get(jobId);
    if (existing) {
      Object.assign(existing, updates, { updatedAt: new Date().toISOString() });
    }
  }

  public async startWorker(handler: (payload: JobPayload) => Promise<void>): Promise<void> {
    this.worker = new Worker(
      'conversion-jobs',
      async (bullJob: Job) => {
        await handler(bullJob.data as JobPayload);
      },
      {
        connection: this.redisConnection,
        concurrency: 5,
      }
    );
  }

  public async close(): Promise<void> {
    if (this.worker) await this.worker.close();
    await this.queue.close();
    this.redisConnection.disconnect();
  }
}

/**
 * Event-driven In-Memory Queue for local development and test environments
 * when Redis daemon is not running. Executes real conversion logic asynchronously.
 */
export class MemoryJobQueue implements JobQueue {
  private jobStore: Map<string, ConversionJob> = new Map();
  private handler?: (payload: JobPayload) => Promise<void>;
  private queue: JobPayload[] = [];
  private activeCount = 0;
  private concurrency = 5;

  public getQueueType(): 'bullmq' | 'memory' {
    return 'memory';
  }

  public async addJob(payload: JobPayload): Promise<ConversionJob> {
    const now = new Date().toISOString();
    const job: ConversionJob = {
      id: payload.jobId,
      sourceFileName: payload.sourceFileName,
      sourceFormat: payload.sourceFormat,
      targetFormat: payload.targetFormat,
      direction: payload.direction,
      status: 'pending',
      progress: 0,
      inputStorageKey: payload.inputStorageKey,
      createdAt: now,
      updatedAt: now,
    };

    this.jobStore.set(job.id, job);
    this.queue.push(payload);

    // Trigger processing
    this.processNext();

    return job;
  }

  public async getJob(jobId: string): Promise<ConversionJob | null> {
    return this.jobStore.get(jobId) || null;
  }

  public async updateJob(jobId: string, updates: Partial<ConversionJob>): Promise<void> {
    const job = this.jobStore.get(jobId);
    if (job) {
      Object.assign(job, updates, { updatedAt: new Date().toISOString() });
    }
  }

  public async startWorker(handler: (payload: JobPayload) => Promise<void>): Promise<void> {
    this.handler = handler;
    this.processNext();
  }

  private processNext(): void {
    if (!this.handler || this.activeCount >= this.concurrency || this.queue.length === 0) {
      return;
    }

    const payload = this.queue.shift();
    if (!payload) return;

    this.activeCount++;

    setImmediate(async () => {
      try {
        if (this.handler) {
          await this.handler(payload);
        }
      } catch (err) {
        console.error(`Memory queue job error for ${payload.jobId}:`, err);
      } finally {
        this.activeCount--;
        this.processNext();
      }
    });
  }

  public async close(): Promise<void> {
    this.queue = [];
  }
}

/**
 * Singleton/Factory for JobQueue
 */
let queueInstance: JobQueue | null = null;

export async function createJobQueue(forceMemory = false): Promise<JobQueue> {
  if (queueInstance) return queueInstance;

  if (forceMemory || process.env.QUEUE_TYPE === 'memory' || process.env.NODE_ENV === 'test') {
    queueInstance = new MemoryJobQueue();
    return queueInstance;
  }

  // Probe Redis connectivity
  try {
    const host = process.env.REDIS_HOST || 'localhost';
    const port = Number(process.env.REDIS_PORT || 6379);
    const redis = new Redis({ host, port, connectTimeout: 500, maxRetriesPerRequest: 0, lazyConnect: true });
    await redis.connect();
    await redis.ping();
    redis.disconnect();

    queueInstance = new BullMQJobQueue();
    return queueInstance;
  } catch {
    // Redis unavailable: fallback cleanly to MemoryJobQueue
    queueInstance = new MemoryJobQueue();
    return queueInstance;
  }
}

export function getJobQueue(): JobQueue {
  if (!queueInstance) {
    queueInstance = new MemoryJobQueue();
  }
  return queueInstance;
}
