# Document Conversion & Editing Platform — Free-First Project Plan

> **Document Version:** 2.0 (Free-First Architecture Revision)  
> **Date:** 2026-10-12  
> **Status:** Draft — Awaiting Client Review & Approval  
> **Strategy:** Free-First Open-Source Development (Zero Paid Software Dependencies Approved)

---

## 1. Executive Summary & Free-First Development Strategy

This project plan establishes a **free-first development strategy** for our commercial document conversion and editing platform. The platform targets **Web browsers**, **Android**, and **iOS** (via Capacitor).

### 1.1 Non-Negotiable Core Stack (Preserved)

The approved foundational technology stack remains strictly intact:
- **Frontend:** React + Vite + TypeScript
- **Mobile Packaging:** Capacitor for Android and iOS
- **Backend API:** Node.js + Fastify + TypeScript
- **Database & ORM:** PostgreSQL + Prisma
- **Background Job Queue:** Redis + BullMQ
- **Local Conversion Engine:** Gotenberg (bundling LibreOffice, Chromium, and PDFtk inside a single Docker container)
- **PDF Viewing:** Mozilla PDF.js (Apache-2.0)
- **PDF Manipulation:** `pdf-lib` (MIT) and verified free companion libraries
- **Monorepo Architecture:** pnpm workspaces + Turborepo

### 1.2 Free-First Operating Principles

1. **Zero Unapproved Paid Spend:** We currently have **no approved budget** for commercial SDKs, cloud conversion credits, or paid SaaS tiers. All previously suggested paid services (CloudConvert API credits, Tiptap Cloud subscriptions, Handsontable commercial licenses, commercial PDF SDKs) are strictly **deactivated** from baseline plans.
2. **Commercial License Integrity:** Every open-source dependency must possess a license permitting commercial use (MIT, Apache-2.0, BSD-2/3-Clause, ISC, MPL-2.0). Copyleft licenses with network-trigger terms (notably **AGPL-3.0**) are strictly prohibited in application bundles to prevent intellectual property contamination.
3. **Transparent Capability Statusing:** Every conversion direction and editing capability is categorized under one of five explicit statuses:
   - `READY FOR IMPLEMENTATION`
   - `FREE PROOF OF CONCEPT REQUIRED`
   - `PAUSED — PAID DEPENDENCY`
   - `PAUSED — TECHNICAL BLOCKER`
   - `CLIENT DECISION REQUIRED`
4. **Resilient Abstraction Architecture:** Paused capabilities are decoupled behind provider and adapter interfaces (`ConversionProvider`, `DocumentEditorAdapter`, `CapabilityRegistry`). When commercial budgets or viable open-source engines become available, they can be plugged in without refactoring core business logic, database schemas, or client UI shells.
5. **No Fake Deliverables:** We never fabricate conversion success by renaming extensions or returning blank placeholders. Incomplete or paused routes return structured capability codes and informative user guidance.

---

## 2. Feature Status Categories & Governance

Every conversion route, editor module, and platform capability is governed by the following lifecycle categories:

| Status Code | Definition & Criteria | Action Required |
|:---|:---|:---|
| **`READY FOR IMPLEMENTATION`** | Technically credible, verified feasibility using our chosen stack and free, commercially permissible open-source dependencies. | Direct scheduling into implementation phases. |
| **`FREE PROOF OF CONCEPT REQUIRED`** | A plausible free technical route exists, but format fidelity, performance, server-side memory limits, or mobile UX must be tested with representative test files before general adoption. | Implement focused PoC test scripts and benchmarks in Phase 1/2. |
| **`PAUSED — PAID DEPENDENCY`** | High-fidelity implementation is technically known but depends strictly on a paid commercial SDK, API subscription, or commercial license for which no budget is approved. | Abstract behind interfaces; queue until commercial budget is allocated. |
| **`PAUSED — TECHNICAL BLOCKER`** | No verified acceptable free open-source or local implementation exists across the industry for the required specification. | Abstract behind interfaces; defer until viable free tooling emerges or scope is redefined. |
| **`CLIENT DECISION REQUIRED`** | A business model, legal policy, licensing tolerance, or UX trade-off decision must be made by the client before code can proceed. | Document options and present to client for explicit sign-off. |

---

## 3. Document Conversion Engine (13 Directions)

### 3.1 Comprehensive Conversion Matrix

