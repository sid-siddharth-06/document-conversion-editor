import { ConversionDirection, DocumentFormat, FeatureStatus, ConversionErrorCode } from '@dce/shared';

/**
 * Result of a conversion execution
 */
export interface ConversionResult {
  success: boolean;
  outputBuffer?: Buffer;
  outputFormat: DocumentFormat;
  mimeType: string;
  pageCount?: number;
  width?: number;
  height?: number;
  error?: string;
  errorCode?: ConversionErrorCode;
  details?: Record<string, unknown>;
}

/**
 * Input request for a conversion execution
 */
export interface ConversionRequest {
  fileBuffer: Buffer;
  fileName: string;
  sourceFormat: DocumentFormat;
  targetFormat: DocumentFormat;
  direction: ConversionDirection;
  options?: {
    quality?: number;
    dpi?: number;
    scale?: number;
    landscape?: boolean;
    pageRange?: string;
    [key: string]: unknown;
  };
}

/**
 * Conversion Provider Capability descriptor
 */
export interface ProviderCapability {
  direction: ConversionDirection;
  status: FeatureStatus;
  fidelity: 'High' | 'Medium' | 'Low' | 'N/A';
  notes: string;
  isAvailable: boolean;
}

/**
 * Common ConversionProvider interface
 */
export interface ConversionProvider {
  id: string;
  name: string;
  getCapabilities(): ProviderCapability[];
  supports(direction: ConversionDirection): boolean;
  convert(request: ConversionRequest): Promise<ConversionResult>;
}
