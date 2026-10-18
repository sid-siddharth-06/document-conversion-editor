import React, { useState, useEffect } from 'react';
import { CapabilityRegistry, ProviderCapability } from '@dce/conversion';
import { Header } from './components/Header';
import { ToolGrid } from './components/ToolGrid';
import { ToolView } from './components/ToolView';
import { ConversionQADashboard } from './components/ConversionQADashboard';
import { MergePdfWorkspace } from './components/pdf-tools/MergePdfWorkspace';
import { SplitPdfWorkspace } from './components/pdf-tools/SplitPdfWorkspace';
import { OrganizePdfWorkspace } from './components/pdf-tools/OrganizePdfWorkspace';
import { AnnotatePdfWorkspace } from './components/pdf-tools/AnnotatePdfWorkspace';
import { Footer } from './components/Footer';
import { CONVERSION_TOOLS } from './utils/toolsConfig';
import { apiClient } from './api/client';
import { ToolDefinition, ToolCategory, HealthStatus } from './types';
import { Sparkles, ArrowRight, ShieldCheck, Zap, RefreshCw } from 'lucide-react';

export default function App() {
  const [capabilities, setCapabilities] = useState<ProviderCapability[]>(() => {
    return CapabilityRegistry.getInstance().getAllCapabilities();
  });
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [gotenbergOnline, setGotenbergOnline] = useState<boolean>(false);
  const [libreofficeOnline, setLibreofficeOnline] = useState<boolean>(false);
  const [selectedTool, setSelectedTool] = useState<ToolDefinition | null>(null);
  const [isDevQA, setIsDevQA] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory | 'all'>('all');
  const [loadingCapabilities, setLoadingCapabilities] = useState<boolean>(true);

  // Sync with browser routing (e.g. #/tool/jpg-to-pdf, #/dev/conversion-test, /dev/conversion-test)
  useEffect(() => {
    const handleRouteSync = () => {
      const hash = window.location.hash;
      const pathname = window.location.pathname;

      if (hash === '#/dev/conversion-test' || pathname === '/dev/conversion-test') {
        setIsDevQA(true);
        setSelectedTool(null);
        return;
      }

      setIsDevQA(false);

      if (hash.startsWith('#/tool/')) {
        const toolId = hash.replace('#/tool/', '');
        const matchedTool = CONVERSION_TOOLS.find((t) => t.id === toolId);
        if (matchedTool) {
          setSelectedTool(matchedTool);
          return;
        }
      }
      setSelectedTool(null);
    };

    handleRouteSync();
    window.addEventListener('hashchange', handleRouteSync);
    window.addEventListener('popstate', handleRouteSync);
    return () => {
      window.removeEventListener('hashchange', handleRouteSync);
      window.removeEventListener('popstate', handleRouteSync);
    };
  }, []);

  // Fetch capabilities & health from Fastify API
  const refreshSystemData = async () => {
    setLoadingCapabilities(true);
    try {
      const [capRes, healthRes] = await Promise.allSettled([
        apiClient.getCapabilities(),
        apiClient.getHealth(),
      ]);

      if (capRes.status === 'fulfilled' && capRes.value.success) {
        setCapabilities(capRes.value.capabilities);
        if (capRes.value.systemStatus?.gotenbergOnline !== undefined) {
          setGotenbergOnline(capRes.value.systemStatus.gotenbergOnline);
        }
        if (capRes.value.systemStatus?.libreofficeOnline !== undefined) {
          setLibreofficeOnline(capRes.value.systemStatus.libreofficeOnline);
        }
      }

      if (healthRes.status === 'fulfilled') {
        setHealth(healthRes.value);
        if (healthRes.value.services?.gotenberg !== undefined) {
          setGotenbergOnline(healthRes.value.services.gotenberg);
        }
        if (healthRes.value.services?.libreoffice !== undefined) {
          setLibreofficeOnline(healthRes.value.services.libreoffice);
        }
      }
    } catch {
      // Fallback already populated via CapabilityRegistry
    } finally {
      setLoadingCapabilities(false);
    }
  };

  useEffect(() => {
    refreshSystemData();
  }, []);

  const handleSelectTool = (tool: ToolDefinition) => {
    setIsDevQA(false);
    window.location.hash = `#/tool/${tool.id}`;
    setSelectedTool(tool);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoHome = () => {
    window.location.hash = '';
    setIsDevQA(false);
    setSelectedTool(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenDevQA = () => {
    window.location.hash = '#/dev/conversion-test';
    setIsDevQA(true);
    setSelectedTool(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCategory = (cat: ToolCategory | 'all') => {
    setSelectedCategory(cat);
    if (selectedTool || isDevQA) {
      handleGoHome();
    }
  };

  return (
    <div className="app-layout">
      {/* Top Header */}
      <Header
        health={health}
        gotenbergOnline={gotenbergOnline}
        libreofficeOnline={libreofficeOnline}
        selectedCategory={selectedCategory}
        onSelectCategory={handleSelectCategory}
        onRefreshHealth={refreshSystemData}
        onGoHome={handleGoHome}
        onOpenDevQA={handleOpenDevQA}
      />

      {/* Main Content Area */}
      <main className="main-content">
        {isDevQA ? (
          <ConversionQADashboard
            capabilities={capabilities}
            health={health}
            gotenbergOnline={gotenbergOnline}
            libreofficeOnline={libreofficeOnline}
            onBack={handleGoHome}
            onRefreshHealth={refreshSystemData}
          />
        ) : selectedTool ? (
          selectedTool.pdfToolAction === 'merge' ? (
            <MergePdfWorkspace onBack={handleGoHome} />
          ) : selectedTool.pdfToolAction === 'split' ? (
            <SplitPdfWorkspace onBack={handleGoHome} />
          ) : selectedTool.pdfToolAction === 'organize' ? (
            <OrganizePdfWorkspace onBack={handleGoHome} />
          ) : selectedTool.pdfToolAction === 'annotate' ? (
            <AnnotatePdfWorkspace onBack={handleGoHome} />
          ) : (
            <ToolView
              tool={selectedTool}
              capabilities={capabilities}
              gotenbergOnline={gotenbergOnline}
              libreofficeOnline={libreofficeOnline}
              onBack={handleGoHome}
              onRefreshHealth={refreshSystemData}
            />
          )
        ) : (
          <div className="homepage-container">
            {/* Hero Section */}
            <section className="hero-section">
              <div className="hero-badge">
                <Sparkles size={14} color="#00f2fe" />
                <span>Commercial Document Suite — Free-First Engine</span>
              </div>

              <h1 className="hero-title">
                Every Document Tool You Need, <br />
                <span className="gradient-text">100% Free & Open-Source</span>
              </h1>

              <p className="hero-subtitle">
                High-fidelity conversions for PDF, Word, Excel, PowerPoint, Text, and high-resolution
                images. Backed by private local storage, Redis queues, and Zero-Vendor lock-in.
              </p>

              {/* Quick Jump Tool Chips */}
              <div className="quick-chips">
                <span className="quick-chips-label">Popular:</span>
                {CONVERSION_TOOLS.filter((t) =>
                  ['jpg-to-pdf', 'pdf-to-png', 'text-to-pdf', 'pdf-to-jpg'].includes(t.id)
                ).map((chipTool) => (
                  <button
                    key={chipTool.id}
                    className="quick-chip-btn"
                    onClick={() => handleSelectTool(chipTool)}
                  >
                    {chipTool.title}
                  </button>
                ))}
              </div>
            </section>

            {/* Categorized Tools Grid */}
            <ToolGrid
              tools={CONVERSION_TOOLS}
              capabilities={capabilities}
              selectedCategory={selectedCategory}
              gotenbergOnline={gotenbergOnline}
              libreofficeOnline={libreofficeOnline}
              onSelectTool={handleSelectTool}
            />
          </div>
        )}
      </main>

      {/* Site Footer */}
      <Footer onOpenDevQA={handleOpenDevQA} />
    </div>
  );
}