| # | Conversion Direction | Status | Technical Route (Free-First) | Input Formats | Output Formats | Expected Fidelity | Limitations & Risks |
|:--|:---|:---|:---|:---|:---|:---|:---|
| 1 | **Excel → PDF** | `READY FOR IMPLEMENTATION` | Gotenberg `/forms/libreoffice/convert` | `.xlsx`, `.xls`, `.ods`, `.csv` | `.pdf` | High (native vector layout) | Complex Excel macros do not run; very wide sheets require automatic page-fitting configuration. |
| 2 | **PDF → Excel** | `FREE PROOF OF CONCEPT REQUIRED` (Structured Tables) / `PAUSED — PAID DEPENDENCY` (Arbitrary / Scanned) | Free table extraction route: `pdf-parse` / `pdf2json` coordinate analysis or Tabula-Java CLI (MIT) in container + `exceljs` | `.pdf` (digital vector with text streams) | `.xlsx` | Medium for tabular data; Low for unstructured text | **Major limitation:** PDF has no native table structure (only visual lines and positioned strings). Scanned PDFs have zero text without OCR (Tesseract). Arbitrary layout reconstruction requires paid OCR/table engines (e.g., CloudConvert/Adobe). |
| 3 | **PDF → Word** | `FREE PROOF OF CONCEPT REQUIRED` (Text/Layout Extract) / `PAUSED — PAID DEPENDENCY` (Commercial Reconstruction) | Free route: LibreOffice PDF import filter (`--infilter="writer_pdf_import"`) via Gotenberg + `docx` reconstruction | `.pdf` | `.docx` | Low–Medium (text frame boxes, not reflowable paragraphs) | LibreOffice imports PDF into Draw frames. Converting to DOCX results in positioned text boxes rather than native flowing text. High-fidelity flow reconstruction requires paid reconstruction APIs (CloudConvert/Solid Documents). |
| 4 | **Word → PDF** | `READY FOR IMPLEMENTATION` | Gotenberg `/forms/libreoffice/convert` | `.docx`, `.doc`, `.odt`, `.rtf` | `.pdf` | High | Proprietary Microsoft fonts substitute with open-source metrics-compatible fonts (e.g., Liberation fonts, Carlito, Caladea). |
| 5 | **Word → Excel** | `FREE PROOF OF CONCEPT REQUIRED` | Custom Table Extraction Route: Parse DOCX XML (`w:tbl` elements) via Node.js script + construct worksheet via `exceljs` | `.docx` | `.xlsx` | High for embedded tables; N/A for prose | **No native LibreOffice filter exists for direct Word→Excel.** Non-tabular prose has no spreadsheet equivalent. Conversion extracts embedded tables into distinct sheets and compiles prose into a documentation sheet. |
| 6 | **Excel → Word** | `FREE PROOF OF CONCEPT REQUIRED` | Structured Tabular Route: Parse XLSX via `exceljs` → generate DOCX with native Word tables via `docx` library (MIT) | `.xlsx`, `.xls` | `.docx` | Medium (tabular conversion) | **No native direct conversion exists.** Spreadsheets are wide 2D grids; Word is paginated. Wide sheets must wrap or scale to landscape tables. Formulas convert to evaluated values. |
| 7 | **PowerPoint → PDF** | `READY FOR IMPLEMENTATION` | Gotenberg `/forms/libreoffice/convert` | `.pptx`, `.ppt`, `.odp` | `.pdf` | High | Slide animations/transitions removed (standard PDF behavior); font metrics mapped to container fonts. |
| 8 | **PDF → PowerPoint** | `FREE PROOF OF CONCEPT REQUIRED` (Image Slides) / `PAUSED — TECHNICAL BLOCKER` (Native Editable Shapes) | Free route: Server-side PDF page rasterization (`pdfjs-dist` + canvas) → embed high-DPI PNGs as slide backgrounds using `pptxgenjs` (MIT) | `.pdf` | `.pptx` | High visual fidelity (presentation mode); Zero native text editability | **Critical distinction:** Free implementation outputs an editable slide presentation where each slide contains the high-resolution rasterized page image. Native reverse-engineering of PDF vector streams into editable PowerPoint shapes has no verified free solution. |
| 9 | **JPG → PDF** | `READY FOR IMPLEMENTATION` | Node.js Worker: `sharp` (EXIF orientation & dimension normalization) + `pdf-lib` (`embedJpg`) | `.jpg`, `.jpeg` | `.pdf` | High (lossless image container) | DPI metadata must be respected to maintain physical print dimensions. |
| 10 | **PNG → PDF** | `READY FOR IMPLEMENTATION` | Node.js Worker: `sharp` (alpha channel handling) + `pdf-lib` (`embedPng`) | `.png` | `.pdf` | High (lossless) | High-resolution PNGs can produce large PDF files; optional compression pipeline required. |
| 11 | **PDF → JPG** | `FREE PROOF OF CONCEPT REQUIRED` | Headless Node.js Worker: `pdfjs-dist` (Apache-2.0) with `@napi-rs/canvas` (MIT) rendering context → `sharp` JPEG encoder | `.pdf` | `.jpg` (ZIP archive for multi-page) | High | Must run server-side in Node.js without a browser window. Multi-page PDFs generate multiple images packaged as ZIP. Resolution/DPI scaling must be memory-bounded. |
| 12 | **PDF → PNG** | `FREE PROOF OF CONCEPT REQUIRED` | Headless Node.js Worker: `pdfjs-dist` + `@napi-rs/canvas` → `sharp` PNG encoder | `.pdf` | `.png` (ZIP archive for multi-page) | High | Same headless worker architecture as PDF→JPG. Transparent backgrounds must default to white paper canvas. |
| 13 | **Text → PDF** | `READY FOR IMPLEMENTATION` | Node.js Worker: `pdf-lib` with `@pdf-lib/fontkit` (custom TTF fonts, UTF-8 unicode wrapping, automatic pagination) | `.txt`, `.md` | `.pdf` | High | Text wrapping and page numbering calculated algorithmically; support for large multi-page text streams. |

