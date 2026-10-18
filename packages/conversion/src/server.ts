import { CapabilityRegistry } from './registry.js';
import { GotenbergProvider } from './providers/gotenberg.provider.js';
import { LibreOfficeProvider } from './providers/libreoffice.provider.js';
import { ImageTextProvider } from './providers/image-text.provider.js';
import { PdfRasterProvider } from './providers/pdf-raster.provider.js';
import { OfficeDataProvider } from './providers/office-data.provider.js';
import { PdfToWordProvider } from './providers/pdf-to-word.provider.js';

export * from './index.js';
export * from './providers/gotenberg.provider.js';
export * from './providers/libreoffice.provider.js';
export * from './providers/image-text.provider.js';
export * from './providers/pdf-raster.provider.js';
export * from './providers/office-data.provider.js';
export * from './providers/pdf-to-word.provider.js';
export * from './queue.js';
export * from './processor.js';

/**
 * Registers all server-side conversion providers into the capability registry.
 */
export function registerDefaultServerProviders(registry?: CapabilityRegistry): void {
  const reg = registry || CapabilityRegistry.getInstance();
  reg.registerProvider(new GotenbergProvider());
  reg.registerProvider(new LibreOfficeProvider());
  reg.registerProvider(new ImageTextProvider());
  reg.registerProvider(new PdfRasterProvider());
  reg.registerProvider(new OfficeDataProvider());
  reg.registerProvider(new PdfToWordProvider());
}

// Auto-register when imported in Node server environment
registerDefaultServerProviders();
