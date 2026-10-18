import { ConversionDirection, FeatureStatus, DocumentFormat, ConversionJob } from '@dce/shared';
import { ProviderCapability } from '@dce/conversion';

export type ToolCategory = 'convert-to-pdf' | 'convert-from-pdf' | 'pdf-tools' | 'office-data';

export interface ToolDefinition {
  id: string;
  direction?: ConversionDirection;
  pdfToolAction?: 'merge' | 'split' | 'organize' | 'annotate';
  title: string;
  sourceFormat: DocumentFormat;
  targetFormat: DocumentFormat;
  category: ToolCategory;
  description: string;
  iconName: string;
  accentColor: string;
  acceptedExtensions: string[];
  requiresDocker?: boolean;
}

export type JobStepStatus = 'idle' | 'uploading' | 'queued' | 'processing' | 'completed' | 'failed';

export interface ConversionState {
  step: JobStepStatus;
  progressPercent: number;
  jobId?: string;
  job?: ConversionJob;
  error?: string;
  errorCode?: string;
  downloadUrl?: string;
}

export interface CapabilitiesResponse {
  success: boolean;
  capabilities: ProviderCapability[];
  systemStatus?: {
    gotenbergOnline?: boolean;
    libreofficeOnline?: boolean;
  };
}

export interface HealthStatus {
  status: 'ok' | 'degraded' | 'offline';
  timestamp: string;
  uptime: number;
  services: {
    api: boolean;
    postgres: boolean;
    redis: boolean;
    gotenberg: boolean;
    libreoffice?: boolean;
    minio: boolean;
  };
}
