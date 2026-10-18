import { ToolDefinition } from '../types';

export const CONVERSION_TOOLS: ToolDefinition[] = [
  // --- Convert to PDF ---
  {
    id: 'jpg-to-pdf',
    direction: 'jpg_to_pdf',
    title: 'JPG to PDF',
    sourceFormat: 'jpg',
    targetFormat: 'pdf',
    category: 'convert-to-pdf',
    description: 'Convert JPG images into crisp, formatted PDF documents with automatic dimension normalization.',
    iconName: 'Image',
    accentColor: '#ec4899', // Pink
    acceptedExtensions: ['.jpg', '.jpeg'],
  },
  {
    id: 'png-to-pdf',
    direction: 'png_to_pdf',
    title: 'PNG to PDF',
    sourceFormat: 'png',
    targetFormat: 'pdf',
    category: 'convert-to-pdf',
    description: 'Convert PNG graphics and transparent images into high-resolution, vector-compatible PDFs.',
    iconName: 'Image',
    accentColor: '#8b5cf6', // Violet
    acceptedExtensions: ['.png'],
  },
  {
    id: 'word-to-pdf',
    direction: 'word_to_pdf',
    title: 'Word to PDF',
    sourceFormat: 'docx',
    targetFormat: 'pdf',
    category: 'convert-to-pdf',
    description: 'Transform DOCX documents into standard PDFs with typography and table layouts preserved.',
    iconName: 'FileText',
    accentColor: '#3b82f6', // Blue
    acceptedExtensions: ['.docx', '.doc', '.odt', '.rtf'],
    requiresDocker: true,
  },
  {
    id: 'excel-to-pdf',
    direction: 'excel_to_pdf',
    title: 'Excel to PDF',
    sourceFormat: 'xlsx',
    targetFormat: 'pdf',
    category: 'convert-to-pdf',
    description: 'Convert XLSX spreadsheets and numerical reports into clean, printable PDF documents.',
    iconName: 'Sheet',
    accentColor: '#10b981', // Green
    acceptedExtensions: ['.xlsx', '.xls', '.ods', '.csv'],
    requiresDocker: true,
  },
  {
    id: 'powerpoint-to-pdf',
    direction: 'powerpoint_to_pdf',
    title: 'PowerPoint to PDF',
    sourceFormat: 'pptx',
    targetFormat: 'pdf',
    category: 'convert-to-pdf',
    description: 'Convert presentation slide decks (PPTX) into high-fidelity PDF slides.',
    iconName: 'Presentation',
    accentColor: '#f97316', // Orange
    acceptedExtensions: ['.pptx', '.ppt', '.odp'],
    requiresDocker: true,
  },
  {
    id: 'text-to-pdf',
    direction: 'text_to_pdf',
    title: 'Text to PDF',
    sourceFormat: 'txt',
    targetFormat: 'pdf',
    category: 'convert-to-pdf',
    description: 'Turn plain text or Unicode source files into paginated, formatted PDF files.',
    iconName: 'AlignLeft',
    accentColor: '#06b6d4', // Cyan
    acceptedExtensions: ['.txt'],
  },

  // --- Convert from PDF ---
  {
    id: 'pdf-to-jpg',
    direction: 'pdf_to_jpg',
    title: 'PDF to JPG',
    sourceFormat: 'pdf',
    targetFormat: 'jpg',
    category: 'convert-from-pdf',
    description: 'Extract and rasterize PDF pages into crisp JPG images. Multi-page documents are packed into a ZIP.',
    iconName: 'FileType',
    accentColor: '#e11d48', // Rose
    acceptedExtensions: ['.pdf'],
  },
  {
    id: 'pdf-to-png',
    direction: 'pdf_to_png',
    title: 'PDF to PNG',
    sourceFormat: 'pdf',
    targetFormat: 'png',
    category: 'convert-from-pdf',
    description: 'Render PDF vector pages into crystal-clear PNG images. Multi-page PDFs packaged into a ZIP.',
    iconName: 'FileCode2',
    accentColor: '#a855f7', // Purple
    acceptedExtensions: ['.pdf'],
  },
  {
    id: 'pdf-to-word',
    direction: 'pdf_to_word',
    title: 'PDF to Word',
    sourceFormat: 'pdf',
    targetFormat: 'docx',
    category: 'convert-from-pdf',
    description: 'Reconstruct editable, flowing Word documents (DOCX) from PDF files with paragraphs, headings, and inferred tables.',
    iconName: 'FileText',
    accentColor: '#2563eb', // Royal Blue
    acceptedExtensions: ['.pdf'],
  },
  {
    id: 'pdf-to-excel',
    direction: 'pdf_to_excel',
    title: 'PDF to Excel',
    sourceFormat: 'pdf',
    targetFormat: 'xlsx',
    category: 'convert-from-pdf',
    description: 'Extract tables and financial structures from vector PDFs into editable XLSX spreadsheets.',
    iconName: 'Sheet',
    accentColor: '#059669', // Emerald
    acceptedExtensions: ['.pdf'],
  },
  {
    id: 'pdf-to-powerpoint',
    direction: 'pdf_to_powerpoint',
    title: 'PDF to PowerPoint',
    sourceFormat: 'pdf',
    targetFormat: 'pptx',
    category: 'convert-from-pdf',
    description: 'Convert PDF slides into an editable presentation deck with raster slide layouts.',
    iconName: 'Presentation',
    accentColor: '#ea580c', // Dark Orange
    acceptedExtensions: ['.pdf'],
  },

  // --- Office & Data Utilities ---
  {
    id: 'word-to-excel',
    direction: 'word_to_excel',
    title: 'Word to Excel',
    sourceFormat: 'docx',
    targetFormat: 'xlsx',
    category: 'office-data',
    description: 'Extract embedded tables and tabular datasets from Word DOCX files into Excel spreadsheets.',
    iconName: 'Table',
    accentColor: '#0284c7', // Sky Blue
    acceptedExtensions: ['.docx'],
  },
  {
    id: 'excel-to-word',
    direction: 'excel_to_word',
    title: 'Excel to Word',
    sourceFormat: 'xlsx',
    targetFormat: 'docx',
    category: 'office-data',
    description: 'Convert Excel tables and sheet ranges into styled Microsoft Word document tables.',
    iconName: 'FileSpreadsheet',
    accentColor: '#0d9488', // Teal
    acceptedExtensions: ['.xlsx'],
  },

  // --- PDF Manipulation Tools (Phase 4) ---
  {
    id: 'merge-pdf',
    pdfToolAction: 'merge',
    title: 'Merge PDF',
    sourceFormat: 'pdf',
    targetFormat: 'pdf',
    category: 'pdf-tools',
    description: 'Combine two or more PDF files into a single document with custom file ordering.',
    iconName: 'Combine',
    accentColor: '#ef4444', // Red / Coral
    acceptedExtensions: ['.pdf'],
  },
  {
    id: 'split-pdf',
    pdfToolAction: 'split',
    title: 'Split PDF',
    sourceFormat: 'pdf',
    targetFormat: 'pdf',
    category: 'pdf-tools',
    description: 'Extract specific page ranges or split all pages into separate PDFs bundled in a ZIP archive.',
    iconName: 'Scissors',
    accentColor: '#f59e0b', // Amber
    acceptedExtensions: ['.pdf'],
  },
  {
    id: 'organize-pdf',
    pdfToolAction: 'organize',
    title: 'Organize PDF',
    sourceFormat: 'pdf',
    targetFormat: 'pdf',
    category: 'pdf-tools',
    description: 'View page thumbnails, reorder pages, rotate 90°, and delete unwanted pages with real structural export.',
    iconName: 'LayoutGrid',
    accentColor: '#06b6d4', // Cyan
    acceptedExtensions: ['.pdf'],
  },
  {
    id: 'annotate-pdf',
    pdfToolAction: 'annotate',
    title: 'Annotate PDF',
    sourceFormat: 'pdf',
    targetFormat: 'pdf',
    category: 'pdf-tools',
    description: 'Add highlights, custom text notes, rectangle shapes, and lines directly onto PDF pages.',
    iconName: 'Highlighter',
    accentColor: '#8b5cf6', // Violet
    acceptedExtensions: ['.pdf'],
  },
];