---

### 3.2 Technical Deep Dive & Validation Protocols

#### 3.2.1 Server-Side PDF Rasterization (PDF → JPG, PDF → PNG)
- **Challenge:** PDF.js is historically packaged for browser DOMs. Headless Node.js execution requires a Node-compatible HTML5 Canvas implementation.
- **Chosen Free Route:** `pdfjs-dist/legacy/build/pdf.mjs` running in Node.js, backed by `@napi-rs/canvas` (precompiled high-performance Skia bindings, MIT license) to render page viewports into raster buffers, followed by `sharp` for stream compression into JPEG or PNG.
- **Verification Test:** Create an automated worker test rendering a 20-page mixed vector/text PDF at 150 DPI and 300 DPI. Verify peak worker RAM stays under 512 MB and execution time is under 500 ms per page.

#### 3.2.2 Word ↔ Excel Feasibility Analysis
- **Myth Dispelled:** Neither Gotenberg nor LibreOffice CLI supports a genuine direct `soffice --convert-to xlsx document.docx` or `soffice --convert-to docx sheet.xlsx` command that yields acceptable output.
- **Technical Route for Word → Excel:** We inspect the DOCX OpenXML package using a Node.js streaming parser. For each `w:tbl` (Word Table), extract cells, rows, and header formatting. Write each extracted table into an Excel worksheet tab using `exceljs` (MIT). For non-tabular prose, generate an initial summary tab (`"Document Text"`) containing ordered paragraphs.
- **Technical Route for Excel → Word:** Read workbook sheets via `exceljs`. Compute cell ranges and dimensions. Using `docx` (MIT), generate an oriented Word document containing corresponding styled Word tables. If the sheet exceeds 7 columns, orient the section to Landscape to prevent clipping.

#### 3.2.3 PDF → Excel & PDF → Word Fidelity Limitations
- **PDF → Excel:** Free extraction relies on analyzing positioned text coordinates or line vectors. We implement a proof of concept evaluating Tabula-Java (MIT) executed in our worker container or a pure-JS coordinate clusterer. This works reliably on clean, bordered tabular invoices. It fails on borderless multi-line cells and scanned raster PDFs. Full scanned conversion is flagged as `PAUSED — PAID DEPENDENCY` pending client budget for commercial OCR services.
- **PDF → Word:** LibreOffice's `writer_pdf_import` creates Draw text frames that are notoriously difficult for users to edit sequentially. Our free PoC will test this output against user expectations. True reflowable paragraph reconstruction is flagged as `PAUSED — PAID DEPENDENCY`.

---

## 4. Document Editing Engine Analysis & Scope

### 4.1 Spreadsheet Editor
- **Client Requirements:** Cell/row/column/sheet editing, formatting, formulas, sorting, filtering, copy/paste, undo/redo, import/edit/export XLSX.
- **Licensing Audit of Previously Suggested Option:** Handsontable requires a commercial per-developer license (typically $590 to $1,900+ per developer/year). **With zero budget approved, Handsontable cannot be used.**
- **Free Open-Source Alternatives Investigated:**
  1. **Univer Core (Apache-2.0):** Active, modern canvas-based architecture modeling Google Sheets/Excel UX. Outstanding formula engine and multi-sheet capabilities. High React compatibility.
  2. **FortuneSheet (MIT):** Community drop-in React fork of Luckysheet with MIT licensing. Virtualized grid, extensive formula support, multi-sheet, sorting, filtering.
  3. **x-data-spreadsheet (MIT) + ExcelJS (MIT):** Ultra-lightweight DOM grid with basic formula support, highly stable, but lacks advanced conditional formatting.
