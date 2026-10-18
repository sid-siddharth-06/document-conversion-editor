import React, { useState } from 'react';
import {
  FileText,
  Image,
  Sheet,
  Presentation,
  AlignLeft,
  FileType,
  FileCode2,
  Table,
  FileSpreadsheet,
  ArrowRight,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Server,
  Combine,
  Scissors,
  LayoutGrid,
  Highlighter,
} from 'lucide-react';
import { ToolDefinition, ToolCategory } from '../types';
import { ProviderCapability } from '@dce/conversion';

interface ToolGridProps {
  tools: ToolDefinition[];
  capabilities: ProviderCapability[];
  selectedCategory: ToolCategory | 'all';
  gotenbergOnline: boolean;
  libreofficeOnline?: boolean;
  onSelectTool: (tool: ToolDefinition) => void;
}

export const ToolGrid: React.FC<ToolGridProps> = ({
  tools,
  capabilities,
  selectedCategory,
  gotenbergOnline,
  libreofficeOnline,
  onSelectTool,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  // Map icon strings to Lucide components
  const getToolIcon = (name: string, color: string) => {
    const props = { size: 28, color };
    switch (name) {
      case 'Image':
        return <Image {...props} />;
      case 'FileText':
        return <FileText {...props} />;
      case 'Sheet':
        return <Sheet {...props} />;
      case 'Presentation':
        return <Presentation {...props} />;
      case 'AlignLeft':
        return <AlignLeft {...props} />;
      case 'FileType':
        return <FileType {...props} />;
      case 'FileCode2':
        return <FileCode2 {...props} />;
      case 'Table':
        return <Table {...props} />;
      case 'FileSpreadsheet':
        return <FileSpreadsheet {...props} />;
      case 'Combine':
        return <Combine {...props} />;
      case 'Scissors':
        return <Scissors {...props} />;
      case 'LayoutGrid':
        return <LayoutGrid {...props} />;
      case 'Highlighter':
        return <Highlighter {...props} />;
      default:
        return <FileText {...props} />;
    }
  };

  const getToolStatusBadge = (tool: ToolDefinition) => {
    if (tool.pdfToolAction) {
      return (
        <span className="badge-status status-ready">
          <CheckCircle2 size={11} /> READY TO USE
        </span>
      );
    }

    const cap = capabilities.find((c) => c.direction === tool.direction);
    const status = cap?.status;

    if (tool.requiresDocker) {
      if (libreofficeOnline) {
        return (
          <span
            className="badge-status status-ready"
            title="Local Windows LibreOffice engine active"
          >
            <CheckCircle2 size={11} /> LIBREOFFICE READY
          </span>
        );
      }
      return (
        <span
          className={`badge-status ${gotenbergOnline ? 'status-ready' : 'status-docker'}`}
          title={
            gotenbergOnline
              ? 'Gotenberg LibreOffice engine online'
              : 'Requires local LibreOffice or Gotenberg Docker container'
          }
        >
          <Server size={11} />
          {gotenbergOnline ? 'DOCKER ACTIVE' : 'REQUIRES DOCKER'}
        </span>
      );
    }

    if (status === 'READY FOR IMPLEMENTATION') {
      return (
        <span className="badge-status status-ready">
          <CheckCircle2 size={11} /> VERIFIED & READY
        </span>
      );
    }

    if (status === 'FREE PROOF OF CONCEPT REQUIRED') {
      return (
        <span className="badge-status status-poc">
          <Clock size={11} /> PROOF OF CONCEPT
        </span>
      );
    }

    if (status?.includes('PAUSED')) {
      return (
        <span className="badge-status status-paused">
          <AlertTriangle size={11} /> PAUSED
        </span>
      );
    }

    return null;
  };

  // Filter tools by category and search
  const filteredTools = tools.filter((tool) => {
    const matchesCategory = selectedCategory === 'all' || tool.category === selectedCategory;
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !query ||
      tool.title.toLowerCase().includes(query) ||
      tool.description.toLowerCase().includes(query) ||
      tool.sourceFormat.toLowerCase().includes(query) ||
      tool.targetFormat.toLowerCase().includes(query) ||
      (tool.direction ? tool.direction.toLowerCase().includes(query) : false);

    return matchesCategory && matchesSearch;
  });

  return (
    <section className="tool-grid-section">
      {/* Search & Filter Toolbar */}
      <div className="tool-toolbar">
        <div className="search-box">
          <Search size={18} className="search-icon" />
          <input
            type="text"
            placeholder="Search tools (e.g. JPG, PDF, Excel, Word)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="search-input"
            aria-label="Search conversion tools"
          />
          {searchQuery && (
            <button className="search-clear-btn" onClick={() => setSearchQuery('')}>
              ×
            </button>
          )}
        </div>

        <div className="tools-count">
          Showing <strong>{filteredTools.length}</strong> conversion tools
        </div>
      </div>

      {/* Grid of Tools */}
      {filteredTools.length === 0 ? (
        <div className="no-tools-found">
          <p>No conversion tools matched "{searchQuery}".</p>
          <button className="btn-secondary" onClick={() => setSearchQuery('')}>
            Clear Search Filter
          </button>
        </div>
      ) : (
        <div className="tools-cards-grid">
          {filteredTools.map((tool) => {
            const cap = capabilities.find((c) => c.direction === tool.direction);
            const isPaused = cap?.status?.includes('PAUSED');

            return (
              <div
                key={tool.id}
                className={`tool-card ${isPaused ? 'tool-card-paused' : ''}`}
                onClick={() => onSelectTool(tool)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTool(tool);
                  }
                }}
              >
                <div className="tool-card-header">
                  <div
                    className="tool-card-icon"
                    style={{
                      background: `linear-gradient(135deg, ${tool.accentColor}22 0%, ${tool.accentColor}11 100%)`,
                      borderColor: `${tool.accentColor}44`,
                    }}
                  >
                    {getToolIcon(tool.iconName, tool.accentColor)}
                  </div>
                  <div className="tool-status-container">{getToolStatusBadge(tool)}</div>
                </div>

                <div className="tool-card-body">
                  <h3 className="tool-card-title">{tool.title}</h3>
                  <p className="tool-card-desc">{tool.description}</p>
                </div>

                <div className="tool-card-footer">
                  <div className="format-flow">
                    <span className="format-badge format-src">{tool.sourceFormat.toUpperCase()}</span>
                    <ArrowRight size={13} className="flow-arrow" />
                    <span className="format-badge format-tgt">{tool.targetFormat.toUpperCase()}</span>
                  </div>

                  <span className="open-tool-link">
                    Open Tool <ArrowRight size={14} />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
