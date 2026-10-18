import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  UploadCloud,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Highlighter,
  Type,
  Square,
  Minus,
  Undo2,
  Trash2,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Info,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { formatBytes } from '../../utils/formatters';
import { loadPdfDocument, PdfDocumentHandle } from '../../utils/pdfRenderer';
import { PdfAnnotation } from '@dce/shared';

interface AnnotatePdfWorkspaceProps {
  onBack: () => void;
}

type AnnotationTool = 'highlight' | 'text' | 'rect' | 'line';

export const AnnotatePdfWorkspace: React.FC<AnnotatePdfWorkspaceProps> = ({ onBack }) => {
  const [file, setFile] = useState<File | null>(null);
  const [pdfHandle, setPdfHandle] = useState<PdfDocumentHandle | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [zoomScale, setZoomScale] = useState<number>(1.25);
  const [activeTool, setActiveTool] = useState<AnnotationTool>('highlight');
  const [activeColor, setActiveColor] = useState<string>('#ffeb3b'); // Yellow default for highlight
  const [fontSize, setFontSize] = useState<number>(14);

  // Store annotations across all pages
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);

  // Canvas drawing state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({ width: 612, height: 792 });
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [currentDraw, setCurrentDraw] = useState<{ x: number; y: number } | null>(null);
  const [textInputPrompt, setTextInputPrompt] = useState<{ x: number; y: number; pdfX: number; pdfY: number } | null>(null);
  const [textNoteValue, setTextNoteValue] = useState<string>('');

  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ downloadUrl: string; filename: string; sizeBytes: number } | null>(null);

  // Load PDF when file selected
  useEffect(() => {
    if (!file) {
      setPdfHandle(null);
      setAnnotations([]);
      return;
    }

    let isCancelled = false;
    const load = async () => {
      try {
        setError(null);
        const handle = await loadPdfDocument(file);
        if (isCancelled) return;
        setPdfHandle(handle);
        setCurrentPage(1);
      } catch (err: unknown) {
        if (!isCancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load PDF document.');
        }
      }
    };

    load();
    return () => {
      isCancelled = true;
    };
  }, [file]);

  // Render current page onto canvas whenever page or zoom changes
  useEffect(() => {
    if (!pdfHandle || !canvasRef.current) return;

    let isCancelled = false;

    const render = async () => {
      try {
        const size = await pdfHandle.getPageSize(currentPage);
        if (isCancelled) return;
        setPageSize(size);

        if (canvasRef.current) {
          await pdfHandle.renderPageToCanvas(currentPage, canvasRef.current, zoomScale);
        }
      } catch {
        // Handle render failure
      }
    };

    render();
    return () => {
      isCancelled = true;
    };
  }, [pdfHandle, currentPage, zoomScale]);

  // Screen-to-PDF coordinate transform
  const getPdfCoordinates = (clientX: number, clientY: number) => {
    if (!overlayRef.current) return { pdfX: 0, pdfY: 0, screenX: 0, screenY: 0 };
    const rect = overlayRef.current.getBoundingClientRect();
    const screenX = clientX - rect.left;
    const screenY = clientY - rect.top;

    const pdfX = screenX / zoomScale;
    // PDF coordinate origin is bottom-left
    const pdfY = pageSize.height - screenY / zoomScale;

    return { pdfX, pdfY, screenX, screenY };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (textInputPrompt) return;
    const { pdfX, pdfY, screenX, screenY } = getPdfCoordinates(e.clientX, e.clientY);

    if (activeTool === 'text') {
      setTextInputPrompt({ x: screenX, y: screenY, pdfX, pdfY });
      setTextNoteValue('');
      return;
    }

    setIsDrawing(true);
    setDrawStart({ x: screenX, y: screenY });
    setCurrentDraw({ x: screenX, y: screenY });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDrawing || !drawStart) return;
    const { screenX, screenY } = getPdfCoordinates(e.clientX, e.clientY);
    setCurrentDraw({ x: screenX, y: screenY });
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (!isDrawing || !drawStart || !currentDraw) {
      setIsDrawing(false);
      return;
    }

    setIsDrawing(false);
    const end = getPdfCoordinates(e.clientX, e.clientY);
    const startX = Math.min(drawStart.x, end.screenX);
    const endX = Math.max(drawStart.x, end.screenX);
    const startY = Math.min(drawStart.y, end.screenY);
    const endY = Math.max(drawStart.y, end.screenY);

    const widthScreen = endX - startX;
    const heightScreen = endY - startY;

    // Minimum size filter to prevent accidental clicks
    if (activeTool !== 'line' && (widthScreen < 4 && heightScreen < 4)) {
      setDrawStart(null);
      setCurrentDraw(null);
      return;
    }

    const pdfLeft = startX / zoomScale;
    const pdfWidth = widthScreen / zoomScale;
    const pdfHeight = heightScreen / zoomScale;
    const pdfBottom = pageSize.height - endY / zoomScale;

    const newAnnotation: PdfAnnotation = {
      id: `ann-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      pageIndex: currentPage - 1,
      type: activeTool,
      x: activeTool === 'line' ? drawStart.x / zoomScale : pdfLeft,
      y: activeTool === 'line' ? pageSize.height - drawStart.y / zoomScale : pdfBottom,
      width: pdfWidth,
      height: pdfHeight,
      x2: activeTool === 'line' ? end.screenX / zoomScale : undefined,
      y2: activeTool === 'line' ? pageSize.height - end.screenY / zoomScale : undefined,
      color: activeColor,
      opacity: activeTool === 'highlight' ? 0.35 : 1.0,
      fontSize,
    };

    setAnnotations((prev) => [...prev, newAnnotation]);
    setDrawStart(null);
    setCurrentDraw(null);
  };

  const handleSaveTextNote = () => {
    if (!textInputPrompt || !textNoteValue.trim()) {
      setTextInputPrompt(null);
      return;
    }

    const newAnn: PdfAnnotation = {
      id: `ann-txt-${Date.now()}`,
      pageIndex: currentPage - 1,
      type: 'text',
      x: textInputPrompt.pdfX,
      y: textInputPrompt.pdfY,
      text: textNoteValue.trim(),
      color: activeColor === '#ffeb3b' ? '#000000' : activeColor,
      fontSize,
      opacity: 1,
    };

    setAnnotations((prev) => [...prev, newAnn]);
    setTextInputPrompt(null);
    setTextNoteValue('');
  };

  const handleUndo = () => {
    setAnnotations((prev) => {
      // Remove last annotation for current page
      const currentIdx = prev.map((a, i) => (a.pageIndex === currentPage - 1 ? i : -1)).filter((i) => i !== -1);
      if (currentIdx.length === 0) return prev;
      const lastIdx = currentIdx[currentIdx.length - 1];
      return prev.filter((_, i) => i !== lastIdx);
    });
  };

  const handleClearCurrentPage = () => {
    setAnnotations((prev) => prev.filter((a) => a.pageIndex !== currentPage - 1));
  };

  const handleExport = async () => {
    if (!file) return;

    setIsExporting(true);
    setError(null);

    try {
      const res = await apiClient.annotatePdf(file, annotations);
      setResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setPdfHandle(null);
    setAnnotations([]);
    setResult(null);
    setError(null);
  };

  const currentPageAnnotations = annotations.filter((a) => a.pageIndex === currentPage - 1);

  return (
    <div className="pdf-workspace-container">
      {/* Header Bar */}
      <div className="workspace-header">
        <button className="btn-back" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Back to All Tools</span>
        </button>
        <div className="workspace-title-group">
          <h2>PDF Annotation & Markup</h2>
          <p>Add text notes, highlights, shapes, and lines. Exported as a clean flattened vector layer.</p>
        </div>
      </div>

      {result ? (
        <div className="workspace-result-card">
          <div className="result-icon-badge">
            <CheckCircle2 size={44} color="#10b981" />
          </div>
          <h3>Annotated PDF Generated Successfully!</h3>
          <p className="result-meta">
            Output File: <strong>{result.filename}</strong> ({formatBytes(result.sizeBytes)})
          </p>
          <div className="callout-flatten-notice">
            <Info size={14} />
            <span>
              Annotations are flattened directly into the PDF content stream to ensure 100% universal compatibility
              across all PDF readers and mobile apps without commercial plugins.
            </span>
          </div>

          <div className="result-actions">
            <button
              className="btn-download-primary"
              onClick={() => apiClient.downloadFile(result.downloadUrl, result.filename)}
            >
              <Download size={18} />
              <span>Download Annotated PDF</span>
            </button>
            <button className="btn-secondary" onClick={handleReset}>
              <RefreshCw size={16} />
              <span>Annotate Another Document</span>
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
            <h3>Select a PDF to Annotate</h3>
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
        <div className="annotate-layout">
          {/* Top Control Ribbon */}
          <div className="annotate-toolbar">
            {/* Tool selectors */}
            <div className="tool-selector-group">
              <button
                className={`ann-tool-btn ${activeTool === 'highlight' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTool('highlight');
                  setActiveColor('#ffeb3b');
                }}
                title="Highlight text or area"
              >
                <Highlighter size={16} />
                <span>Highlight</span>
              </button>
              <button
                className={`ann-tool-btn ${activeTool === 'text' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTool('text');
                  setActiveColor('#000000');
                }}
                title="Add text note"
              >
                <Type size={16} />
                <span>Text Note</span>
              </button>
              <button
                className={`ann-tool-btn ${activeTool === 'rect' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTool('rect');
                  setActiveColor('#ef4444');
                }}
                title="Draw rectangle outline"
              >
                <Square size={16} />
                <span>Rectangle</span>
              </button>
              <button
                className={`ann-tool-btn ${activeTool === 'line' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTool('line');
                  setActiveColor('#3b82f6');
                }}
                title="Draw line shape"
              >
                <Minus size={16} />
                <span>Line</span>
              </button>
            </div>

            {/* Color Palette */}
            <div className="color-palette-group">
              {['#ffeb3b', '#ef4444', '#10b981', '#3b82f6', '#8b5cf6', '#000000'].map((col) => (
                <button
                  key={col}
                  className={`color-dot ${activeColor === col ? 'selected-color' : ''}`}
                  style={{ backgroundColor: col }}
                  onClick={() => setActiveColor(col)}
                  title={col}
                />
              ))}
            </div>

            {/* Font size for text */}
            {activeTool === 'text' && (
              <div className="font-size-group">
                <span>Size:</span>
                <select
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="font-select"
                >
                  <option value={10}>10pt</option>
                  <option value={12}>12pt</option>
                  <option value={14}>14pt</option>
                  <option value={18}>18pt</option>
                  <option value={24}>24pt</option>
                </select>
              </div>
            )}

            {/* Actions: Undo, Clear */}
            <div className="history-group">
              <button
                className="ann-tool-btn"
                onClick={handleUndo}
                disabled={currentPageAnnotations.length === 0}
                title="Undo last annotation"
              >
                <Undo2 size={15} />
                <span>Undo</span>
              </button>
              <button
                className="ann-tool-btn"
                onClick={handleClearCurrentPage}
                disabled={currentPageAnnotations.length === 0}
                title="Clear current page annotations"
              >
                <Trash2 size={15} />
                <span>Clear Page</span>
              </button>
            </div>

            {/* Navigation & Zoom */}
            <div className="viewport-nav-group">
              <button
                className="nav-btn"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
              </button>
              <span className="page-indicator">
                Page {currentPage} of {pdfHandle?.pageCount || 1}
              </span>
              <button
                className="nav-btn"
                disabled={currentPage >= (pdfHandle?.pageCount || 1)}
                onClick={() => setCurrentPage((p) => Math.min(pdfHandle?.pageCount || 1, p + 1))}
              >
                <ChevronRight size={16} />
              </button>

              <div className="zoom-controls">
                <button
                  className="zoom-btn"
                  onClick={() => setZoomScale((z) => Math.max(0.75, z - 0.25))}
                  title="Zoom Out"
                >
                  <ZoomOut size={14} />
                </button>
                <span className="zoom-label">{Math.round(zoomScale * 100)}%</span>
                <button
                  className="zoom-btn"
                  onClick={() => setZoomScale((z) => Math.min(2.5, z + 0.25))}
                  title="Zoom In"
                >
                  <ZoomIn size={14} />
                </button>
              </div>
            </div>

            {/* Export Button */}
            <div className="export-action-group">
              <button
                className="btn-export-primary"
                onClick={handleExport}
                disabled={isExporting}
              >
                {isExporting ? (
                  <>
                    <Loader2 size={15} className="spinner" />
                    <span>Exporting...</span>
                  </>
                ) : (
                  <>
                    <Download size={15} />
                    <span>Export PDF</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Canvas Viewport Area */}
          <div className="viewport-scroll-container">
            <div
              className="canvas-stage-wrapper"
              style={{
                width: pageSize.width * zoomScale,
                height: pageSize.height * zoomScale,
              }}
            >
              {/* PDF.js Canvas */}
              <canvas ref={canvasRef} className="pdf-stage-canvas" />

              {/* Interactive Markup Overlay */}
              <div
                ref={overlayRef}
                className={`markup-overlay-layer tool-cursor-${activeTool}`}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
              >
                {/* Render already placed annotations on this page */}
                {currentPageAnnotations.map((ann) => {
                  const screenX = ann.x * zoomScale;
                  // PDF coordinate origin is bottom-left, convert back to top-left screen
                  const screenY = (pageSize.height - ann.y) * zoomScale;
                  const screenW = (ann.width || 0) * zoomScale;
                  const screenH = (ann.height || 0) * zoomScale;

                  if (ann.type === 'highlight') {
                    const topY = (pageSize.height - ann.y - (ann.height || 0)) * zoomScale;
                    return (
                      <div
                        key={ann.id}
                        className="placed-highlight"
                        style={{
                          left: screenX,
                          top: topY,
                          width: screenW,
                          height: screenH,
                          backgroundColor: ann.color,
                          opacity: ann.opacity ?? 0.35,
                        }}
                      />
                    );
                  }

                  if (ann.type === 'text') {
                    return (
                      <div
                        key={ann.id}
                        className="placed-text"
                        style={{
                          left: screenX,
                          top: screenY - (ann.fontSize || 14) * zoomScale,
                          fontSize: `${(ann.fontSize || 14) * zoomScale}px`,
                          color: ann.color || '#000000',
                        }}
                      >
                        {ann.text}
                      </div>
                    );
                  }

                  if (ann.type === 'rect') {
                    const topY = (pageSize.height - ann.y - (ann.height || 0)) * zoomScale;
                    return (
                      <div
                        key={ann.id}
                        className="placed-rect"
                        style={{
                          left: screenX,
                          top: topY,
                          width: screenW,
                          height: screenH,
                          borderColor: ann.color || '#ef4444',
                        }}
                      />
                    );
                  }

                  if (ann.type === 'line' && ann.x2 !== undefined && ann.y2 !== undefined) {
                    const x1 = ann.x * zoomScale;
                    const y1 = (pageSize.height - ann.y) * zoomScale;
                    const x2 = ann.x2 * zoomScale;
                    const y2 = (pageSize.height - ann.y2) * zoomScale;

                    return (
                      <svg
                        key={ann.id}
                        className="placed-svg-line"
                        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
                      >
                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={ann.color || '#3b82f6'} strokeWidth={2} />
                      </svg>
                    );
                  }

                  return null;
                })}

                {/* Active drawing rubberband preview */}
                {isDrawing && drawStart && currentDraw && (
                  <>
                    {activeTool === 'highlight' && (
                      <div
                        className="rubberband-highlight"
                        style={{
                          left: Math.min(drawStart.x, currentDraw.x),
                          top: Math.min(drawStart.y, currentDraw.y),
                          width: Math.abs(currentDraw.x - drawStart.x),
                          height: Math.abs(currentDraw.y - drawStart.y),
                          backgroundColor: activeColor,
                        }}
                      />
                    )}
                    {activeTool === 'rect' && (
                      <div
                        className="rubberband-rect"
                        style={{
                          left: Math.min(drawStart.x, currentDraw.x),
                          top: Math.min(drawStart.y, currentDraw.y),
                          width: Math.abs(currentDraw.x - drawStart.x),
                          height: Math.abs(currentDraw.y - drawStart.y),
                          borderColor: activeColor,
                        }}
                      />
                    )}
                    {activeTool === 'line' && (
                      <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                        <line
                          x1={drawStart.x}
                          y1={drawStart.y}
                          x2={currentDraw.x}
                          y2={currentDraw.y}
                          stroke={activeColor}
                          strokeWidth={2}
                          strokeDasharray="4 4"
                        />
                      </svg>
                    )}
                  </>
                )}

                {/* Text Note Input Popover */}
                {textInputPrompt && (
                  <div
                    className="text-note-popover"
                    style={{ left: textInputPrompt.x, top: textInputPrompt.y }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      className="text-popover-input"
                      placeholder="Type text note..."
                      autoFocus
                      value={textNoteValue}
                      onChange={(e) => setTextNoteValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveTextNote();
                        if (e.key === 'Escape') setTextInputPrompt(null);
                      }}
                    />
                    <div className="popover-actions">
                      <button className="btn-popover-save" onClick={handleSaveTextNote}>
                        Add
                      </button>
                      <button
                        className="btn-popover-cancel"
                        onClick={() => setTextInputPrompt(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {error && (
            <div className="workspace-error-banner" style={{ margin: '12px' }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
