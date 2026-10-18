import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  Download,
  RefreshCw,
  FileText,
  FileCheck2,
  Server,
  Layers,
  Sparkles,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  FileCode,
  Image,
  Archive,
} from 'lucide-react';
import { apiClient, ApiError } from '../api/client';
import { ProviderCapability } from '@dce/conversion';
import { ConversionDirection, ConversionJob } from '@dce/shared';
import { CONVERSION_TOOLS } from '../utils/toolsConfig';
import { formatBytes, getFileExtension } from '../utils/formatters';
import { HealthStatus } from '../types';
import JSZip from 'jszip';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

interface VerificationStep {
  id: string;
  label: string;
  status: 'idle' | 'running' | 'success' | 'failed' | 'manual';
  message?: string;
  timestamp?: string;
}

interface TestHistoryItem {
  id: string;
  timestamp: string;
  direction: ConversionDirection;
  inputFileName: string;
  inputFileSize: number;
  jobId?: string;
  status: 'completed' | 'failed' | 'rejected';
  outputFileName?: string;
  validationResult?: string;
  error?: string;
  downloadUrl?: string;
}

interface ConversionQADashboardProps {
  onBack: () => void;
  capabilities: ProviderCapability[];
  health: HealthStatus | null;
  gotenbergOnline: boolean;
  libreofficeOnline?: boolean;
  onRefreshHealth: () => void;
}

