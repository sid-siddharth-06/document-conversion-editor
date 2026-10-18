import React, { useRef, useState } from 'react';
import { UploadCloud, AlertCircle, FileCheck2 } from 'lucide-react';
import { formatBytes } from '../utils/formatters';

interface UploadDropzoneProps {
  acceptedExtensions: string[];
  maxSizeBytes?: number;
  onFileSelected: (file: File) => void;
  title?: string;
  subtitle?: string;
  disabled?: boolean;
}

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  acceptedExtensions,
  maxSizeBytes = 50 * 1024 * 1024, // 50 MB
  onFileSelected,
  title = 'Select or drop your file here',
  subtitle,
  disabled = false,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleValidateAndSelect = (file: File) => {
    setValidationError(null);

    // Validate file size
    if (file.size > maxSizeBytes) {
      setValidationError(
        `File size (${formatBytes(file.size)}) exceeds the maximum allowed limit of ${formatBytes(maxSizeBytes)}.`
      );
      return;
    }

    if (file.size === 0) {
      setValidationError('Selected file is empty (0 Bytes). Please upload a valid document.');
      return;
    }

    // Validate extension if extensions are specified
    if (acceptedExtensions.length > 0) {
      const fileNameLower = file.name.toLowerCase();
      const hasValidExt = acceptedExtensions.some((ext) => fileNameLower.endsWith(ext.toLowerCase()));
      if (!hasValidExt) {
        setValidationError(
          `Invalid file format. Please select a document ending in: ${acceptedExtensions.join(', ')}`
        );
        return;
      }
    }

    onFileSelected(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (disabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      handleValidateAndSelect(file);
    }
  };

  const handleClick = () => {
    if (disabled) return;
    fileInputRef.current?.click();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      handleValidateAndSelect(file);
      // Reset input value so re-selecting same file triggers change
      e.target.value = '';
    }
  };

  const acceptString = acceptedExtensions.join(',');

  return (
    <div className="upload-dropzone-container">
      <div
        className={`upload-dropzone ${isDragOver ? 'drag-over' : ''} ${disabled ? 'disabled' : ''} ${
          validationError ? 'has-error' : ''
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="Upload file area"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={acceptString}
          onChange={handleInputChange}
          style={{ display: 'none' }}
          disabled={disabled}
        />

        <div className="dropzone-icon-box">
          <UploadCloud size={38} className="dropzone-icon" />
        </div>

        <div className="dropzone-content">
          <h3 className="dropzone-title">{title}</h3>
          <p className="dropzone-subtitle">
            {subtitle || `Drag & drop file or browse your device (Max: ${formatBytes(maxSizeBytes)})`}
          </p>
          <div className="dropzone-badges">
            <span className="badge-formats">Supported: {acceptedExtensions.join(' ')}</span>
            <span className="badge-limit">Limit: {formatBytes(maxSizeBytes)}</span>
          </div>
        </div>
      </div>

      {validationError && (
        <div className="dropzone-error-banner" role="alert">
          <AlertCircle size={16} />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  );
};
