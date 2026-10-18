import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  UploadCloud,
  FileText,
  Download,
  Scissors,
  Archive,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  CheckSquare,
  Square,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { formatBytes } from '../../utils/formatters';
import { loadPdfDocument, PdfDocumentHandle } from '../../utils/pdfRenderer';

interface SplitPdfWorkspaceProps {
  onBack: () => void;
}

interface PageThumb {
  pageNum: number;
  dataUrl?: string;
  selected: boolean;
}

export const SplitPdfWorkspace: React.FC<SplitPdfWorkspaceProps> = ({ onBack }) => {
  const [file, setFile] = useState<File | null>(null);
  const [pdfHandle, setPdfHandle] = useState<PdfDocumentHandle | null>(null);
  const [pageThumbs, setPageThumbs] = useState<PageThumb[]>([]);
  const [splitMode, setSplitMode] = useState<'range' | 'individual'>('range');
  const [rangeInput, setRangeInput] = useState<string>('1');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    downloadUrl: string;
    filename: string;
    pageCount: number;
    isZip: boolean;
  } | null>(null);

  // When file is selected, load PDF document and generate thumbnails
  useEffect(() => {
    if (!file) {
      setPdfHandle(null);
      setPageThumbs([]);
      return;
    }

    let isCancelled = false;

    const loadDoc = async () => {
      try {
        setError(null);
        const handle = await loadPdfDocument(file);
        if (isCancelled) return;

        setPdfHandle(handle);
        setRangeInput(`1-${handle.pageCount}`);

        const initialThumbs: PageThumb[] = Array.from({ length: handle.pageCount }, (_, i) => ({
          pageNum: i + 1,
          selected: true,
        }));
        setPageThumbs(initialThumbs);

        // Generate thumbnails progressively
        for (let i = 1; i <= Math.min(handle.pageCount, 50); i++) {
          if (isCancelled) break;
          try {
            const dataUrl = await handle.renderThumbnailDataUrl(i, 140);
            if (!isCancelled) {
              setPageThumbs((prev) =>
                prev.map((t) => (t.pageNum === i ? { ...t, dataUrl } : t))
              );
            }
          } catch {
            // Non-fatal if single thumb fails
          }
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load PDF file.');
        }
      }
    };

    loadDoc();
    return () => {
      isCancelled = true;
    };
  }, [file]);

  const togglePageSelection = (pageNum: number) => {
    setPageThumbs((prev) => {
      const updated = prev.map((t) =>
        t.pageNum === pageNum ? { ...t, selected: !t.selected } : t
      );
      // Synchronize range input
      const selectedNums = updated.filter((t) => t.selected).map((t) => t.pageNum);
      setRangeInput(selectedNums.join(', '));
      return updated;
    });
  };

  const selectAll = () => {
    if (!pdfHandle) return;
    setPageThumbs((prev) => prev.map((t) => ({ ...t, selected: true })));
    setRangeInput(`1-${pdfHandle.pageCount}`);
  };

  const deselectAll = () => {
    setPageThumbs((prev) => prev.map((t) => ({ ...t, selected: false })));
    setRangeInput('');
  };

  const handleSplit = async () => {
    if (!file) return;

    if (splitMode === 'range' && (!rangeInput || !rangeInput.trim())) {
      setError('Please specify at least one page number or range to extract.');
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      const res = await apiClient.splitPdf(file, {
        mode: splitMode,
        ranges: splitMode === 'range' ? rangeInput : undefined,
      });
      setResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Split operation failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setPdfHandle(null);
    setPageThumbs([]);
    setResult(null);
    setError(null);
  };

  return (
    <div className="pdf-workspace-container">
      {/* Header bar */}
      <div className="workspace-header">
        <button className="btn-back" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Back to All Tools</span>
        </button>
        <div className="workspace-title-group">
          <h2>Split PDF Pages</h2>
          <p>Extract specific page ranges into a single PDF or split all pages into a ZIP archive.</p>
        </div>
      </div>

      {result ? (
        <div className="workspace-result-card">
          <div className="result-icon-badge">
            <CheckCircle2 size={44} color="#10b981" />
          </div>
          <h3>PDF Split Complete!</h3>
          <p className="result-meta">
            Output: <strong>{result.filename}</strong>{' '}
            {result.isZip ? `(ZIP bundle with ${result.pageCount} individual page PDFs)` : `(${result.pageCount} pages extracted)`}
          </p>

          <div className="result-actions">
            <button
              className="btn-download-primary"
              onClick={() => apiClient.downloadFile(result.downloadUrl, result.filename)}
            >
              <Download size={18} />
              <span>Download {result.isZip ? 'ZIP Archive' : 'Extracted PDF'}</span>
            </button>
            <button className="btn-secondary" onClick={handleReset}>
              <RefreshCw size={16} />
              <span>Split Another Document</span>
            </button>
          </div>
        </div>
      ) : !file ? (
        <div className="workspace-single-upload">
          <div
            className="pdf-dropzone"
            onClick={() => {
              const input = document.createElement('input');
              input.type = 'file';
              input.accept = '.pdf,application/pdf';
              input.onchange = (e) => {
                const files = (e.target as HTMLInputElement).files;
                if (files?.[0]) setFile(files[0]);
              };
              input.click();
            }}
          >
            <UploadCloud size={48} className="dropzone-icon" />
            <h3>Select a PDF to Split</h3>
            <p>Drag and drop your PDF document here, or click to browse</p>
            <span className="file-hint">Accepts .pdf files up to 50 MB</span>
          </div>

          {error && (
            <div className="workspace-error-banner">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="workspace-content-grid">
          {/* Main pages view */}
          <div className="workspace-main-panel">
            <div className="panel-bar">
              <div>
                <strong>{file.name}</strong> ({formatBytes(file.size)}) — {pdfHandle?.pageCount || 0} pages total
              </div>
              <div className="bar-actions">
                <button className="btn-sm" onClick={selectAll}>
                  <CheckSquare size={13} /> Select All
                </button>
                <button className="btn-sm" onClick={deselectAll}>
                  <Square size={13} /> Clear
                </button>
              </div>
            </div>

            {/* Thumbnail grid */}
            <div className="pages-grid">
              {pageThumbs.map((thumb) => (
                <div
                  key={thumb.pageNum}
                  className={`page-grid-card ${thumb.selected ? 'page-selected' : ''}`}
                  onClick={() => togglePageSelection(thumb.pageNum)}
                >
                  <div className="page-card-header">
                    <span className="page-num">Page {thumb.pageNum}</span>
                    <span className="page-check-indicator">
                      {thumb.selected ? <CheckSquare size={14} color="#f59e0b" /> : <Square size={14} color="#6b7280" />}
                    </span>
                  </div>

                  <div className="page-preview-box">
                    {thumb.dataUrl ? (
                      <img src={thumb.dataUrl} alt={`Page ${thumb.pageNum}`} className="thumb-img" />
                    ) : (
                      <div className="thumb-loading">
                        <FileText size={28} color="#9ca3af" />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {error && (
              <div className="workspace-error-banner">
                <AlertCircle size={18} />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Settings sidebar */}
          <div className="workspace-sidebar">
            <div className="sidebar-card">
              <h4>Split Configuration</h4>

              {/* Mode Selector */}
              <div className="split-mode-toggle">
                <button
                  className={`mode-btn ${splitMode === 'range' ? 'active' : ''}`}
                  onClick={() => setSplitMode('range')}
                >
                  <Scissors size={15} />
                  <span>Extract Range</span>
                </button>
                <button
                  className={`mode-btn ${splitMode === 'individual' ? 'active' : ''}`}
                  onClick={() => setSplitMode('individual')}
                >
                  <Archive size={15} />
                  <span>Split All (ZIP)</span>
                </button>
              </div>

              {splitMode === 'range' ? (
                <div className="form-group-range">
                  <label>Selected Pages / Ranges:</label>
                  <input
                    type="text"
                    className="range-text-input"
                    value={rangeInput}
                    onChange={(e) => setRangeInput(e.target.value)}
                    placeholder="e.g. 1-3, 5, 8-10"
                  />
                  <span className="input-hint">
                    Format: "1-3, 5, 7". You can also click page thumbnails above to select.
                  </span>
                </div>
              ) : (
                <div className="zip-notice-box">
                  <p>
                    Every page from <strong>Page 1 to Page {pdfHandle?.pageCount || 1}</strong> will be
                    extracted into its own standalone PDF file and downloaded as a ZIP archive.
                  </p>
                </div>
              )}

              <button
                className="btn-action-primary"
                disabled={isProcessing || (splitMode === 'range' && !rangeInput.trim())}
                onClick={handleSplit}
              >
                {isProcessing ? (
                  <>
                    <Loader2 size={18} className="spinner" />
                    <span>Processing Split...</span>
                  </>
                ) : (
                  <>
                    <Scissors size={18} />
                    <span>{splitMode === 'range' ? 'Extract Selected Pages' : 'Split All to ZIP'}</span>
                  </>
                )}
              </button>

              <button className="btn-text-reset" onClick={handleReset} disabled={isProcessing}>
                Choose another file
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
