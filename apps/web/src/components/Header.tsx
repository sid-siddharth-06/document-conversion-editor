import React from 'react';
import { FileStack, Server, ShieldCheck, AlertCircle, RefreshCw } from 'lucide-react';
import { HealthStatus, ToolCategory } from '../types';

interface HeaderProps {
  health: HealthStatus | null;
  gotenbergOnline: boolean;
  libreofficeOnline?: boolean;
  selectedCategory: ToolCategory | 'all';
  onSelectCategory: (category: ToolCategory | 'all') => void;
  onRefreshHealth: () => void;
  onGoHome: () => void;
  onOpenDevQA?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  health,
  gotenbergOnline,
  libreofficeOnline,
  selectedCategory,
  onSelectCategory,
  onRefreshHealth,
  onGoHome,
  onOpenDevQA,
}) => {
  const isApiOnline = health?.services?.api ?? false;

  return (
    <header className="site-header">
      <div className="header-inner">
        {/* Brand / Logo */}
        <div className="brand" onClick={onGoHome} role="button" tabIndex={0} style={{ cursor: 'pointer' }}>
          <div className="brand-logo">
            <FileStack size={26} color="#00f2fe" />
          </div>
          <div className="brand-text">
            <div className="brand-title">
              <span className="gradient-text">DocMorph</span> Studio
            </div>
            <div className="brand-tagline">Commercial Document Conversion & Editing</div>
          </div>
        </div>

        {/* Category Navigation */}
        <nav className="header-nav">
          <button
            className={`nav-link ${selectedCategory === 'all' ? 'active' : ''}`}
            onClick={() => onSelectCategory('all')}
          >
            All Tools
          </button>
          <button
            className={`nav-link ${selectedCategory === 'convert-to-pdf' ? 'active' : ''}`}
            onClick={() => onSelectCategory('convert-to-pdf')}
          >
            Convert to PDF
          </button>
          <button
            className={`nav-link ${selectedCategory === 'convert-from-pdf' ? 'active' : ''}`}
            onClick={() => onSelectCategory('convert-from-pdf')}
          >
            Convert from PDF
          </button>
          <button
            className={`nav-link ${selectedCategory === 'pdf-tools' ? 'active' : ''}`}
            onClick={() => onSelectCategory('pdf-tools')}
          >
            PDF Tools
          </button>
          <button
            className={`nav-link ${selectedCategory === 'office-data' ? 'active' : ''}`}
            onClick={() => onSelectCategory('office-data')}
          >
            Office & Sheets
          </button>
        </nav>

        {/* Live Service Status Indicator */}
        <div className="header-status">
          <div className="status-badges">
            <div className={`status-pill ${isApiOnline ? 'pill-online' : 'pill-offline'}`}>
              <span className="status-dot"></span>
              <span>API: {isApiOnline ? 'Online' : 'Offline'}</span>
            </div>

            {libreofficeOnline ? (
              <div
                className="status-pill pill-online"
                title="LibreOffice Windows native engine active (Local soffice.exe)"
              >
                <ShieldCheck size={12} />
                <span>LibreOffice: Ready</span>
              </div>
            ) : (
              <div
                className={`status-pill ${gotenbergOnline ? 'pill-online' : 'pill-docker-notice'}`}
                title={
                  gotenbergOnline
                    ? 'Gotenberg LibreOffice Docker engine is active'
                    : 'Gotenberg container offline: Word/Excel/PPT conversions await local LibreOffice or Docker'
                }
              >
                <Server size={12} />
                <span>Gotenberg: {gotenbergOnline ? 'Ready' : 'Docker Offline'}</span>
              </div>
            )}

            <button
              className="refresh-btn"
              onClick={onRefreshHealth}
              title="Refresh engine health status"
              aria-label="Refresh status"
            >
              <RefreshCw size={13} />
            </button>

            {onOpenDevQA && (
              <button
                className="btn-qa-header"
                onClick={onOpenDevQA}
                title="Open Manual QA Dashboard (/dev/conversion-test)"
              >
                🧪 QA Test
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
