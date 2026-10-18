import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  FileCheck2,
  Download,
  AlertTriangle,
  Server,
  RefreshCw,
  CheckCircle2,
  Loader2,
  Layers,
  Sparkles,
  Archive,
} from 'lucide-react';
import { ToolDefinition, ConversionState, CapabilitiesResponse } from '../types';
import { UploadDropzone } from './UploadDropzone';
import { FileCard } from './FileCard';
import { apiClient, ApiError } from '../api/client';
import { ProviderCapability } from '@dce/conversion';
import { ConversionJob } from '@dce/shared';

interface ToolViewProps {
  tool: ToolDefinition;
  capabilities: ProviderCapability[];
  gotenbergOnline: boolean;
  libreofficeOnline?: boolean;
  onBack: () => void;
  onRefreshHealth: () => void;
}

export const ToolView: React.FC<ToolViewProps> = ({
  tool,
  capabilities,
  gotenbergOnline,
  libreofficeOnline,
  onBack,
  onRefreshHealth,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [landscape, setLandscape] = useState(false);
  const [conversionState, setConversionState] = useState<ConversionState>({
    step: 'idle',
    progressPercent: 0,
  });
  const [downloading, setDownloading] = useState(false);

  const capability = capabilities.find((c) => c.direction === tool.direction);
  const isPaused = capability?.status?.includes('PAUSED');
  const isPoc = capability?.status === 'FREE PROOF OF CONCEPT REQUIRED';
  const isDockerBlocked = (tool.requiresDocker || (tool as any).requiresOfficeEngine) && !gotenbergOnline && !libreofficeOnline;

  // Clean state when tool changes
  useEffect(() => {
    setSelectedFile(null);
    setConversionState({ step: 'idle', progressPercent: 0 });
    setLandscape(false);
  }, [tool.id]);

  const handleStartConversion = async () => {
    if (!selectedFile || isPaused || !tool.direction) return;

    setConversionState({
      step: 'uploading',
      progressPercent: 20,
      error: undefined,
      errorCode: undefined,
    });

    try {
      const options: Record<string, unknown> = {};
      if (landscape) {
        options.landscape = true;
      }

      // Step 1: Upload & create job
      const { jobId } = await apiClient.convertFile(selectedFile, tool.direction, options);

      setConversionState({
        step: 'queued',
        progressPercent: 45,
        jobId,
      });

      // Step 2 & 3: Poll until completion
      const completedJob = await apiClient.pollJob(
        jobId,
        (jobUpdate: ConversionJob) => {
          if (jobUpdate.status === 'processing') {
            setConversionState((prev) => ({
              ...prev,
              step: 'processing',
              progressPercent: 75,
              job: jobUpdate,
            }));
          }
        },
        800,
        90_000
      );

      if (completedJob.status === 'completed') {
        setConversionState({
          step: 'completed',
          progressPercent: 100,
          jobId: completedJob.id,
          job: completedJob,
          downloadUrl: completedJob.resultUrl,
        });
      } else {
        setConversionState({
          step: 'failed',
          progressPercent: 0,
          jobId: completedJob.id,
          job: completedJob,
          error: completedJob.error || 'Conversion failed during processing.',
          errorCode: completedJob.errorCode || 'CONVERSION_FAILED',
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const code = err instanceof ApiError ? err.errorCode : 'CLIENT_ERROR';
      setConversionState({
        step: 'failed',
        progressPercent: 0,
        error: message,
        errorCode: code,
      });
    }
  };

  const getOutputFileName = (): string => {
    if (conversionState.job?.outputStorageKey) {
      return conversionState.job.outputStorageKey.split('/').pop() || 'converted_document';
    }
    const baseName = selectedFile ? selectedFile.name.replace(/\.[^/.]+$/, '') : 'document';
    return `${baseName}_converted.${conversionState.job?.targetFormat || tool.targetFormat}`;
  };

  const handleDownload = async () => {
    const url = conversionState.job?.resultUrl || conversionState.downloadUrl;
    if (!url) return;

    setDownloading(true);
    try {
      const filename = getOutputFileName();
      await apiClient.downloadFile(url, filename);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setConversionState({ step: 'idle', progressPercent: 0 });
  };

  const isConverting =
    conversionState.step === 'uploading' ||
    conversionState.step === 'queued' ||
    conversionState.step === 'processing';

  const isCompleted = conversionState.step === 'completed';
  const isFailed = conversionState.step === 'failed';

  // Output format helper
  const outputFileName = getOutputFileName();
  const isMultiPageZip = outputFileName.endsWith('.zip');

  return (
    <div className="tool-view-container">
      {/* Navigation Breadcrumb */}
      <div className="tool-view-nav">
        <button className="btn-back" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Back to All Tools</span>
        </button>
        <span className="breadcrumb-separator">/</span>
        <span className="breadcrumb-current">{tool.title}</span>
      </div>

      {/* Tool Header Card */}
      <div className="tool-header-card">
        <div className="tool-header-main">
          <h1 className="tool-view-title">{tool.title}</h1>
          <p className="tool-view-subtitle">{tool.description}</p>
        </div>

        <div className="tool-header-meta">
          <div className="format-flow-pill">
            <span className="badge-fmt">{tool.sourceFormat.toUpperCase()}</span>
            <span>→</span>
            <span className="badge-fmt active">{tool.targetFormat.toUpperCase()}</span>
          </div>

          {capability?.fidelity && (
            <div className="fidelity-pill" title="Conversion fidelity guarantee">
              Fidelity: <strong>{capability.fidelity}</strong>
            </div>
          )}
        </div>
      </div>

      {/* Technical Warning Banners */}
      {isPaused && (
        <div className="alert-banner alert-danger" role="alert">
          <AlertTriangle size={20} className="alert-icon" />
          <div className="alert-content">
            <h4>Conversion Direction Paused — Paid Commercial Dependency</h4>
            <p>
              High-fidelity PDF to Word/DOCX conversion requires a commercial licensed engine (e.g. Adobe
              PDF Extract SDK). In adherence with our Free-First policy, this feature is strictly paused until
              an open-source or approved commercial license is available.
            </p>
          </div>
        </div>
      )}

      {isPoc && (
        <div className="alert-banner alert-warning">
          <Layers size={20} className="alert-icon" />
          <div className="alert-content">
            <h4>Free Proof-of-Concept Required</h4>
            <p>
              This conversion direction is registered for table structure extraction and sheet generation.
              Verified proof-of-concept tests are active in the test harness.
            </p>
          </div>
        </div>
      )}

      {(tool.requiresDocker || (tool as any).requiresOfficeEngine) && !gotenbergOnline && !libreofficeOnline && (
        <div className="alert-banner alert-docker">
          <Server size={20} className="alert-icon" />
          <div className="alert-content">
            <h4>Office Conversion Engine Offline</h4>
            <p>
              Word/Excel/PowerPoint to PDF conversions rely on the local Windows LibreOffice engine or Gotenberg
              running inside Docker. Neither was detected. Configure <code>LIBREOFFICE_PATH</code> or start Docker.
            </p>
          </div>
          <button className="btn-banner-action" onClick={onRefreshHealth} title="Check if engine is online">
            <RefreshCw size={13} /> Check Status
          </button>
        </div>
      )}

      {/* Main Conversion Workspace */}
      <div className="tool-workspace">
        {/* State 1: File Selection (Idle) */}
        {!selectedFile && !isConverting && !isCompleted && !isFailed && (
          <UploadDropzone
            acceptedExtensions={tool.acceptedExtensions}
            onFileSelected={(file) => setSelectedFile(file)}
            title={`Select or drop your ${tool.sourceFormat.toUpperCase()} file`}
            disabled={isPaused}
          />
        )}

        {/* State 2: File Selected - Ready to Convert */}
        {selectedFile && !isConverting && !isCompleted && !isFailed && (
          <div className="file-ready-section">
            <FileCard
              file={selectedFile}
              onRemove={handleReset}
              onReplace={(file) => setSelectedFile(file)}
              acceptedExtensions={tool.acceptedExtensions}
            />

            {/* Optional Conversion Parameters */}
            {tool.direction && (tool.direction.includes('to_pdf') || tool.direction === 'text_to_pdf') && (
              <div className="conversion-options-card">
                <h4>Conversion Settings</h4>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={landscape}
                    onChange={(e) => setLandscape(e.target.checked)}
                  />
                  <span>Format document in Landscape orientation (Default: Portrait)</span>
                </label>
              </div>
            )}

            {/* Primary Action Button */}
            <div className="action-button-row">
              <button
                id="btn-start-convert"
                className="btn-convert-primary"
                onClick={handleStartConversion}
                disabled={isPaused}
              >
                <Sparkles size={18} />
                <span>Convert to {tool.targetFormat.toUpperCase()}</span>
              </button>
            </div>
          </div>
        )}

        {/* State 3: Conversion in Progress (Uploading, Queued, Processing) */}
        {isConverting && (
          <div className="progress-card">
            <div className="progress-spinner-container">
              <Loader2 size={44} className="spinner-animate" />
            </div>

            <h3 className="progress-title">
              {conversionState.step === 'uploading' && 'Uploading document to secure storage...'}
              {conversionState.step === 'queued' && 'Queued in processing worker...'}
              {conversionState.step === 'processing' && 'Rendering and converting document...'}
            </h3>

            <p className="progress-subtitle">
              Processing {selectedFile?.name}. Please keep this tab open.
            </p>

            <div className="progress-bar-track">
              <div
                className="progress-bar-fill"
                style={{ width: `${conversionState.progressPercent}%` }}
              ></div>
            </div>

            <div className="progress-steps-indicator">
              <span className={`step-node ${conversionState.step === 'uploading' ? 'current' : 'done'}`}>
                1. Upload
              </span>
              <span
                className={`step-node ${
                  conversionState.step === 'queued'
                    ? 'current'
                    : conversionState.step === 'processing'
                    ? 'done'
                    : ''
                }`}
              >
                2. Queue
              </span>
              <span className={`step-node ${conversionState.step === 'processing' ? 'current' : ''}`}>
                3. Convert
              </span>
              <span className="step-node">4. Download</span>
            </div>
          </div>
        )}

        {/* State 4: Conversion Completed Successfully */}
        {isCompleted && (
          <div className="result-card result-success">
            <div className="result-icon-box">
              <CheckCircle2 size={48} color="#10b981" />
            </div>

            <h2 className="result-title">Conversion Complete!</h2>
            <p className="result-subtitle">
              Your document has been converted into{' '}
              <strong>{tool.targetFormat.toUpperCase()}</strong> format.
            </p>

            {isMultiPageZip && (
              <div className="zip-notice-box">
                <Archive size={20} color="#00f2fe" />
                <div>
                  <strong>Multi-Page Image Archive (.ZIP)</strong>
                  <p>All pages from your PDF were rendered and bundled into a compressed ZIP file.</p>
                </div>
              </div>
            )}

            <div className="result-file-details">
              <div className="result-file-name">
                <FileCheck2 size={18} color="#10b981" />
                <span>{outputFileName}</span>
              </div>
              <span className="result-format-badge">
                {(isMultiPageZip ? 'ZIP' : conversionState.job?.targetFormat || tool.targetFormat).toUpperCase()}
              </span>
            </div>

            <div className="result-actions">
              <button
                id="btn-download-file"
                className="btn-download-primary"
                onClick={handleDownload}
                disabled={downloading}
              >
                {downloading ? <Loader2 size={18} className="spinner-animate" /> : <Download size={18} />}
                <span>{downloading ? 'Downloading...' : 'Download Converted File'}</span>
              </button>

              <button className="btn-secondary" onClick={handleReset}>
                Convert Another Document
              </button>
            </div>
          </div>
        )}

        {/* State 5: Conversion Failed */}
        {isFailed && (
          <div className="result-card result-error">
            <div className="result-icon-box error">
              <AlertTriangle size={48} color="#ef4444" />
            </div>

            <h2 className="result-title">Conversion Failed</h2>
            <p className="result-error-message">
              {conversionState.error || 'An unexpected error occurred during document conversion.'}
            </p>

            {conversionState.errorCode && (
              <div className="error-code-tag">Error Code: {conversionState.errorCode}</div>
            )}

            {isDockerBlocked && (
              <p className="docker-troubleshoot-hint">
                Hint: Start Gotenberg via <code>docker-compose up -d gotenberg</code> on port 3001 and
                retry.
              </p>
            )}

            <div className="result-actions">
              <button className="btn-convert-primary" onClick={handleStartConversion}>
                <RefreshCw size={16} />
                <span>Try Again</span>
              </button>

              <button className="btn-secondary" onClick={handleReset}>
                Choose Another File
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
