/**
 * Document formats supported by the platform
 */
export type DocumentFormat =
  | 'pdf'
  | 'docx'
  | 'doc'
  | 'xlsx'
  | 'xls'
  | 'pptx'
  | 'ppt'
  | 'jpg'
  | 'jpeg'
  | 'png'
  | 'txt'
  | 'csv'
  | 'html'
  | 'zip';

/**
 * Standard 13 conversion directions required by the product
 */
export type ConversionDirection =
  | 'excel_to_pdf'
  | 'pdf_to_excel'
  | 'pdf_to_word'
  | 'word_to_pdf'
  | 'word_to_excel'
  | 'excel_to_word'
  | 'powerpoint_to_pdf'
  | 'pdf_to_powerpoint'
  | 'jpg_to_pdf'
  | 'png_to_pdf'
  | 'pdf_to_jpg'
  | 'pdf_to_png'
  | 'text_to_pdf';

/**
 * Explicit feature readiness categories mandated by the project governance
 */
export type FeatureStatus =
  | 'READY FOR IMPLEMENTATION'
  | 'FREE PROOF OF CONCEPT REQUIRED'
  | 'PAUSED — PAID DEPENDENCY'
  | 'PAUSED — TECHNICAL BLOCKER'
  | 'CLIENT DECISION REQUIRED';

/**
 * Conversion Job Status
 */
export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'paused';

/**
 * Standard Error Codes for Conversions
 */
export type ConversionErrorCode =
  | 'DIRECTION_PAUSED_PAID_DEPENDENCY'
  | 'DIRECTION_PAUSED_TECHNICAL_BLOCKER'
  | 'DIRECTION_UNSUPPORTED'
  | 'FILE_SIGNATURE_MISMATCH'
  | 'FILE_SIZE_LIMIT_EXCEEDED'
  | 'FILE_CORRUPTED'
  | 'CONVERSION_TIMEOUT'
  | 'CONVERSION_FAILED'
  | 'OUTPUT_VALIDATION_FAILED'
  | 'STORAGE_ERROR'
  | 'INTERNAL_ERROR';

/**
 * Conversion Job representation
 */
export interface ConversionJob {
  id: string;
  sourceFileName: string;
  sourceFormat: DocumentFormat;
  targetFormat: DocumentFormat;
  direction: ConversionDirection;
  status: JobStatus;
  progress: number;
  inputStorageKey?: string;
  outputStorageKey?: string;
  resultUrl?: string;
  error?: string;
  errorCode?: ConversionErrorCode;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

/**
 * Job Payload for Background Queue
 */
export interface JobPayload {
  jobId: string;
  direction: ConversionDirection;
  sourceFileName: string;
  sourceFormat: DocumentFormat;
  targetFormat: DocumentFormat;
  inputStorageKey: string;
  options?: Record<string, unknown>;
}

/**
 * Health Check API Response
 */
export interface HealthResponse {
  status: 'ok' | 'degraded' | 'error';
  timestamp: string;
  uptime: number;
  services: {
    api: boolean;
    postgres?: boolean;
    redis?: boolean;
    gotenberg?: boolean;
    libreoffice?: boolean;
    minio?: boolean;
  };
}

/**
 * Standard API error structure
 */
export interface ApiErrorResponse {
  statusCode: number;
  error: string;
  message: string;
  errorCode?: ConversionErrorCode;
  details?: unknown;
}

/**
 * Magic Byte signatures for document formats
 */
export interface FormatSignature {
  format: DocumentFormat;
  mimeType: string;
  magicBytes: number[][]; // Multiple valid magic byte sequences (e.g. for JPEG, ZIP)
  offset?: number;
}

export const KNOWN_SIGNATURES: Record<string, FormatSignature> = {
  pdf: {
    format: 'pdf',
    mimeType: 'application/pdf',
    magicBytes: [[0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
  },
  png: {
    format: 'png',
    mimeType: 'image/png',
    magicBytes: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  },
  jpg: {
    format: 'jpg',
    mimeType: 'image/jpeg',
    magicBytes: [
      [0xff, 0xd8, 0xff, 0xe0],
      [0xff, 0xd8, 0xff, 0xe1],
      [0xff, 0xd8, 0xff, 0xe2],
      [0xff, 0xd8, 0xff, 0xe3],
      [0xff, 0xd8, 0xff, 0xdb],
      [0xff, 0xd8, 0xff, 0xee],
    ],
  },
  jpeg: {
    format: 'jpeg',
    mimeType: 'image/jpeg',
    magicBytes: [
      [0xff, 0xd8, 0xff, 0xe0],
      [0xff, 0xd8, 0xff, 0xe1],
      [0xff, 0xd8, 0xff, 0xdb],
      [0xff, 0xd8, 0xff],
    ],
  },
  zip: {
    format: 'zip',
    mimeType: 'application/zip',
    magicBytes: [[0x50, 0x4b, 0x03, 0x04]], // PK..
  },
  docx: {
    format: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    magicBytes: [[0x50, 0x4b, 0x03, 0x04]], // OpenXML is a ZIP archive
  },
  xlsx: {
    format: 'xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    magicBytes: [[0x50, 0x4b, 0x03, 0x04]], // OpenXML is a ZIP archive
  },
  pptx: {
    format: 'pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    magicBytes: [[0x50, 0x4b, 0x03, 0x04]], // OpenXML is a ZIP archive
  },
};

/**
 * Functional PDF Tool Types
 */
export type PdfToolAction = 'merge' | 'split' | 'organize' | 'annotate';

export interface PdfAnnotation {
  id: string;
  pageIndex: number; // 0-based
  type: 'highlight' | 'text' | 'rect' | 'line';
  x: number; // PDF points coordinate
  y: number; // PDF points coordinate
  width?: number;
  height?: number;
  x2?: number;
  y2?: number;
  text?: string;
  color?: string; // Hex color string, e.g. '#ffeb3b'
  opacity?: number; // 0..1
  fontSize?: number;
}

export interface PdfPageOperation {
  pageIndex: number; // 0-based index from source document
  rotation: number; // 0, 90, 180, 270 degrees
}

export interface PdfSplitOptions {
  mode: 'range' | 'individual';
  ranges?: string; // e.g. "1-3, 5"
}

export interface PdfMergeRequest {
  files: { filename: string; buffer: Uint8Array }[];
}

