import { ConversionDirection, ConversionJob } from '@dce/shared';
import { CapabilitiesResponse, HealthStatus } from '../types';

const API_BASE = import.meta.env.VITE_API_URL || '';

export class ApiError extends Error {
  public statusCode: number;
  public errorCode?: string;

  constructor(message: string, statusCode: number = 500, errorCode?: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export const apiClient = {
  /**
   * Fetch registered conversion capabilities and backend engine status
   */
  async getCapabilities(): Promise<CapabilitiesResponse> {
    try {
      const res = await fetch(`${API_BASE}/api/capabilities`);
      if (!res.ok) {
        throw new ApiError(`Failed to fetch capabilities (${res.status})`, res.status);
      }
      return await res.json();
    } catch (err: unknown) {
      if (err instanceof ApiError) throw err;
      throw new ApiError('Unable to connect to conversion API server', 0);
    }
  },

  /**
   * Check backend health and service statuses
   */
  async getHealth(): Promise<HealthStatus> {
    try {
      const res = await fetch(`${API_BASE}/health`);
      if (!res.ok) {
        return {
          status: 'degraded',
          timestamp: new Date().toISOString(),
          uptime: 0,
          services: { api: false, postgres: false, redis: false, gotenberg: false, minio: false },
        };
      }
      return await res.json();
    } catch {
      return {
        status: 'offline',
        timestamp: new Date().toISOString(),
        uptime: 0,
        services: { api: false, postgres: false, redis: false, gotenberg: false, minio: false },
      };
    }
  },

  /**
   * Submit multipart upload to create a new conversion job
   */
  async convertFile(
    file: File,
    direction: ConversionDirection,
    options?: Record<string, unknown>
  ): Promise<{ jobId: string; status: string }> {
    const formData = new FormData();
    formData.append('direction', direction);

    if (options && Object.keys(options).length > 0) {
      formData.append('options', JSON.stringify(options));
    }

    formData.append('file', file, file.name);

    let response: Response;
    try {
      response = await fetch(`${API_BASE}/api/convert`, {
        method: 'POST',
        body: formData,
      });
    } catch {
      throw new ApiError('Network connection failed while uploading file', 0, 'NETWORK_ERROR');
    }

    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message = json.message || `Upload failed with status code ${response.status}`;
      const code = json.errorCode || 'UPLOAD_FAILED';
      throw new ApiError(message, response.status, code);
    }

    return {
      jobId: json.jobId,
      status: json.status,
    };
  },

  /**
   * Get current status of a conversion job
   */
  async getJobStatus(jobId: string): Promise<ConversionJob> {
    const res = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}`);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new ApiError(json.message || `Job status request failed (${res.status})`, res.status);
    }

    const data = await res.json();
    return data.job;
  },

  /**
   * Poll job until completed or failed
   */
  async pollJob(
    jobId: string,
    onProgress?: (job: ConversionJob) => void,
    intervalMs: number = 800,
    maxWaitMs: number = 120_000
  ): Promise<ConversionJob> {
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitMs) {
      const job = await this.getJobStatus(jobId);
      if (onProgress) {
        onProgress(job);
      }

      if (job.status === 'completed' || job.status === 'failed') {
        return job;
      }

      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    throw new ApiError('Conversion job timed out while waiting in queue', 408, 'TIMEOUT');
  },

  /**
   * Safe browser file download via signed download URL
   */
  async downloadFile(downloadUrl: string, suggestedFilename: string): Promise<void> {
    // If the downloadUrl is a relative path or direct link, ensure correct base
    const fullUrl = downloadUrl.startsWith('http') ? downloadUrl : `${API_BASE}${downloadUrl}`;

    try {
      const res = await fetch(fullUrl);
      if (!res.ok) {
        throw new ApiError(`Download failed (${res.status}): Link may have expired`, res.status);
      }

      const blob = await res.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = suggestedFilename || 'downloaded-file';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Revoke temporary object URL to prevent memory leaks
      setTimeout(() => {
        window.URL.revokeObjectURL(objectUrl);
      }, 5000);
    } catch (err: unknown) {
      if (err instanceof ApiError) throw err;
      // Fallback: direct window open for signed S3 URLs if fetch is CORS-blocked
      const link = document.createElement('a');
      link.href = fullUrl;
      link.download = suggestedFilename;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  },

  /**
   * Phase 4: Merge 2 or more PDFs into a single document
   */
  async mergePdfs(files: File[]): Promise<{ jobId: string; downloadUrl: string; filename: string; sizeBytes: number }> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file, file.name);
    }

    const res = await fetch(`${API_BASE}/api/pdf/merge`, {
      method: 'POST',
      body: formData,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(json.message || `Merge failed (${res.status})`, res.status);
    }

    return json;
  },

  /**
   * Phase 4: Split PDF by range or into individual pages
   */
  async splitPdf(
    file: File,
    options: { mode: 'range' | 'individual'; ranges?: string }
  ): Promise<{ jobId: string; downloadUrl: string; filename: string; pageCount: number; isZip: boolean }> {
    const formData = new FormData();
    formData.append('mode', options.mode);
    if (options.ranges) {
      formData.append('ranges', options.ranges);
    }
    formData.append('file', file, file.name);

    const res = await fetch(`${API_BASE}/api/pdf/split`, {
      method: 'POST',
      body: formData,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(json.message || `Split failed (${res.status})`, res.status);
    }

    return json;
  },

  /**
   * Phase 4: Organize PDF (reorder, rotate, delete)
   */
  async organizePdf(
    file: File,
    operations: { pageIndex: number; rotation: number }[]
  ): Promise<{ jobId: string; downloadUrl: string; filename: string; pageCount: number }> {
    const formData = new FormData();
    formData.append('operations', JSON.stringify(operations));
    formData.append('file', file, file.name);

    const res = await fetch(`${API_BASE}/api/pdf/organize`, {
      method: 'POST',
      body: formData,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(json.message || `Organize failed (${res.status})`, res.status);
    }

    return json;
  },

  /**
   * Phase 4: Flatten annotations onto PDF
   */
  async annotatePdf(
    file: File,
    annotations: unknown[]
  ): Promise<{ jobId: string; downloadUrl: string; filename: string; sizeBytes: number }> {
    const formData = new FormData();
    formData.append('annotations', JSON.stringify(annotations));
    formData.append('file', file, file.name);

    const res = await fetch(`${API_BASE}/api/pdf/annotate`, {
      method: 'POST',
      body: formData,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(json.message || `Annotate failed (${res.status})`, res.status);
    }

    return json;
  },

  /**
   * Phase 4: Get PDF page count & dimensions
   */
  async getPdfInfo(file: File): Promise<{ pageCount: number; pages: { pageIndex: number; width: number; height: number; rotation: number }[] }> {
    const formData = new FormData();
    formData.append('file', file, file.name);

    const res = await fetch(`${API_BASE}/api/pdf/info`, {
      method: 'POST',
      body: formData,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(json.message || `PDF inspection failed (${res.status})`, res.status);
    }

    return json;
  },
};