- **Free-First Decision & Status:**
  - **`FREE PROOF OF CONCEPT REQUIRED`** for **FortuneSheet** and **Univer Core** paired with **`exceljs`** for file import/export.
  - **`PAUSED — PAID DEPENDENCY`** for **Handsontable Commercial Edition**.
- **Verification Test:** Load a 5-sheet financial model (5,000 rows, VLOOKUP, SUM formulas, cell colors). Verify in-browser editability, formula recomputation, and export back to XLSX with zero data corruption.

### 4.2 Word-Style Document Editor
- **Client Requirements:** Rich-text formatting, headings, paragraphs, lists, tables, images, page layout, import/export DOCX.
- **Licensing Audit of Previously Suggested Option:** Tiptap Cloud DOCX import/export requires a recurring paid SaaS tier ($49/month minimum). **With zero budget approved, Tiptap Cloud is deactivated.**
- **Free Open-Source Alternatives Investigated:**
  1. **Tiptap Core / ProseMirror (MIT) + Local Converters:** Tiptap Core is fully open-source (MIT). Pair it locally with:
     - **Import:** `mammoth.js` (BSD-2-Clause) to convert incoming DOCX into clean, semantic HTML/ProseMirror JSON.
     - **Export:** `docx` npm library (MIT) to convert ProseMirror JSON back into binary `.docx` with headings, lists, tables, and images.
  2. **Lexical (MIT) or Quill (BSD-3-Clause):** Good rich-text engines, but ProseMirror/Tiptap has vastly superior table and schema extension ecosystems.
  3. **ONLYOFFICE Community Server:** AGPL-3.0 license. Hosting ONLYOFFICE server creates grave commercial copyleft risks if integrated into a commercial SaaS product without a commercial license ($1,500+).
- **Free-First Decision & Status:**
  - **`FREE PROOF OF CONCEPT REQUIRED`** for **Tiptap Core + Mammoth.js (Import) + `docx` (Export)**.
  - **`PAUSED — PAID DEPENDENCY`** for **Tiptap Cloud Commercial DOCX SaaS**.
  - **`PAUSED — TECHNICAL BLOCKER`** for **Pixel-Perfect Word Page Layout Simulation** (browsers are continuous-flow HTML DOMs; full desktop-grade pagination with Word headers/footers requires dedicated page-layout engines).

### 4.3 PDF Editor & Tools
- **Client Requirements:** Viewing, navigation, annotations, highlights, shapes, page add/remove/reorder/rotate, merge/split, forms, signatures, existing-text editing.
- **Free-First Layered Architecture:**

| Sub-Feature | Status | Implementation Mechanism | License |
|:---|:---|:---|:---|
| **PDF Viewing & Navigation** | `READY FOR IMPLEMENTATION` | Mozilla PDF.js rendering to canvas | Apache-2.0 |
| **Annotations, Highlights & Shapes** | `READY FOR IMPLEMENTATION` | Fabric.js / SVG overlay over PDF.js canvas; baked to PDF via `pdf-lib` | MIT |
| **Page Operations (Reorder, Rotate, Delete, Add)** | `READY FOR IMPLEMENTATION` | `pdf-lib` (`PDFDocument.copyPages`, `removePage`, `setRotation`) | MIT |
| **Document Merge & Split** | `READY FOR IMPLEMENTATION` | `pdf-lib` in Node.js backend worker or browser | MIT |
| **AcroForm Form Filling & Flattening** | `READY FOR IMPLEMENTATION` | `pdf-lib` (`PDFDocument.getForm()`, field population, `flatten()`) | MIT |
| **Visual Signature Stamp** | `READY FOR IMPLEMENTATION` | Canvas drawn signature or uploaded image embedded via `pdf-lib` | MIT |
| **Cryptographic PAdES E-Signatures** | `FREE PROOF OF CONCEPT REQUIRED` | `@signpdf/signpdf` (MIT) + `node-forge` (BSD-3-Clause) | MIT / BSD |
| **Existing PDF Text Editing** | `PAUSED — PAID DEPENDENCY` / `PAUSED — TECHNICAL BLOCKER` | Modifying pre-existing glyph vectors in place has no viable free open-source JS implementation. Requires commercial SDKs (Nutrient/PSPDFKit, Foxit, Syncfusion). | Commercial |

