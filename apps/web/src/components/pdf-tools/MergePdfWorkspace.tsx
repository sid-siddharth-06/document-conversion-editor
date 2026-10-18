import React, { useState } from 'react';
import {
  ArrowLeft,
  UploadCloud,
  FileText,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Layers,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { formatBytes } from '../../utils/formatters';
import { getPdfFilePageCount } from '../../utils/pdfRenderer';

interface MergeItem {
  id: string;
  file: File;
  pageCount?: number;
}

interface MergePdfWorkspaceProps {
  onBack: () => void;
}

export const MergePdfWorkspace: React.FC<MergePdfWorkspaceProps> = ({ onBack }) => {
  const [items, setItems] = useState<MergeItem[]>([]);
  const [isMerging, setIsMerging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ downloadUrl: string; filename: string; sizeBytes: number } | null>(null);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setResult(null);

    const newItems: MergeItem[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        setError(`"${file.name}" is not a PDF file.`);
        continue;
      }
      if (file.size > 50 * 1024 * 1024) {
        setError(`"${file.name}" exceeds 50 MB limit.`);
        continue;
      }

      const item: MergeItem = {
        id: `${file.name}-${Date.now()}-${i}`,
        file,
      };
      newItems.push(item);
    }

    setItems((prev) => [...prev, ...newItems]);

    // Inspect page counts asynchronously in background
    for (const item of newItems) {
      try {
        const count = await getPdfFilePageCount(item.file);
        setItems((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, pageCount: count } : it))
        );
      } catch {
        // Fallback if inspection fails
      }
    }
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    setItems((prev) => {
      const copy = [...prev];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const handleMoveDown = (index: number) => {
    if (index === items.length - 1) return;
    setItems((prev) => {
      const copy = [...prev];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const handleRemove = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleReset = () => {
    setItems([]);
    setError(null);
    setResult(null);
  };

  const handleMerge = async () => {
    if (items.length < 2) {
      setError('Please select at least 2 PDF files to merge.');
      return;
    }

    setIsMerging(true);
    setError(null);

    try {
      const filesToMerge = items.map((it) => it.file);
      const res = await apiClient.mergePdfs(filesToMerge);
      setResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to merge documents.');
    } finally {
      setIsMerging(false);
    }
  };

  const totalPages = items.reduce((sum, item) => sum + (item.pageCount || 0), 0);

  return (
    <div className="pdf-workspace-container">
      {/* Header bar */}
      <div className="workspace-header">
        <button className="btn-back" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Back to All Tools</span>
        </button>
        <div className="workspace-title-group">
          <h2>Merge PDF Documents</h2>
          <p>Combine multiple PDF files into one clean document in your chosen order.</p>
        </div>
      </div>

      {/* Main Workspace Body */}
      {result ? (
        <div className="workspace-result-card">
          <div className="result-icon-badge">
            <CheckCircle2 size={44} color="#10b981" />
          </div>
          <h3>PDFs Merged Successfully!</h3>
          <p className="result-meta">
            Output File: <strong>{result.filename}</strong> ({formatBytes(result.sizeBytes)})
          </p>

          <div className="result-actions">
            <button
              className="btn-download-primary"
              onClick={() => apiClient.downloadFile(result.downloadUrl, result.filename)}
            >
              <Download size={18} />
              <span>Download Merged PDF</span>
            </button>
            <button className="btn-secondary" onClick={handleReset}>
              <RefreshCw size={16} />
              <span>Merge Another Document</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="workspace-content-grid">
          {/* File upload & list column */}
          <div className="workspace-main-panel">
            {items.length === 0 ? (
              <div
                className="pdf-dropzone"
                onClick={() => {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = '.pdf,application/pdf';
                  input.multiple = true;
                  input.onchange = (e) =>
                    handleFilesSelected((e.target as HTMLInputElement).files);
                  input.click();
                }}
              >
                <UploadCloud size={48} className="dropzone-icon" />
                <h3>Select Multiple PDF Files</h3>
                <p>Drag and drop 2 or more PDF documents here, or click to browse</p>
                <span className="file-hint">Accepts .pdf files up to 50 MB each</span>
              </div>
            ) : (
              <div className="merge-file-list">
                <div className="list-toolbar">
                  <span>
                    <strong>{items.length}</strong> files selected ({totalPages > 0 ? `${totalPages} total pages` : 'inspecting...'})
                  </span>
                  <button
                    className="btn-add-more"
                    onClick={() => {
                      const input = document.createElement('input');
                      input.type = 'file';
                      input.accept = '.pdf,application/pdf';
                      input.multiple = true;
                      input.onchange = (e) =>
                        handleFilesSelected((e.target as HTMLInputElement).files);
                      input.click();
                    }}
                  >
                    <Plus size={14} /> Add More Files
                  </button>
                </div>

                <div className="items-stack">
                  {items.map((item, idx) => (
                    <div key={item.id} className="merge-item-card">
                      <div className="item-order-badge">#{idx + 1}</div>
                      <div className="item-icon">
                        <FileText size={24} color="#ef4444" />
                      </div>
                      <div className="item-info">
                        <div className="item-name" title={item.file.name}>
                          {item.file.name}
                        </div>
                        <div className="item-sub">
                          <span>{formatBytes(item.file.size)}</span>
                          {item.pageCount !== undefined && (
                            <span>• {item.pageCount} page{item.pageCount !== 1 ? 's' : ''}</span>
                          )}
                        </div>
                      </div>

                      <div className="item-controls">
                        <button
                          className="btn-item-action"
                          disabled={idx === 0}
                          onClick={() => handleMoveUp(idx)}
                          title="Move up"
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          className="btn-item-action"
                          disabled={idx === items.length - 1}
                          onClick={() => handleMoveDown(idx)}
                          title="Move down"
                        >
                          <ArrowDown size={15} />
                        </button>
                        <button
                          className="btn-item-action btn-item-remove"
                          onClick={() => handleRemove(item.id)}
                          title="Remove file"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
              <h4>Merge Settings</h4>
              <p className="sidebar-desc">
                Files will be combined in the exact sequence shown on the left. Use the arrows to reorder pages.
              </p>

              <div className="merge-summary-box">
                <div className="summary-row">
                  <span>Selected Files:</span>
                  <strong>{items.length}</strong>
                </div>
                {totalPages > 0 && (
                  <div className="summary-row">
                    <span>Estimated Pages:</span>
                    <strong>{totalPages}</strong>
                  </div>
                )}
                <div className="summary-row">
                  <span>Output Format:</span>
                  <strong>PDF (.pdf)</strong>
                </div>
              </div>

              <button
                className="btn-action-primary"
                disabled={items.length < 2 || isMerging}
                onClick={handleMerge}
              >
                {isMerging ? (
                  <>
                    <Loader2 size={18} className="spinner" />
                    <span>Merging PDFs...</span>
                  </>
                ) : (
                  <>
                    <Layers size={18} />
                    <span>Merge {items.length} Files Now</span>
                  </>
                )}
              </button>

              {items.length > 0 && (
                <button className="btn-text-reset" onClick={handleReset} disabled={isMerging}>
                  Clear all files
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
