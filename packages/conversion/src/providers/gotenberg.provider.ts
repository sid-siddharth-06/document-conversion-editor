import { ConversionDirection } from '@dce/shared';
import { ConversionProvider, ConversionRequest, ConversionResult, ProviderCapability } from '../types.js';
import { validateFileSignature } from '../validator.js';

export interface GotenbergProviderOptions {
  baseUrl?: string;
  timeoutMs?: number;
  mockMode?: boolean; // For testing contract without live Docker daemon
}

export class GotenbergProvider implements ConversionProvider {
  public readonly id = 'gotenberg-libreoffice';
  public readonly name = 'Gotenberg LibreOffice Local Engine';

  private baseUrl: string;
  private timeoutMs: number;
  private mockMode: boolean;

  constructor(options: GotenbergProviderOptions = {}) {
    this.baseUrl = options.baseUrl || process.env.GOTENBERG_URL || 'http://localhost:3001';
    this.timeoutMs = options.timeoutMs || 120_000;
    this.mockMode = options.mockMode || false;
  }

  public getCapabilities(): ProviderCapability[] {
    return [
      {
        direction: 'word_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Gotenberg LibreOffice headless conversion endpoint',
        isAvailable: true,
      },
      {
        direction: 'excel_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Gotenberg LibreOffice headless conversion endpoint',
        isAvailable: true,
      },
      {
        direction: 'powerpoint_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Gotenberg LibreOffice headless conversion endpoint',
        isAvailable: true,
      },
    ];
  }

  public supports(direction: ConversionDirection): boolean {
    return ['word_to_pdf', 'excel_to_pdf', 'powerpoint_to_pdf'].includes(direction);
  }

  public async isHealthy(): Promise<boolean> {
    if (this.mockMode) return true;
    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async convert(request: ConversionRequest): Promise<ConversionResult> {
    if (!this.supports(request.direction)) {
      return {
        success: false,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        error: `Unsupported direction for Gotenberg: ${request.direction}`,
        errorCode: 'DIRECTION_UNSUPPORTED',
      };
    }

    // Contract / Mock mode for offline environments
    if (this.mockMode) {
      // Create minimal valid PDF header for contract verification
      const mockPdf = Buffer.from(
        '%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n/Pages 2 0 R\n>>\nendobj\n2 0 obj\n<<\n/Type /Pages\n/Count 1\n/Kids [3 0 R]\n>>\nendobj\n3 0 obj\n<<\n/Type /Page\n/Parent 2 0 R\n/MediaBox [0 0 612 792]\n>>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<<\n/Size 4\n/Root 1 0 R\n>>\nstartxref\n190\n%%EOF'
      );
      return {
        success: true,
        outputBuffer: mockPdf,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        details: { provider: this.id, mode: 'mock_contract', sourceFile: request.fileName },
      };
    }

    try {
      const formData = new FormData();
      const blob = new Blob([new Uint8Array(request.fileBuffer)], {
        type: 'application/octet-stream',
      });
      formData.append('files', blob, request.fileName);

      if (request.options?.landscape) {
        formData.append('landscape', 'true');
      }

      const convertUrl = `${this.baseUrl}/forms/libreoffice/convert`;
      const response = await fetch(convertUrl, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown server error');
        return {
          success: false,
          outputFormat: 'pdf',
          mimeType: 'application/pdf',
          error: `Gotenberg error (${response.status}): ${errorText}`,
          errorCode: 'CONVERSION_FAILED',
        };
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/pdf') && !contentType.includes('application/octet-stream')) {
        return {
          success: false,
          outputFormat: 'pdf',
          mimeType: 'application/pdf',
          error: `Gotenberg returned unexpected Content-Type: ${contentType}`,
          errorCode: 'OUTPUT_VALIDATION_FAILED',
        };
      }

      const arrayBuffer = await response.arrayBuffer();
      const outputBuffer = Buffer.from(arrayBuffer);

      // Validate output signature
      const sigValidation = validateFileSignature(outputBuffer, 'pdf');
      if (!sigValidation.valid) {
        return {
          success: false,
          outputFormat: 'pdf',
          mimeType: 'application/pdf',
          error: `Gotenberg output failed PDF signature validation: ${sigValidation.error}`,
          errorCode: 'OUTPUT_VALIDATION_FAILED',
        };
      }

      return {
        success: true,
        outputBuffer,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        details: {
          provider: this.id,
          bytes: outputBuffer.length,
          sourceFileName: request.fileName,
        },
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const isConnectionError = message.includes('ECONNREFUSED') || message.includes('fetch failed');

      return {
        success: false,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        error: isConnectionError
          ? `Gotenberg service is unreachable at ${this.baseUrl}. Docker container is offline.`
          : `Gotenberg conversion error: ${message}`,
        errorCode: isConnectionError ? 'INTERNAL_ERROR' : 'CONVERSION_FAILED',
        details: {
          blockedByEnvironment: isConnectionError,
        },
      };
    }
  }
}
