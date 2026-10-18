import { ConversionDirection, FeatureStatus } from '@dce/shared';
import { ConversionProvider, ProviderCapability } from './types.js';

export class CapabilityRegistry {
  private static instance: CapabilityRegistry;
  private capabilities: Map<ConversionDirection, ProviderCapability> = new Map();
  private providers: Map<string, ConversionProvider> = new Map();
  private directionToProvider: Map<ConversionDirection, ConversionProvider> = new Map();
  private directionToProviders: Map<ConversionDirection, ConversionProvider[]> = new Map();

  private constructor() {
    this.registerDefaultCapabilities();
  }

  public static getInstance(): CapabilityRegistry {
    if (!CapabilityRegistry.instance) {
      CapabilityRegistry.instance = new CapabilityRegistry();
    }
    return CapabilityRegistry.instance;
  }

  private registerDefaultCapabilities(): void {
    const defaults: ProviderCapability[] = [
      {
        direction: 'word_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Gotenberg LibreOffice headless engine',
        isAvailable: true,
      },
      {
        direction: 'excel_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Gotenberg LibreOffice headless engine',
        isAvailable: true,
      },
      {
        direction: 'powerpoint_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Gotenberg LibreOffice headless engine',
        isAvailable: true,
      },
      {
        direction: 'jpg_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Lossless JPEG embedding with dimension normalization via sharp and pdf-lib',
        isAvailable: true,
      },
      {
        direction: 'png_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Lossless PNG embedding with alpha-channel support via sharp and pdf-lib',
        isAvailable: true,
      },
      {
        direction: 'text_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Unicode text wrapping, pagination, and typography via pdf-lib',
        isAvailable: true,
      },
      {
        direction: 'pdf_to_jpg',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Real vector page rasterization via pdfjs-dist and @napi-rs/canvas; multi-page zipped',
        isAvailable: true,
      },
      {
        direction: 'pdf_to_png',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Real vector page rasterization via pdfjs-dist and @napi-rs/canvas; multi-page zipped',
        isAvailable: true,
      },
      {
        direction: 'word_to_excel',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'Medium',
        notes: 'Structured DOCX table extraction to distinct Excel worksheets with non-table prose cataloging via mammoth and exceljs',
        isAvailable: true,
      },
      {
        direction: 'excel_to_word',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'Medium',
        notes: 'Structured XLSX worksheet transformation to formatted Word tables with landscape/portrait section orientation via exceljs and docx',
        isAvailable: true,
      },
      {
        direction: 'pdf_to_powerpoint',
        status: 'FREE PROOF OF CONCEPT REQUIRED',
        fidelity: 'Medium',
        notes: 'Image-based presentation slide deck via page rasterization and pptxgenjs',
        isAvailable: true,
      },
      {
        direction: 'pdf_to_excel',
        status: 'FREE PROOF OF CONCEPT REQUIRED',
        fidelity: 'Medium',
        notes: 'Table extraction for digital vector PDFs; scanned PDF requires paid OCR',
        isAvailable: true,
      },
      {
        direction: 'pdf_to_word',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'Medium',
        notes: 'Page-by-page text stream extraction, flowing paragraph assembly, simple table inference, and OpenXML DOCX generation via pdfjs-dist and docx',
        isAvailable: true,
      },
    ];

    for (const cap of defaults) {
      this.capabilities.set(cap.direction, cap);
    }
  }

  public registerProvider(provider: ConversionProvider): void {
    this.providers.set(provider.id, provider);
    for (const cap of provider.getCapabilities()) {
      if (cap.isAvailable) {
        this.capabilities.set(cap.direction, cap);
      }
      const list = this.directionToProviders.get(cap.direction) || [];
      if (!list.includes(provider)) {
        list.push(provider);
        this.directionToProviders.set(cap.direction, list);
      }
      this.directionToProvider.set(cap.direction, provider);
    }
  }

  public getProvider(id: string): ConversionProvider | undefined {
    return this.providers.get(id);
  }

  public getProviderForDirection(direction: ConversionDirection): ConversionProvider | undefined {
    const list = this.directionToProviders.get(direction);
    if (list && list.length > 0) {
      for (const p of [...list].reverse()) {
        const cap = p.getCapabilities().find((c) => c.direction === direction);
        if (cap && cap.isAvailable) {
          return p;
        }
      }
      return list[list.length - 1];
    }
    return this.directionToProvider.get(direction);
  }

  public getCapability(direction: ConversionDirection): ProviderCapability | undefined {
    return this.capabilities.get(direction);
  }

  public getAllCapabilities(): ProviderCapability[] {
    return Array.from(this.capabilities.values());
  }

  public isAvailable(direction: ConversionDirection): boolean {
    const cap = this.capabilities.get(direction);
    return cap?.isAvailable ?? false;
  }
}