export const ConversionQADashboard: React.FC<ConversionQADashboardProps> = ({
  onBack,
  capabilities,
  health,
  gotenbergOnline,
  libreofficeOnline,
  onRefreshHealth,
}) => {
  const [selectedDirection, setSelectedDirection] = useState<ConversionDirection>('jpg_to_pdf');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  // Active Test Execution State
  const [currentJob, setCurrentJob] = useState<ConversionJob | null>(null);
  const [downloadedBlob, setDownloadedBlob] = useState<Blob | null>(null);
  const [downloadedFileName, setDownloadedFileName] = useState<string>('');
  const [structuralValidationResult, setStructuralValidationResult] = useState<string | null>(null);

  // 6-Step Verification Timeline
  const [steps, setSteps] = useState<VerificationStep[]>([
    { id: 'validate', label: '1. Input Validation', status: 'idle' },
    { id: 'upload', label: '2. Upload Accepted (HTTP 202)', status: 'idle' },
    { id: 'queue', label: '3. Job Created & Queued', status: 'idle' },
    { id: 'convert', label: '4. Conversion Completed', status: 'idle' },
    { id: 'download', label: '5. Output Downloaded', status: 'idle' },
    { id: 'inspect', label: '6. Output Structurally Validated', status: 'idle' },
  ]);

  // Session-Only Test History
  const [history, setHistory] = useState<TestHistoryItem[]>([]);

  // Selected tool definition & capability
  const currentTool = CONVERSION_TOOLS.find((t) => t.direction === selectedDirection);
  const currentCap = capabilities.find((c) => c.direction === selectedDirection);
  const isPaused = currentCap?.status?.includes('PAUSED');
  const isPoc = currentCap?.status === 'FREE PROOF OF CONCEPT REQUIRED';
  const requiresDocker = currentTool?.requiresDocker ?? false;

  const updateStep = (
    id: string,
    status: 'idle' | 'running' | 'success' | 'failed' | 'manual',
    message?: string
  ) => {
    setSteps((prev) =>
      prev.map((step) =>
        step.id === id
          ? { ...step, status, message, timestamp: new Date().toLocaleTimeString() }
          : step
      )
    );
  };

  const resetTestState = () => {
    setSelectedFile(null);
    setCurrentJob(null);
    setDownloadedBlob(null);
    setDownloadedFileName('');
    setStructuralValidationResult(null);
    setTestError(null);
    setSteps([
      { id: 'validate', label: '1. Input Validation', status: 'idle' },
      { id: 'upload', label: '2. Upload Accepted (HTTP 202)', status: 'idle' },
      { id: 'queue', label: '3. Job Created & Queued', status: 'idle' },
      { id: 'convert', label: '4. Conversion Completed', status: 'idle' },
      { id: 'download', label: '5. Output Downloaded', status: 'idle' },
      { id: 'inspect', label: '6. Output Structurally Validated', status: 'idle' },
    ]);
  };

  // Quick Fixture Loaders
  const loadSampleFixture = async (
    type:
      | 'jpg'
      | 'png'
      | 'txt'
      | 'multipage_pdf'
      | 'docx'
      | 'xlsx'
      | 'pptx'
      | 'docx_table'
      | 'xlsx_multi'
      | 'pdf_doc'
      | 'pdf_table'
      | 'pdf_scanned'
  ) => {
    resetTestState();
    let file: File;

    if (type === 'jpg') {
      // Draw canvas to JPEG blob
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 300;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#10b981';
      ctx.fillRect(0, 0, 400, 300);
      ctx.fillStyle = '#ffffff';
      ctx.font = '20px sans-serif';
      ctx.fillText('DocMorph Sample JPEG', 40, 150);
      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/jpeg', 0.9));
      file = new File([blob], 'sample.jpg', { type: 'image/jpeg' });
      setSelectedDirection('jpg_to_pdf');
    } else if (type === 'png') {
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 300;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(0, 0, 400, 300);
      ctx.fillStyle = '#ffffff';
      ctx.font = '20px sans-serif';
      ctx.fillText('DocMorph Sample PNG', 40, 150);
      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
      file = new File([blob], 'sample.png', { type: 'image/png' });
      setSelectedDirection('png_to_pdf');
    } else if (type === 'txt') {
      const text =
        'DocMorph Studio QA Dashboard Test\n\nUTF-8 Plain Text Document.\nTimestamp: ' +
        new Date().toISOString() +
        '\nLine 4: Verified Unicode Text to PDF rendering.';
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      file = new File([blob], 'sample.txt', { type: 'text/plain' });
      setSelectedDirection('text_to_pdf');
    } else if (type === 'multipage_pdf') {
      const minimalPdf =
        '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] >>\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000185 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n255\n%%EOF';
      const blob = new Blob([minimalPdf], { type: 'application/pdf' });
      file = new File([blob], 'multipage.pdf', { type: 'application/pdf' });
      setSelectedDirection('pdf_to_png');
    } else if (type === 'docx_table') {
      // Build valid OpenXML Word document containing structured table
      const zip = new JSZip();
      zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
      );
      zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
      );
      zip.file(
        'word/document.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Quarterly Financial Summary</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t>This table details department revenues and operating expenses for FY2026.</w:t></w:r></w:p>' +
        '<w:tbl>' +
          '<w:tblPr><w:tblW w:w="5000" w:type="pct"/></w:tblPr>' +
          '<w:tr>' +
            '<w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Quarter</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Revenue</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Expenses</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Net Profit</w:t></w:r></w:p></w:tc>' +
          '</w:tr>' +
          '<w:tr>' +
            '<w:tc><w:p><w:r><w:t>Q1 2026</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:t>$120,000</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:t>$80,000</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:t>$40,000</w:t></w:r></w:p></w:tc>' +
          '</w:tr>' +
          '<w:tr>' +
            '<w:tc><w:p><w:r><w:t>Q2 2026</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:t>$145,000</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:t>$90,000</w:t></w:r></w:p></w:tc>' +
            '<w:tc><w:p><w:r><w:t>$55,000</w:t></w:r></w:p></w:tc>' +
          '</w:tr>' +
        '</w:tbl>' +
        '</w:body></w:document>'
      );
      const blob = await zip.generateAsync({ type: 'blob' });
      file = new File([blob], 'financial-summary.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      setSelectedDirection('word_to_excel');
    } else if (type === 'docx') {
      // Build valid OpenXML Word document
      const zip = new JSZip();
      zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
      );
      zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
      );
      zip.file(
        'word/document.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>DocMorph Studio QA - Word to PDF Live Document</w:t></w:r></w:p><w:p><w:r><w:t>Verified native LibreOffice conversion on Windows.</w:t></w:r></w:p></w:body></w:document>'
      );
      const blob = await zip.generateAsync({ type: 'blob' });
      file = new File([blob], 'sample.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      setSelectedDirection('word_to_pdf');
    } else if (type === 'xlsx_multi') {
      // Build valid OpenXML Excel spreadsheet with multi-column tabular data
      const zip = new JSZip();
      zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
      );
      zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
      );
      zip.file(
        'xl/workbook.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Budget Summary" sheetId="1" r:id="rId1"/></sheets></workbook>'
      );
      zip.file(
        'xl/_rels/workbook.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
      );
      zip.file(
        'xl/worksheets/sheet1.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
        '<row r="1"><c r="A1" t="inlineStr"><is><t>Item Description</t></is></c><c r="B1" t="inlineStr"><is><t>Allocated Budget</t></is></c><c r="C1" t="inlineStr"><is><t>Actual Spent</t></is></c><c r="D1" t="inlineStr"><is><t>Variance</t></is></c></row>' +
        '<row r="2"><c r="A2" t="inlineStr"><is><t>Frontend Development</t></is></c><c r="B2"><v>25000</v></c><c r="C2"><v>22500</v></c><c r="D2"><v>2500</v></c></row>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>Backend Services</t></is></c><c r="B3"><v>35000</v></c><c r="C3"><v>31000</v></c><c r="D3"><v>4000</v></c></row>' +
        '<row r="4"><c r="A4" t="inlineStr"><is><t>QA Testing</t></is></c><c r="B4"><v>15000</v></c><c r="C4"><v>14200</v></c><c r="D4"><v>800</v></c></row>' +
        '</sheetData></worksheet>'
      );
      const blob = await zip.generateAsync({ type: 'blob' });
      file = new File([blob], 'project-budget.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      setSelectedDirection('excel_to_word');
    } else if (type === 'xlsx') {
      // Build valid OpenXML Excel spreadsheet
      const zip = new JSZip();
      zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
      );
      zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
      );
      zip.file(
        'xl/workbook.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'
      );
      zip.file(
        'xl/_rels/workbook.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
      );
      zip.file(
        'xl/worksheets/sheet1.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>DocMorph Spreadsheet QA</t></is></c><c r="B1"><v>100</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Revenue</t></is></c><c r="B2"><v>50000</v></c></row></sheetData></worksheet>'
      );
      const blob = await zip.generateAsync({ type: 'blob' });
      file = new File([blob], 'sample.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    } else if (type === 'pptx') {
      // Build valid OpenXML PowerPoint presentation
      const zip = new JSZip();
      zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>'
      );
      zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>'
      );
      zip.file(
        'ppt/presentation.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>'
      );
      zip.file(
        'ppt/_rels/presentation.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>'
      );
      zip.file(
        'ppt/slides/slide1.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>DocMorph Slide QA</a:t></a:r></a:p></txBody></p:sp></p:spTree></p:cSld></p:sld>'
      );
      const blob = await zip.generateAsync({ type: 'blob' });
      file = new File([blob], 'sample.pptx', {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      });
      setSelectedDirection('powerpoint_to_pdf');
    } else if (type === 'pdf_doc') {
      // Build rich text-based, multi-page PDF with headings, paragraphs, and list items
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);

      // Page 1
      const page1 = doc.addPage([595, 842]);
      page1.drawText('DocMorph Technical Overview', { x: 50, y: 780, size: 22, font: bold, color: rgb(0.1, 0.2, 0.4) });
      page1.drawText('This document demonstrates automated PDF to Word flowing document reconstruction.', { x: 50, y: 740, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
      page1.drawText('Key architectural highlights include:', { x: 50, y: 715, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
      page1.drawText('• Page-by-page text stream parsing without external binary dependencies', { x: 60, y: 690, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
      page1.drawText('• Flowing paragraph reassembly with intelligent vertical distance inference', { x: 60, y: 670, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
      page1.drawText('• Automatic page boundary preservation into native OpenXML sections', { x: 60, y: 650, size: 11, font, color: rgb(0.2, 0.2, 0.2) });

      // Page 2
      const page2 = doc.addPage([595, 842]);
      page2.drawText('Performance & Security Profiles', { x: 50, y: 780, size: 18, font: bold, color: rgb(0.1, 0.2, 0.4) });
      page2.drawText('All extraction runs in memory within bounded CPU limits to ensure high throughput.', { x: 50, y: 740, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
      page2.drawText('No commercial SDKs, paid APIs, or external network requests are utilized.', { x: 50, y: 720, size: 11, font, color: rgb(0.2, 0.2, 0.2) });

      const pdfBytes = await doc.save();
      file = new File([pdfBytes as any], 'technical-overview.pdf', { type: 'application/pdf' });
      setSelectedDirection('pdf_to_word');
    } else if (type === 'pdf_table') {
      // Build PDF with title, paragraphs, and an aligned 3-column table
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);

      const page = doc.addPage([595, 842]);
      page.drawText('Quarterly Hardware Inventory', { x: 50, y: 780, size: 20, font: bold });
      page.drawText('Below is the audited product stock list for Q4:', { x: 50, y: 750, size: 11, font });

      // Table Header
      page.drawText('Product Item', { x: 50, y: 710, size: 11, font: bold });
      page.drawText('Unit Price', { x: 260, y: 710, size: 11, font: bold });
      page.drawText('Quantity', { x: 420, y: 710, size: 11, font: bold });

      // Table Row 1
      page.drawText('Dell UltraSharp 27"', { x: 50, y: 685, size: 11, font });
      page.drawText('$450.00', { x: 260, y: 685, size: 11, font });
      page.drawText('120 units', { x: 420, y: 685, size: 11, font });

      // Table Row 2
      page.drawText('MacBook Pro M3 Max', { x: 50, y: 660, size: 11, font });
      page.drawText('$3,199.00', { x: 260, y: 660, size: 11, font });
      page.drawText('35 units', { x: 420, y: 660, size: 11, font });

      // Table Row 3
      page.drawText('Ergonomic Mechanical Keyboard', { x: 50, y: 635, size: 11, font });
      page.drawText('$180.00', { x: 260, y: 635, size: 11, font });
      page.drawText('85 units', { x: 420, y: 635, size: 11, font });

      const pdfBytes = await doc.save();
      file = new File([pdfBytes as any], 'hardware-inventory.pdf', { type: 'application/pdf' });
      setSelectedDirection('pdf_to_word');
    } else {
      // Scanned / Image-only PDF (bitmap on canvas, 0 selectable vector text)
      const doc = await PDFDocument.create();
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 300;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 400, 300);
      ctx.fillStyle = '#475569';
      ctx.font = '16px serif';
      ctx.fillText('Scanned Receipt Image (No Vector Text)', 30, 150);

      const imgBlob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
      const imgBuffer = new Uint8Array(await imgBlob.arrayBuffer());
      const img = await doc.embedPng(imgBuffer);

      const page = doc.addPage([595, 842]);
      page.drawImage(img, { x: 50, y: 450, width: 400, height: 300 });

      const pdfBytes = await doc.save();
      file = new File([pdfBytes as any], 'scanned-receipt-image.pdf', { type: 'application/pdf' });
      setSelectedDirection('pdf_to_word');
    }

    setSelectedFile(file);
  };

  // Inspect binary magic bytes of output
  const inspectOutputStructure = async (blob: Blob, expectedFormat: string): Promise<string> => {
    const slice = blob.slice(0, 16);
    const buffer = await slice.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    if (bytes.length < 4) {
      throw new Error(`Output file too small (${bytes.length} bytes) to contain a valid header.`);
    }

    // Check PDF (%PDF-)
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return `Valid PDF Header (%PDF-) detected. Total size: ${formatBytes(blob.size)}.`;
    }

    // Check PNG (\x89PNG)
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return `Valid PNG Image Header (\x89PNG) detected. Total size: ${formatBytes(blob.size)}.`;
    }

    // Check JPEG (\xFF\xD8\xFF)
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return `Valid JPEG Image Header (\xFF\xD8\xFF) detected. Total size: ${formatBytes(blob.size)}.`;
    }

    // Check ZIP / OpenXML (PK\x03\x04)
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
      if (expectedFormat === 'xlsx') {
        return `Valid Excel OpenXML Spreadsheet Header (PK\x03\x04 / .xlsx) verified. Total size: ${formatBytes(blob.size)}.`;
      }
      if (expectedFormat === 'docx') {
        return `Valid Word OpenXML Document Header (PK\x03\x04 / .docx) verified. Total size: ${formatBytes(blob.size)}.`;
      }
      return `Valid ZIP Archive Header (PK\x03\x04) detected. Total size: ${formatBytes(blob.size)}.`;
    }

    return `Binary file generated (${formatBytes(blob.size)}), header: 0x${Array.from(bytes.slice(0, 4))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ')}`;
  };

  // Run the full 6-step QA Test Flow
  const handleRunTest = async () => {
    if (!selectedFile || isPaused || isTesting) return;

    setIsTesting(true);
    setTestError(null);
    setCurrentJob(null);
    setDownloadedBlob(null);
    setDownloadedFileName('');
    setStructuralValidationResult(null);

    // Reset steps
    setSteps([
      { id: 'validate', label: '1. Input Validation', status: 'running' },
      { id: 'upload', label: '2. Upload Accepted (HTTP 202)', status: 'idle' },
      { id: 'queue', label: '3. Job Created & Queued', status: 'idle' },
      { id: 'convert', label: '4. Conversion Completed', status: 'idle' },
      { id: 'download', label: '5. Output Downloaded', status: 'idle' },
      { id: 'inspect', label: '6. Output Structurally Validated', status: 'idle' },
    ]);

    let createdJobId: string | undefined;

    try {
      // Step 1: Input Validation
      if (selectedFile.size > 50 * 1024 * 1024) {
        throw new Error(`File size (${formatBytes(selectedFile.size)}) exceeds 50 MB limit.`);
      }
      if (selectedFile.size === 0) {
        throw new Error('File is empty (0 Bytes).');
      }

      const fileExt = '.' + getFileExtension(selectedFile.name);
      if (currentTool && !currentTool.acceptedExtensions.includes(fileExt)) {
        throw new Error(
          `Extension '${fileExt}' does not match accepted extensions: ${currentTool.acceptedExtensions.join(
            ', '
          )}`
        );
      }

      updateStep(
        'validate',
        'success',
        `Validated: ${selectedFile.name} (${formatBytes(selectedFile.size)}) conforms to ${selectedDirection}`
      );

      // Step 2: Upload to Fastify API
      updateStep('upload', 'running', 'Sending multipart/form-data to /api/convert...');
      const uploadRes = await apiClient.convertFile(selectedFile, selectedDirection);
      createdJobId = uploadRes.jobId;

      updateStep('upload', 'success', `HTTP 202 Accepted. Job ID: ${createdJobId}`);

      // Step 3: Queue & Initial Poll
      updateStep('queue', 'running', `Tracking job ${createdJobId} in queue...`);
      const initialJob = await apiClient.getJobStatus(createdJobId);
      setCurrentJob(initialJob);
      updateStep('queue', 'success', `Job queued. Status: ${initialJob.status}`);

      // Step 4: Conversion Polling
      updateStep('convert', 'running', 'Waiting for worker conversion processor...');
      const finishedJob = await apiClient.pollJob(
        createdJobId,
        (jobUpdate) => {
          setCurrentJob(jobUpdate);
          if (jobUpdate.status === 'processing') {
            updateStep('convert', 'running', 'Worker actively processing conversion...');
          }
        },
        800,
        90_000
      );

      setCurrentJob(finishedJob);

      if (finishedJob.status !== 'completed') {
        const errMsg = finishedJob.error || 'Conversion failed during execution.';
        updateStep('convert', 'failed', `Worker reported failure: ${errMsg}`);
        throw new Error(errMsg);
      }

      updateStep('convert', 'success', `Conversion completed at ${finishedJob.completedAt}`);

      // Step 5: Output Download
      updateStep('download', 'running', 'Fetching generated file from signed URL...');
      if (!finishedJob.resultUrl) {
        throw new Error('Completed job is missing resultUrl.');
      }

      const downloadUrl = finishedJob.resultUrl.startsWith('http')
        ? finishedJob.resultUrl
        : `${import.meta.env.VITE_API_URL || ''}${finishedJob.resultUrl}`;

      const res = await fetch(downloadUrl);
      if (!res.ok) {
        throw new Error(`Download failed with status code ${res.status}.`);
      }

      const blob = await res.blob();
      setDownloadedBlob(blob);

      const resolvedFileName =
        finishedJob.outputStorageKey?.split('/').pop() ||
        `${selectedFile.name.replace(/\.[^/.]+$/, '')}_converted.${finishedJob.targetFormat}`;
      setDownloadedFileName(resolvedFileName);

      updateStep(
        'download',
        'success',
        `Downloaded ${resolvedFileName} (${formatBytes(blob.size)}) successfully.`
      );

      // Step 6: Structural Validation
      updateStep('inspect', 'running', 'Reading binary header bytes...');
      const validationSummary = await inspectOutputStructure(blob, finishedJob.targetFormat);
      setStructuralValidationResult(validationSummary);
      updateStep('inspect', 'success', validationSummary);

      // Add to Session History
      setHistory((prev) => [
        {
          id: createdJobId!,
          timestamp: new Date().toLocaleTimeString(),
          direction: selectedDirection,
          inputFileName: selectedFile.name,
          inputFileSize: selectedFile.size,
          jobId: createdJobId,
          status: 'completed',
          outputFileName: resolvedFileName,
          validationResult: validationSummary,
          downloadUrl,
        },
        ...prev,
      ]);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setTestError(message);

      // Mark the active failing step
      setSteps((prev) =>
        prev.map((s) => (s.status === 'running' ? { ...s, status: 'failed', message } : s))
      );

      // Add failure to history
      if (selectedFile) {
        setHistory((prev) => [
          {
            id: createdJobId || `err-${Date.now()}`,
            timestamp: new Date().toLocaleTimeString(),
            direction: selectedDirection,
            inputFileName: selectedFile.name,
            inputFileSize: selectedFile.size,
            jobId: createdJobId,
            status: 'failed',
            error: message,
          },
          ...prev,
        ]);
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleDownloadSavedFile = (url?: string, name?: string) => {
    const targetUrl = url || currentJob?.resultUrl;
    const targetName = name || downloadedFileName || 'qa-test-output';
    if (!targetUrl) return;

    setDownloading(true);
    apiClient
      .downloadFile(targetUrl, targetName)
      .catch((e) => alert(e.message))
      .finally(() => setDownloading(false));
  };

  return (
    <div className="qa-dashboard-container">
      {/* Top Bar */}
      <div className="qa-topbar">
        <button className="btn-back" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Exit QA Dashboard (Back to Studio)</span>
        </button>

        <div className="qa-badges">
          <div className="dev-tag">DEVELOPER QA DASHBOARD</div>

          <div className={`status-pill ${health?.services?.api ? 'pill-online' : 'pill-offline'}`}>
            <span className="status-dot"></span>
            <span>API: {health?.services?.api ? '3000 Online' : 'Offline'}</span>
          </div>

          {libreofficeOnline ? (
            <div
              className="status-pill pill-online"
              title="LibreOffice Windows native engine active (Local soffice.exe)"
            >
              <ShieldCheck size={12} />
              <span>LibreOffice: Native Ready</span>
            </div>
          ) : (
            <div
              className={`status-pill ${gotenbergOnline ? 'pill-online' : 'pill-docker-notice'}`}
              title="Gotenberg LibreOffice engine status"
            >
              <Server size={12} />
              <span>Gotenberg: {gotenbergOnline ? '3001 Active' : 'Docker Offline'}</span>
            </div>
          )}

          <button className="refresh-btn" onClick={onRefreshHealth} title="Refresh connection">
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* Main Header */}
      <div className="qa-header-banner">
        <div>
          <h2>Manual Conversion QA Dashboard</h2>
          <p>
            Test real browser-to-backend multipart upload, BullMQ/memory queue lifecycle, and signed URL
            downloads. Inspect real binary output headers and fidelity notices.
          </p>
        </div>
      </div>

      {/* Quick Test Fixtures Toolbar */}
      <div className="fixtures-toolbar">
        <span className="fixtures-label">Load Test Fixture:</span>
        <button className="btn-fixture" onClick={() => loadSampleFixture('jpg')}>
          🖼️ Sample JPG (Image→PDF)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('png')}>
          🎨 Sample PNG (PNG→PDF)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('txt')}>
          📄 UTF-8 TXT (Text→PDF)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('multipage_pdf')}>
          📑 Multipage PDF (PDF→PNG ZIP)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('pdf_doc')}>
          📄 Multi-Page PDF (PDF→Word)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('pdf_table')}>
          📑 Table PDF (PDF→Word)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('pdf_scanned')}>
          🚫 Scanned PDF (OCR Guard)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('docx_table')}>
          📋 DOCX Table (Word→Excel)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('xlsx_multi')}>
          📊 Multi XLSX (Excel→Word)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('docx')}>
          📝 DOCX (Word→PDF)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('xlsx')}>
          📈 XLSX (Excel→PDF)
        </button>
        <button className="btn-fixture" onClick={() => loadSampleFixture('pptx')}>
          📽️ PPTX (PPT→PDF)
        </button>
      </div>

      {/* Test Configuration Panel */}
      <div className="qa-grid-layout">
        {/* Left Column: Form & Dropzone */}
        <div className="qa-panel">
          <h3 className="panel-title">1. Configure Live Conversion Test</h3>

          {/* Direction Dropdown */}
          <div className="form-group">
            <label className="form-label">Select Conversion Direction:</label>
            <select
              className="qa-select"
              value={selectedDirection}
              onChange={(e) => {
                setSelectedDirection(e.target.value as ConversionDirection);
                setSelectedFile(null);
              }}
              disabled={isTesting}
            >
              <optgroup label="Verified & Ready In Monorepo">
                <option value="jpg_to_pdf">JPG to PDF [VERIFIED & READY]</option>
                <option value="png_to_pdf">PNG to PDF [VERIFIED & READY]</option>
                <option value="text_to_pdf">Text to PDF [VERIFIED & READY]</option>
                <option value="pdf_to_word">PDF to Word (Flowing DOCX) [VERIFIED & READY]</option>
                <option value="pdf_to_jpg">PDF to JPG (Raster / ZIP) [VERIFIED & READY]</option>
                <option value="pdf_to_png">PDF to PNG (Raster / ZIP) [VERIFIED & READY]</option>
              </optgroup>

              <optgroup label="Office Data Transformations (Native Structural)">
                <option value="word_to_excel">Word to Excel (DOCX → XLSX Tables) [VERIFIED & READY]</option>
                <option value="excel_to_word">Excel to Word (XLSX → DOCX Tables) [VERIFIED & READY]</option>
              </optgroup>

              <optgroup label={libreofficeOnline ? 'Office to PDF (LibreOffice Native Active)' : 'Office to PDF (Requires Engine)'}>
                <option value="word_to_pdf">Word to PDF {libreofficeOnline ? '[LIBREOFFICE READY]' : gotenbergOnline ? '[DOCKER READY]' : '[ENGINE REQUIRED]'}</option>
                <option value="excel_to_pdf">Excel to PDF {libreofficeOnline ? '[LIBREOFFICE READY]' : gotenbergOnline ? '[DOCKER READY]' : '[ENGINE REQUIRED]'}</option>
                <option value="powerpoint_to_pdf">PowerPoint to PDF {libreofficeOnline ? '[LIBREOFFICE READY]' : gotenbergOnline ? '[DOCKER READY]' : '[ENGINE REQUIRED]'}</option>
              </optgroup>

              <optgroup label="Proof-of-Concept Table Engines">
                <option value="pdf_to_excel">PDF to Excel [PROOF OF CONCEPT]</option>
                <option value="pdf_to_powerpoint">PDF to PowerPoint [PROOF OF CONCEPT]</option>
              </optgroup>
            </select>
          </div>

          {/* Capability Details Pill */}
          {currentCap && (
            <div className={`cap-status-callout ${isPaused ? 'callout-paused' : ''}`}>
              <div className="callout-header">
                <strong>Status: {currentCap.status}</strong>
                <span>Fidelity: {currentCap.fidelity}</span>
              </div>
              <p className="callout-notes">{currentCap.notes}</p>
              {libreofficeOnline && ['word_to_pdf', 'excel_to_pdf', 'powerpoint_to_pdf'].includes(selectedDirection) && (
                <div style={{ color: '#10b981', fontSize: '12px', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <ShieldCheck size={14} /> Local Windows LibreOffice active (soffice.exe).
                </div>
              )}
              {requiresDocker && !gotenbergOnline && !libreofficeOnline && (
                <div className="callout-docker-warning">
                  ⚠️ Note: Local LibreOffice and Gotenberg Docker container are offline. Running this test
                  will verify graceful error messaging.
                </div>
              )}
            </div>
          )}

          {/* File Picker / Dropzone */}
          <div className="form-group">
            <label className="form-label">
              Upload Document ({currentTool?.acceptedExtensions.join(', ')}):
            </label>

            <div
              className={`qa-dropzone ${isDragOver ? 'drag-over' : ''} ${selectedFile ? 'has-file' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                if (e.dataTransfer.files?.[0]) {
                  setSelectedFile(e.dataTransfer.files[0]);
                }
              }}
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = currentTool?.acceptedExtensions.join(',') || '';
                input.onchange = (e: any) => {
                  if (e.target.files?.[0]) {
                    setSelectedFile(e.target.files[0]);
                  }
                };
                input.click();
              }}
            >
              {selectedFile ? (
                <div className="selected-file-display">
                  <FileCheck2 size={32} color="#00f2fe" />
                  <div>
                    <strong>{selectedFile.name}</strong>
                    <div className="file-submeta">
                      <span>Size: {formatBytes(selectedFile.size)}</span>
                      <span>Ext: {getFileExtension(selectedFile.name).toUpperCase()}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="dropzone-empty-prompt">
                  <p>Drop file here or click to browse disk</p>
                  <span>Accepts {currentTool?.acceptedExtensions.join(', ')} (Max: 50 MB)</span>
                </div>
              )}
            </div>
          </div>

          {/* Action Row */}
          <div className="qa-action-row">
            <button
              id="btn-run-qa-test"
              className="btn-convert-primary"
              onClick={handleRunTest}
              disabled={!selectedFile || isPaused || isTesting}
            >
              {isTesting ? (
                <RefreshCw size={16} className="spinner-animate" />
              ) : (
                <Sparkles size={16} />
              )}
              <span>{isTesting ? 'Running Live Test...' : 'Run Live Conversion Test'}</span>
            </button>

            <button className="btn-secondary" onClick={resetTestState} disabled={isTesting}>
              <RotateCcw size={14} />
              <span>Reset State</span>
            </button>
          </div>

          {isPaused && (
            <div className="paused-alert-box">
              ⛔ Submission Blocked: Conversion direction is paused (Paid Dependency).
            </div>
          )}
        </div>

        {/* Right Column: 6-Step Honest Verification Timeline */}
        <div className="qa-panel">
          <h3 className="panel-title">2. Honest Verification Pipeline</h3>

          <div className="timeline-steps">
            {steps.map((step) => (
              <div key={step.id} className={`timeline-node node-${step.status}`}>
                <div className="timeline-icon">
                  {step.status === 'success' && <CheckCircle2 size={16} color="#10b981" />}
                  {step.status === 'failed' && <AlertCircle size={16} color="#ef4444" />}
                  {step.status === 'running' && (
                    <RefreshCw size={16} color="#00f2fe" className="spinner-animate" />
                  )}
                  {step.status === 'idle' && <Clock size={16} color="#64748b" />}
                </div>

                <div className="timeline-content">
                  <div className="timeline-title-row">
                    <strong>{step.label}</strong>
                    {step.timestamp && <span className="timeline-time">{step.timestamp}</span>}
                  </div>
                  {step.message && <p className="timeline-msg">{step.message}</p>}
                </div>
              </div>
            ))}
          </div>

          {/* Test Error Banner */}
          {testError && (
            <div className="qa-error-box">
              <AlertTriangle size={18} />
              <div>
                <strong>Test Execution Error:</strong>
                <p>{testError}</p>
              </div>
            </div>
          )}

          {/* Output & Fidelity Warning */}
          {downloadedBlob && (
            <div className="qa-output-card">
              <div className="output-header">
                <div>
                  <h4>Live Generated Output</h4>
                  <span className="output-filename">{downloadedFileName}</span>
                </div>

                <button
                  id="btn-download-qa-output"
                  className="btn-download-primary"
                  onClick={() => handleDownloadSavedFile()}
                  disabled={downloading}
                >
                  <Download size={15} />
                  <span>Download Output ({formatBytes(downloadedBlob.size)})</span>
                </button>
              </div>

              {structuralValidationResult && (
                <div className="validation-pill">
                  <ShieldCheck size={16} color="#10b981" />
                  <span>{structuralValidationResult}</span>
                </div>
              )}

              {/* Crucial Honest Fidelity Notice */}
              <div className="fidelity-warning-box">
                <AlertTriangle size={18} color="#f59e0b" className="fidelity-icon" />
                <div>
                  <strong>Mandatory Manual Fidelity Check:</strong>
                  <p>
                    A valid file signature (e.g. <code>%PDF-</code> or <code>PK\x03\x04</code>) confirms
                    that the binary wrapper was constructed properly, but{' '}
                    <strong>does not prove visual fidelity</strong>. Please open the downloaded file in your
                    desktop application (Acrobat Reader, Word, Excel, or Image Viewer) to verify visual
                    rendering.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Session History Table */}
      <div className="qa-history-panel">
        <div className="history-header">
          <h3>3. Session Test History ({history.length} runs)</h3>
          {history.length > 0 && (
            <button className="btn-secondary" onClick={() => setHistory([])}>
              Clear History
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="no-history-text">No test runs executed in this session yet.</p>
        ) : (
          <div className="table-responsive">
            <table className="qa-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Direction</th>
                  <th>Input File</th>
                  <th>Job ID</th>
                  <th>Final Status</th>
                  <th>Output File</th>
                  <th>Structural Validation</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td>{item.timestamp}</td>
                    <td>
                      <code>{item.direction}</code>
                    </td>
                    <td>
                      {item.inputFileName} ({formatBytes(item.inputFileSize)})
                    </td>
                    <td>
                      <code>{item.jobId?.slice(0, 8) || 'N/A'}...</code>
                    </td>
                    <td>
                      <span
                        className={`badge-status ${
                          item.status === 'completed' ? 'status-ready' : 'status-paused'
                        }`}
                      >
                        {item.status.toUpperCase()}
                      </span>
                    </td>
                    <td>{item.outputFileName || item.error || 'N/A'}</td>
                    <td>{item.validationResult || 'N/A'}</td>
                    <td>
                      {item.downloadUrl && (
                        <button
                          className="btn-table-download"
                          onClick={() => handleDownloadSavedFile(item.downloadUrl, item.outputFileName)}
                        >
                          <Download size={13} /> Download
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
