import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface StorageService {
  upload(key: string, buffer: Buffer, mimeType: string, metadata?: Record<string, string>): Promise<string>;
  download(key: string): Promise<Buffer>;
  getSignedDownloadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  isAvailable(): Promise<boolean>;
  getStorageType(): 'minio' | 'local';
}

export interface MinioConfig {
  endpoint?: string;
  region?: string;
  accessKey?: string;
  secretKey?: string;
  bucket?: string;
  useSsl?: boolean;
}

export class MinioStorageService implements StorageService {
  private client: S3Client;
  private bucket: string;

  constructor(config: MinioConfig = {}) {
    const endpoint = config.endpoint || process.env.S3_ENDPOINT || 'http://localhost:9000';
    const accessKeyId = config.accessKey || process.env.S3_ACCESS_KEY || 'minioadmin';
    const secretAccessKey = config.secretKey || process.env.S3_SECRET_KEY || 'minioadmin';
    const region = config.region || process.env.S3_REGION || 'us-east-1';
    this.bucket = config.bucket || process.env.S3_BUCKET || 'dce-documents';

    this.client = new S3Client({
      endpoint,
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      forcePathStyle: true, // Required for MinIO
      tls: config.useSsl ?? process.env.S3_USE_SSL === 'true',
    });
  }

  public getStorageType(): 'minio' | 'local' {
    return 'minio';
  }

  public async isAvailable(): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: '__probe__' })).catch((err) => {
        // NotFound is fine, means bucket/endpoint exists
        if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) return true;
        throw err;
      });
      return true;
    } catch {
      return false;
    }
  }

  public async ensureBucket(): Promise<void> {
    try {
      await this.client.send(
        new CreateBucketCommand({
          Bucket: this.bucket,
        })
      );
    } catch {
      // Bucket may already exist
    }
  }

  public async upload(
    key: string,
    buffer: Buffer,
    mimeType: string,
    metadata?: Record<string, string>
  ): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
        Metadata: metadata,
        ACL: 'private', // Strictly private access
      })
    );
    return key;
  }

  public async download(key: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );

    if (!response.Body) {
      throw new Error(`Object not found or body is empty: ${key}`);
    }

    const streamToBuffer = async (stream: any): Promise<Buffer> => {
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    };

    return streamToBuffer(response.Body);
  }

  public async getSignedDownloadUrl(key: string, expiresInSeconds = 300): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${path.basename(key)}"`,
    });
    // Generate signed URL with 5-minute default expiry
    return await getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  public async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
  }

  public async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * High-reliability Local Storage Fallback for Offline/Testing environments.
 * Uses private local directory with HMAC-signed download tokens.
 */
export class LocalStorageService implements StorageService {
  private baseDir: string;
  private secretKey: string;
  private apiBaseUrl: string;

  constructor(baseDir?: string) {
    this.baseDir = baseDir || path.resolve(process.cwd(), '.storage');
    this.secretKey = process.env.JWT_SECRET || 'dev-secret-key-for-local-storage';
    this.apiBaseUrl = process.env.API_BASE_URL || 'http://localhost:3000';

    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  public getStorageType(): 'minio' | 'local' {
    return 'local';
  }

  public async isAvailable(): Promise<boolean> {
    return true;
  }

  private getFilePath(key: string): string {
    const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.baseDir, safeKey);
  }

  public async upload(
    key: string,
    buffer: Buffer,
    _mimeType: string,
    _metadata?: Record<string, string>
  ): Promise<string> {
    const filePath = this.getFilePath(key);
    fs.writeFileSync(filePath, buffer);
    return key;
  }

  public async download(key: string): Promise<Buffer> {
    const filePath = this.getFilePath(key);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found in local storage: ${key}`);
    }
    return fs.readFileSync(filePath);
  }

  public async getSignedDownloadUrl(key: string, expiresInSeconds = 300): Promise<string> {
    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const dataToSign = `${key}:${expiresAt}`;
    const signature = crypto.createHmac('sha256', this.secretKey).update(dataToSign).digest('hex');

    return `${this.apiBaseUrl}/api/files/download?key=${encodeURIComponent(key)}&expires=${expiresAt}&signature=${signature}`;
  }

  public verifySignedUrl(key: string, expires: number, signature: string): boolean {
    if (Math.floor(Date.now() / 1000) > expires) {
      return false; // Expired
    }
    const dataToSign = `${key}:${expires}`;
    const expected = crypto.createHmac('sha256', this.secretKey).update(dataToSign).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  }

  public async delete(key: string): Promise<void> {
    const filePath = this.getFilePath(key);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }

  public async exists(key: string): Promise<boolean> {
    return fs.existsSync(this.getFilePath(key));
  }
}

/**
 * Storage service factory
 */
export function createStorageService(): StorageService {
  if (process.env.STORAGE_TYPE === 'local' || process.env.NODE_ENV === 'test') {
    return new LocalStorageService();
  }
  return new MinioStorageService();
}