### 4.4 PowerPoint Editor
- **Client Requirements:** Slide editing, text/object manipulation, import and export PPTX.
- **Evaluation:** No free, open-source embeddable web/mobile PPTX WYSIWYG editor exists in the software ecosystem. PptxGenJS (MIT) can create new PPTX files, but cannot parse or render existing PPTX presentations into an interactive canvas for round-trip manipulation.
- **Free-First Decision & Status:**
  - **`READY FOR IMPLEMENTATION`** for **PowerPoint Slide Viewer** (PPTX converted to PDF via Gotenberg, rendered slide-by-slide via PDF.js).
  - **`PAUSED — TECHNICAL BLOCKER`** for **Interactive Web/Mobile PPTX WYSIWYG Editor**.

---

## 5. Complete Paused Features Registry & Architectural Abstraction

To ensure that the project progresses smoothly without being stalled by paused features, we document each paused item along with its abstraction boundary and re-activation path:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    APPLICATION CORE & CLIENT UI                         │
│                                                                         │
│   ┌───────────────────────────┐      ┌──────────────────────────────┐   │
│   │    ConversionManager      │      │     DocumentEditorManager    │   │
│   └─────────────┬─────────────┘      └──────────────┬───────────────┘   │
└─────────────────┼───────────────────────────────────┼───────────────────┘
                  │                                   │
                  ▼                                   ▼
┌───────────────────────────────────┐  ┌──────────────────────────────────┐
│      ConversionProvider           │  │     DocumentEditorAdapter        │
│          (Interface)              │  │          (Interface)             │
├───────────────────────────────────┤  ├──────────────────────────────────┤
│ + id: string                      │  │ + id: string                     │
│ + getCapabilities(): Capability[] │  │ + load(buffer): Promise<Model>   │
│ + convert(job): Promise<Result>   │  │ + export(format): Promise<Buffer>│
└─────────┬───────────────────────┬─┘  └─────────┬──────────────────────┬─┘
          │                       │              │                      │
          ▼                       ▼              ▼                      ▼
