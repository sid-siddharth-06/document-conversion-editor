import { FileStack } from 'lucide-react';
import { HealthStatus, ToolCategory } from '../types';

interface HeaderProps {
  health?: HealthStatus | null;
  gotenbergOnline?: boolean;
  libreofficeOnline?: boolean;
  selectedCategory: ToolCategory | 'all';
  onSelectCategory: (category: ToolCategory | 'all') => void;
  onRefreshHealth?: () => void;
  onGoHome: () => void;
  onOpenDevQA?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  selectedCategory,
  onSelectCategory,
  onGoHome,
  onOpenDevQA,
}) => {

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

        {/* Header Actions */}
        {onOpenDevQA && (
          <div className="header-status">
            <button
              className="btn-qa-header"
              onClick={onOpenDevQA}
              title="Open Manual QA Dashboard (/dev/conversion-test)"
            >
              🧪 QA Test
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
