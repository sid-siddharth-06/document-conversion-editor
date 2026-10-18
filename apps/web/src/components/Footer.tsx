import React from 'react';
import { ShieldCheck, Cpu, Lock } from 'lucide-react';

interface FooterProps {
  onOpenDevQA?: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenDevQA }) => {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-features">
          <div className="feature-item">
            <Lock size={18} color="#00f2fe" />
            <div>
              <strong>100% Private Document Processing</strong>
              <p>Uploaded documents are processed locally and securely wiped following conversion.</p>
            </div>
          </div>

          <div className="feature-item">
            <ShieldCheck size={18} color="#10b981" />
            <div>
              <strong>Free-First Architecture</strong>
              <p>Powered by open-source engines (Gotenberg, pdf-lib, Sharp, PDF.js).</p>
            </div>
          </div>

          <div className="feature-item">
            <Cpu size={18} color="#a855f7" />
            <div>
              <strong>Enterprise Background Queue</strong>
              <p>Fastify backend, Redis BullMQ workers, and S3/MinIO signed object storage.</p>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© 2026 DocMorph Studio — Commercial Document Conversion & Editing Platform.</p>
          <div className="footer-links">
            <span className="footer-tech">React + Vite + TypeScript Monorepo</span>
            {onOpenDevQA && (
              <button className="footer-qa-link" onClick={onOpenDevQA}>
                🧪 Developer QA Dashboard
              </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};
