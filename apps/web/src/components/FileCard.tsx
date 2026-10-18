import React, { useRef } from 'react';
import { FileText, Trash2, RefreshCw, FileCheck } from 'lucide-react';
import { formatBytes, getFileExtension } from '../utils/formatters';

interface FileCardProps {
  file: File;
  onRemove: () => void;
  onReplace: (file: File) => void;
  acceptedExtensions: string[];
  disabled?: boolean;
}

export const FileCard: React.FC<FileCardProps> = ({
  file,
  onRemove,
  onReplace,
  acceptedExtensions,
  disabled = false,
}) => {
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const ext = getFileExtension(file.name).toUpperCase();

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onReplace(e.target.files[0]);
      e.target.value = '';
    }
  };

  return (
    <div className="file-card">
      <input
        ref={replaceInputRef}
        type="file"
        accept={acceptedExtensions.join(',')}
        onChange={handleInputChange}
        style={{ display: 'none' }}
        disabled={disabled}
      />

      <div className="file-card-main">
        <div className="file-icon-badge">
          <FileCheck size={24} color="#00f2fe" />
          <span className="file-ext-tag">{ext || 'FILE'}</span>
        </div>

        <div className="file-details">
          <div className="file-name" title={file.name}>
            {file.name}
          </div>
          <div className="file-meta">
            <span className="file-size">{formatBytes(file.size)}</span>
            <span className="file-type">{file.type || 'Standard Document'}</span>
          </div>
        </div>
      </div>

      <div className="file-card-actions">
        <button
          className="btn-replace"
          onClick={() => replaceInputRef.current?.click()}
          disabled={disabled}
          title="Choose a different document"
          type="button"
        >
          <RefreshCw size={14} />
          <span>Replace</span>
        </button>

        <button
          className="btn-remove"
          onClick={onRemove}
          disabled={disabled}
          title="Remove selected document"
          type="button"
          aria-label="Remove document"
        >
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
};