┌──────────────────┐    ┌─────────────────┐ ┌───────────────┐ ┌───────────────┐
│ GotenbergLocal   │    │ CloudConvertApi │ │ TiptapFree    │ │ TiptapCloud   │
│ Provider (Free)  │    │ Provider(Paused)│ │ Adapter(Free) │ │Adapter(Paused)│
│ [ACTIVE DEFAULT] │    │ [PLUGGABLE]     │ │[ACTIVE DEFAULT│ │ [PLUGGABLE]   │
└──────────────────┘    └─────────────────┘ └───────────────┘ └───────────────┘
```

### 5.1 Paused Feature Deep-Dive

#### 1. High-Fidelity Arbitrary PDF → Word & PDF → Excel (Native Layout Flow & OCR)
- **Status:** `PAUSED — PAID DEPENDENCY`
- **Why Paused:** Free LibreOffice Draw import fragments text into disconnected boxes; free table extraction fails on scanned PDFs and complex borderless financial sheets. Production-grade reflow requires commercial document intelligence (e.g., CloudConvert, Adobe PDF Services, or ABBYY).
- **Free Alternative Investigated:** Gotenberg/LibreOffice PDF filter and Tabula/coordinate parsing.
- **Limitations of Alternative:** Unacceptable layout distortion on multi-column text and scanned files.
- **Unblocking Evidence / Test Needed:** Allocation of budget for a cloud conversion API, or client acceptance of basic best-effort text extraction.
- **Interface Implemented Now:** `ConversionProvider` interface. A `LocalHeuristicConversionProvider` is used for basic extraction; `CloudConvertProvider` is written as a dormant pluggable provider.
- **Re-activation Strategy:** Set `CONVERSION_PROVIDER_PDF_TO_DOCX=cloudconvert` and supply an API key in environment variables without altering worker orchestration.

#### 2. Commercial Cloud DOCX Processing (Tiptap Cloud)
- **Status:** `PAUSED — PAID DEPENDENCY`
- **Why Paused:** Requires a $49/month commercial SaaS subscription. Zero budget approved.
- **Free Alternative Investigated:** Client-side Mammoth.js parser + ProseMirror schema + server/client `docx` binary generator.
- **Limitations of Alternative:** Advanced Word pagination rules, custom shape drawings, and macros are stripped during HTML normalization.
- **Unblocking Evidence / Test Needed:** Approval of monthly subscription expense or validation that Mammoth + `docx` satisfies client document fidelity benchmarks.
- **Interface Implemented Now:** `DocumentEditorAdapter` interface decoupling the frontend rich-text component from the import/export translation engine.
- **Re-activation Strategy:** Toggle configuration flag `VITE_DOCX_CONVERTER=tiptap-cloud` and supply the API token.

#### 3. Handsontable Commercial Spreadsheet Engine
- **Status:** `PAUSED — PAID DEPENDENCY`
- **Why Paused:** Requires commercial per-developer license ($590–$1,900+/year).
- **Free Alternative Investigated:** FortuneSheet (MIT) and Univer Core (Apache-2.0).
- **Limitations of Alternative:** Community-maintained; documentation is less exhaustive than commercial enterprise offerings.
- **Unblocking Evidence / Test Needed:** License procurement approval, or successful completion of Phase 1 FortuneSheet/Univer proof of concept.
- **Interface Implemented Now:** `SpreadsheetGridAdapter` React component wrapper standardizing data payload inputs (`{ sheets: SheetData[] }`).
- **Re-activation Strategy:** Replace the inner grid component with Handsontable React without changing surrounding toolbars, formula wrappers, or backend storage hooks.

#### 4. Existing PDF Text Editing (In-Place Glyph Replacement)
- **Status:** `PAUSED — PAID DEPENDENCY` / `PAUSED — TECHNICAL BLOCKER`
- **Why Paused:** PDFs lack semantic paragraph structures. Modifying pre-existing text requires a specialized font-embedding, kerning-aware commercial engine (Nutrient/PSPDFKit, Foxit, Syncfusion; $1,200–$6,000+/year). No free open-source JS equivalent exists.
- **Free Alternative Investigated:** `pdf-lib` overlay masking (drawing a white rectangle over existing text and stamping new text on top).
- **Limitations of Alternative:** Does not reflow adjacent words or lines; visual alignment is fragile; underlying text remains selectable unless flattened.
- **Unblocking Evidence / Test Needed:** Commercial SDK procurement, or client sign-off on white-out annotation overlay mode.
- **Interface Implemented Now:** Annotation toolbar with "Text Stamp / Mask" tool clearly labeled as an overlay rather than reflowable editing.

#### 5. Interactive PPTX In-Browser WYSIWYG Editor
- **Status:** `PAUSED — TECHNICAL BLOCKER`
- **Why Paused:** No viable, free open-source web editor exists for full PPTX round-trip editing.
- **Free Alternative Investigated:** PPTX → PDF conversion via Gotenberg, rendered as high-fidelity slide viewer in PDF.js, with optional new presentation export via `pptxgenjs`.
- **Limitations of Alternative:** Users can view presentations and reorder/delete slides, but cannot click and edit existing slide text boxes.
- **Unblocking Evidence / Test Needed:** Client decision to accept view-only + conversion scope for MVP, or procurement of ONLYOFFICE Developer Edition server license.

---

## 6. Official Licensing Register & Commercial Governance

Every component in the free-first implementation has been evaluated against open-source licensing principles to guarantee zero copyleft infection and lawful commercial usage:

| Component / Library | Stated License | Permitted for Commercial Use? | Obligations & Constraints | Source Verification URL (Checked 2026-10-12) |
|:---|:---|:---|:---|:---|
| **React** | MIT | **Yes** | Include copyright notice | `https://github.com/facebook/react/blob/main/LICENSE` |
| **Vite** | MIT | **Yes** | Include copyright notice | `https://github.com/vitejs/vite/blob/main/LICENSE` |
| **Fastify** | MIT | **Yes** | Include copyright notice | `https://github.com/fastify/fastify/blob/main/LICENSE` |
| **Prisma** | Apache-2.0 | **Yes** | Notice preservation | `https://github.com/prisma/prisma/blob/main/LICENSE` |
| **BullMQ** | MIT | **Yes** | Include copyright notice | `https://github.com/taskforcesh/bullmq/blob/master/LICENSE` |
| **Gotenberg** | MIT | **Yes** | Bundles LibreOffice (LGPL/MPL). Used as an isolated network microservice via HTTP API; does not contaminate calling code. | `https://github.com/gotenberg/gotenberg/blob/main/LICENSE` |
| **PDF.js** | Apache-2.0 | **Yes** | State changes; retain Apache notice | `https://github.com/mozilla/pdf.js/blob/master/LICENSE` |
| **pdf-lib** | MIT | **Yes** | Include copyright notice | `https://github.com/Hopding/pdf-lib/blob/master/LICENSE.md` |
| **Sharp** | Apache-2.0 | **Yes** | Libvips backend is LGPL-3.0 (dynamically linked, compliant with SaaS commercial distribution) | `https://github.com/lovell/sharp/blob/main/LICENSE` |
| **@napi-rs/canvas** | MIT | **Yes** | High-performance Skia canvas bindings | `https://github.com/Brooooooklyn/canvas/blob/main/LICENSE` |
| **PptxGenJS** | MIT | **Yes** | Include copyright notice | `https://github.com/gitbrent/PptxGenJS/blob/master/LICENSE` |
| **ExcelJS** | MIT | **Yes** | Include copyright notice | `https://github.com/exceljs/exceljs/blob/master/LICENSE` |
| **docx** | MIT | **Yes** | Include copyright notice | `https://github.com/dolanmiu/docx/blob/master/LICENSE` |
| **Mammoth.js** | BSD-2-Clause | **Yes** | Retain BSD copyright notice | `https://github.com/mwilliamson/mammoth.js/blob/master/LICENSE` |
| **FortuneSheet** | MIT | **Yes** | Fork of Luckysheet under clean MIT terms | `https://github.com/ruilisi/fortune-sheet/blob/master/LICENSE` |
| **Univer Core** | Apache-2.0 | **Yes** | Commercial-friendly open-source core | `https://github.com/dream-num/univer/blob/dev/LICENSE` |
| **Fabric.js** | MIT | **Yes** | Canvas drawing & overlay engine | `https://github.com/fabricjs/fabric.js/blob/master/LICENSE` |
| **ONLYOFFICE Server** | AGPL-3.0 | **PROHIBITED** without commercial license | **High risk:** Network copyleft triggers source disclosure of interacting software. | `https://github.com/ONLYOFFICE/DocumentServer/blob/master/LICENSE.txt` |
| **Ghostscript** | AGPL-3.0 | **PROHIBITED** | Copyleft risk; strictly avoided in favor of PDF.js/Sharp/pdf-lib. | `https://www.ghostscript.com/licensing/index.html` |

---

## 7. Security, Storage & Operational Reliability

### 7.1 Security Architecture
- **Isolated Storage Boundaries:** Documents are stored in S3/MinIO in private buckets with zero public read access. Downloads are mediated via short-lived (5-minute expiry) HMAC-signed URLs generated by Fastify.
- **Ownership Verification:** Every API operation validates the requesting JWT user against the file's database record before granting read/convert/download privileges.
- **MIME & Magic-Byte Validation:** In addition to file extension checks, file uploads are validated by inspecting binary headers (magic numbers via `file-type`, MIT) to block malicious executables disguised as documents.
- **Resource Limits & Sandboxing:**
  - Gotenberg runs in an isolated container with CPU and memory cgroups (`mem_limit: 2GB`, `cpus: 2.0`).
  - BullMQ jobs enforce a 120-second hard timeout. Failed jobs trigger cleanup of temporary disk storage.
  - Temporary files created during conversion are allocated to unique UUID scratch paths and wiped immediately after S3 upload inside `finally` blocks.

---

## 8. One-Month Free-First Phased Roadmap

```
Week 1 (Days 1–5): Foundation, Monorepo & Free Proofs-of-Concept
├── Day 1-2: Monorepo setup (pnpm, Turborepo), Fastify API shell, Vite app shell, Prisma schema, Docker Compose.
├── Day 3-4: Implement PoC suite: Gotenberg conversions, Headless PDF.js server rasterization, Word/Excel table parsers.
└── Day 5: Benchmark PoC outputs against sample files; confirm Ready vs Blocked routes.

Week 2 (Days 6–12): Core Conversion Engine & Queue Architecture
├── Day 6-8: Fastify File Upload API, S3/MinIO private bucket integration, signed URLs, BullMQ worker.
├── Day 9-10: Production Gotenberg adapter (Excel→PDF, Word→PDF, PPT→PDF) + pdf-lib image/text routes.
└── Day 11-12: PDF→JPG/PNG worker implementation; Word↔Excel table extraction pipeline; automated test suite.

Week 3 (Days 13–20): PDF Tools & Free In-Browser Editors
├── Day 13-15: PDF viewing (PDF.js), page manipulation (reorder, rotate, split, merge), form filling (pdf-lib).
├── Day 16-17: Free Spreadsheet Editor (FortuneSheet/Univer + ExcelJS import/export).
└── Day 18-20: Free Word Editor (Tiptap Core + Mammoth.js import + docx export); PPTX slide viewer.

Week 4 (Days 21–30): UI Polish, Capacitor Packaging, Hardening & Staging
├── Day 21-23: Web UI polish, Capability Registry status UI, conversion history, error modals for paused features.
├── Day 24-26: Capacitor mobile shell (Android/iOS), touch UX tuning, native file access permissions.
├── Day 27-28: Security audit (magic-byte checks, rate limiting, CORS, private network lockdown), E2E test runs.
└── Day 29-30: Dockerized staging deployment, API documentation, client demonstration.
```

### 8.1 Detailed Milestone Breakdown

#### Phase 1: Foundation, Infrastructure & Free PoC Validation (Days 1–5)
- **Deliverables:**
  - pnpm workspace + Turborepo scaffolded.
  - Docker Compose: PostgreSQL, Redis, Gotenberg, MinIO containers configured.
  - Fastify API with Prisma ORM migrations (`User`, `Document`, `Job` models).
  - React + Vite client shell with React Router.
  - **Free PoC Validation Suite:** Standalone test scripts validating:
    1. Server-side PDF rendering (`pdfjs-dist` + `@napi-rs/canvas` + `sharp`).
    2. Word table extraction (`mammoth` / OpenXML → `exceljs`).
    3. Excel to Word table generation (`exceljs` → `docx`).
    4. Free spreadsheet grid (`FortuneSheet` / `Univer` + `exceljs`).
- **Risks & Mitigation:**
  - *Risk:* `@napi-rs/canvas` binary compatibility in Alpine Docker container.
  - *Mitigation:* Pin verified Debian/Ubuntu container image or pre-tested Node.js base image.

#### Phase 2: Core Conversion Engine & Background Worker (Days 6–12)
- **Deliverables:**
  - Fastify multipart upload endpoint with magic-byte validation and 50 MB payload cap.
  - Private MinIO storage adapter and 5-minute signed download URL generator.
  - BullMQ conversion queue with Redis, job status polling endpoint (`GET /api/jobs/:id`).
  - `GotenbergProvider` executing Word→PDF, Excel→PDF, PPT→PDF.
  - `ImagePdfProvider` executing JPG→PDF, PNG→PDF, Text→PDF.
  - `PdfRasterProvider` executing PDF→JPG, PDF→PNG.
  - Automated test suite validating all functional conversion directions against sample files.

#### Phase 3: PDF Suite & Free Document Editors (Days 13–20)
- **Deliverables:**
  - PDF.js viewer with zoom, page navigation, and text selection.
  - PDF page manipulation toolbar: delete, rotate, reorder, extract pages, merge multiple PDFs.
  - PDF form filling: AcroForm auto-detection, field editing, flatten to final PDF.
  - Free Spreadsheet Editor: Interactive grid with cell editing, formula evaluation, multi-sheet tabs, and XLSX import/export.
  - Free Word Editor: Tiptap rich-text editor with headings, tables, lists, images, importing DOCX via Mammoth and exporting via `docx`.
  - PowerPoint Viewer: PPTX slide deck viewer rendering rendered slide canvases.

#### Phase 4: UI Experience, Capacitor Mobile & Hardening (Days 21–30)
- **Deliverables:**
  - Conversion flow UI: drag-and-drop zone, format selector, progress indicator, download screen.
  - Capability Registry banner: clear, friendly feedback when a user selects a paused feature.
  - Capacitor integration: Android and iOS builds, mobile touch event optimization for editors.
  - Security hardening: Helmet headers, CORS restrictions, IP rate limiting, input schema validation.
  - Docker Compose staging environment ready for client inspection.

---

## 9. Client Decisions & Action Items

The following items are submitted for client review and formal decision:

| # | Topic | Decision Required | Recommended Free-First Action |
|:--|:---|:---|:---|
| 1 | **Free Spreadsheet Engine** | Confirm adoption of **FortuneSheet (MIT)** or **Univer Core (Apache-2.0)** in place of commercial Handsontable. | **Approve Free Engine PoC** (Zero license cost). |
| 2 | **Free Word Editor Scope** | Confirm adoption of **Tiptap Core (MIT) + Mammoth.js/docx** with known limitation that complex Word page layouts are simplified into clean web rich-text. | **Approve Free Tiptap Core Route** (Zero recurring SaaS cost). |
| 3 | **PDF Existing Text Editing** | Acknowledge that in-place reflowable editing of pre-existing PDF text is paused due to commercial SDK dependency ($1,200+/yr). | **Accept Visual Annotation / Text Stamp Overlay for MVP**. |
| 4 | **PowerPoint Scope** | Acknowledge that PPTX in-browser editing is paused due to lack of open-source tooling; PPTX slide viewing and PPTX→PDF conversion will be delivered. | **Accept PPTX Viewer + Conversion for MVP**. |
| 5 | **PDF → Word / Excel High-Fidelity** | Confirm that arbitrary scanned PDF conversion requiring commercial OCR remains paused until budget is approved, while free digital table extraction is tested. | **Proceed with Free Table Extraction PoC**. |
| 6 | **User Accounts for MVP** | Confirm whether document conversion should be usable anonymously (ephemeral storage) or require account registration. | **Default: Support anonymous conversion with 2-hour file expiry**, plus optional accounts for persistent history. |
