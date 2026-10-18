import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  UploadCloud,
  RotateCw,
  RotateCcw,
  Trash2,
  ArrowLeft as MoveLeft,
  ArrowRight as MoveRight,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  LayoutGrid,
  FileText,
  Undo2,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { formatBytes } from '../../utils/formatters';
import { loadPdfDocument, PdfDocumentHandle } from '../../utils/pdfRenderer';

interface OrganizePdfWorkspaceProps {
  onBack: () => void;
}

interface PageItem {
  uid: string;
  originalIndex: number; // 0-based index from source
  rotation: number; // 0, 90, 180, 270
  dataUrl?: string;
}

export const OrganizePdfWorkspace: React.FC<OrganizePdfWorkspaceProps> = ({ onBack }) => {
  const [file, setFile] = useState<File | null>(null);
  const [pdfHandle, setPdfHandle] = useState<PdfDocumentHandle | null>(null);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [initialPages, setInitialPages] = useState<PageItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    downloadUrl: string;
    filename: string;
    pageCount: number;
  } | null>(null);

  useEffect(() => {
    if (!file) {
      setPdfHandle(null);
      setPages([]);
      setInitialPages([]);
      return;
    }

    let isCancelled = false;

    const loadDoc = async () => {
      try {
        setError(null);
        const handle = await loadPdfDocument(file);
        if (isCancelled) return;

        setPdfHandle(handle);

        const initialList: PageItem[] = Array.from({ length: handle.pageCount }, (_, i) => ({
          uid: `page-${i + 1}-${Date.now()}`,
          originalIndex: i,
          rotation: 0,
        }));
        setPages(initialList);
        setInitialPages(initialList);

        // Generate thumbnails progressively
        for (let i = 0; i < Math.min(handle.pageCount, 60); i++) {
          if (isCancelled) break;
          try {
            const dataUrl = await handle.renderThumbnailDataUrl(i + 1, 160);
            if (!isCancelled) {
              setPages((prev) =>
                prev.map((p) => (p.originalIndex === i ? { ...p, dataUrl } : p))
              );
            }
          } catch {
            // continue
          }
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load PDF document.');
        }
      }
    };

    loadDoc();
    return () => {
      isCancelled = true;
    };
  }, [file]);

  const handleRotate = (index: number, degreesDelta: number) => {
    setPages((prev) => {
      const copy = [...prev];
      const current = copy[index];
      const newRotation = ((current.rotation + degreesDelta) % 360 + 360) % 360;
      copy[index] = { ...current, rotation: newRotation };
      return copy;
    });
  };

  const handleMove = (index: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= pages.length) return;

    setPages((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      return copy;
    });
  };

  const handleDelete = (index: number) => {
    if (pages.length <= 1) {
      setError('Cannot delete all pages. The document must retain at least 1 page.');
      return;
    }
    setError(null);
    setPages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleResetToOriginal = () => {
    setError(null);
    setPages(initialPages);
  };

  const handleApplyAndDownload = async () => {
    if (!file) return;

    if (pages.length === 0) {
      setError('Cannot export a PDF with 0 pages.');
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      const operations = pages.map((p) => ({
        pageIndex: p.originalIndex,
        rotation: p.rotation,
      }));

      const res = await apiClient.organizePdf(file, operations);
      setResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to organize PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleResetAll = () => {
    setFile(null);
    setPdfHandle(null);
    setPages([]);
    setInitialPages([]);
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
          <h2>Organize PDF Pages</h2>
          <p>Reorder pages, rotate orientation in 90° increments, and delete pages with real structural export.</p>
        </div>
      </div>

      {result ? (
        <div className="workspace-result-card">
          <div className="result-icon-badge">
            <CheckCircle2 size={44} color="#10b981" />
          </div>
          <h3>PDF Reorganized Successfully!</h3>
          <p className="result-meta">
            Output: <strong>{result.filename}</strong> ({result.pageCount} pages retained)
          </p>

          <div className="result-actions">
            <button
              className="btn-download-primary"
              onClick={() => apiClient.downloadFile(result.downloadUrl, result.filename)}
            >
              <Download size={18} />
              <span>Download Organized PDF</span>
            </button>
            <button className="btn-secondary" onClick={handleResetAll}>
              <RefreshCw size={16} />
              <span>Organize Another Document</span>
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
            <h3>Select a PDF to Organize</h3>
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
                <strong>{file.name}</strong> ({formatBytes(file.size)}) —{' '}
                <span className="accent-count">{pages.length} of {initialPages.length} pages</span> retained
              </div>
              <div className="bar-actions">
                <button className="btn-sm" onClick={handleResetToOriginal}>
                  <Undo2 size={13} /> Reset Order & Rotations
                </button>
              </div>
            </div>

            {/* Thumbnail cards grid */}
            <div className="organize-grid">
              {pages.map((p, idx) => (
                <div key={p.uid} className="organize-card">
                  <div className="organize-card-header">
                    <span className="page-pos-badge">#{idx + 1}</span>
                    <span className="orig-tag">Orig p.{p.originalIndex + 1}</span>
                    {p.rotation !== 0 && (
                      <span className="rotation-badge">+{p.rotation}°</span>
                    )}
                  </div>

                  <div className="organize-preview-box">
                    {p.dataUrl ? (
                      <img
                        src={p.dataUrl}
                        alt={`Page ${idx + 1}`}
                        className="organize-thumb-img"
                        style={{
                          transform: `rotate(${p.rotation}deg)`,
                          transition: 'transform 0.2s ease',
                        }}
                      />
                    ) : (
                      <div className="thumb-loading">
                        <FileText size={32} color="#9ca3af" />
                      </div>
                    )}
                  </div>

                  <div className="organize-card-controls">
                    <button
                      className="btn-card-tool"
                      onClick={() => handleRotate(idx, -90)}
                      title="Rotate counter-clockwise 90°"
                    >
                      <RotateCcw size={13} />
                    </button>
                    <button
                      className="btn-card-tool"
                      onClick={() => handleRotate(idx, 90)}
                      title="Rotate clockwise 90°"
                    >
                      <RotateCw size={13} />
                    </button>
                    <button
                      className="btn-card-tool"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, 'left')}
                      title="Move page left"
                    >
                      <MoveLeft size={13} />
                    </button>
                    <button
                      className="btn-card-tool"
                      disabled={idx === pages.length - 1}
                      onClick={() => handleMove(idx, 'right')}
                      title="Move page right"
                    >
                      <MoveRight size={13} />
                    </button>
                    <button
                      className="btn-card-tool btn-danger"
                      onClick={() => handleDelete(idx)}
                      title="Delete page"
                    >
                      <Trash2 size={13} />
                    </button>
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

          {/* Action sidebar */}
          <div className="workspace-sidebar">
            <div className="sidebar-card">
              <h4>Export PDF</h4>
              <p className="sidebar-desc">
                Your layout modifications (new page order, rotations, and page deletions) will be
                written into the PDF structure using real vector manipulation.
              </p>

              <div className="merge-summary-box">
                <div className="summary-row">
                  <span>Pages Retained:</span>
                  <strong>{pages.length}</strong>
                </div>
                <div className="summary-row">
                  <span>Pages Removed:</span>
                  <strong>{initialPages.length - pages.length}</strong>
                </div>
                <div className="summary-row">
                  <span>Output Format:</span>
                  <strong>PDF (.pdf)</strong>
                </div>
              </div>

              <button
                className="btn-action-primary"
                disabled={isProcessing || pages.length === 0}
                onClick={handleApplyAndDownload}
              >
                {isProcessing ? (
                  <>
                    <Loader2 size={18} className="spinner" />
                    <span>Applying Changes...</span>
                  </>
                ) : (
                  <>
                    <LayoutGrid size={18} />
                    <span>Save & Export PDF</span>
                  </>
                )}
              </button>

              <button className="btn-text-reset" onClick={handleResetAll} disabled={isProcessing}>
                Choose another file
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
