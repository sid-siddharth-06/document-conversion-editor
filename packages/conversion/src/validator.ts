import { DocumentFormat, KNOWN_SIGNATURES } from '@dce/shared';

export interface ValidationResult {
  valid: boolean;
  detectedFormat?: DocumentFormat;
  mimeType?: string;
  error?: string;
}

/**
 * Validates a file's binary signature (magic bytes) against its declared format.
 */
export function validateFileSignature(
  buffer: Buffer,
  declaredFormat: DocumentFormat
): ValidationResult {
  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      error: 'File buffer is empty',
    };
  }

  const formatKey = declaredFormat.toLowerCase();

  // Special handling for plain text
  if (formatKey === 'txt') {
    // Check for binary/null bytes in the first 1024 bytes
    const sample = buffer.subarray(0, Math.min(buffer.length, 1024));
    for (let i = 0; i < sample.length; i++) {
      if (sample[i] === 0) {
        return {
          valid: false,
          error: 'File declared as plain text contains binary null bytes',
        };
      }
    }
    return {
      valid: true,
      detectedFormat: 'txt',
      mimeType: 'text/plain',
    };
  }

  const sig = KNOWN_SIGNATURES[formatKey];
  if (!sig) {
    // If format has no defined strict signature (e.g. csv/html), accept if not empty
    return {
      valid: true,
      detectedFormat: declaredFormat,
    };
  }

  // Check magic bytes against all valid signatures for this format
  const matches = sig.magicBytes.some((expected) => {
    if (buffer.length < expected.length) return false;
    for (let i = 0; i < expected.length; i++) {
      if (buffer[i] !== expected[i]) return false;
    }
    return true;
  });

  if (!matches) {
    // Attempt to detect what format it actually is
    const detected = detectFormatFromBuffer(buffer);
    return {
      valid: false,
      detectedFormat: detected,
      error: `File signature mismatch: declared format is '${declaredFormat}', but binary signature does not match (detected: ${detected || 'unknown binary'})`,
    };
  }

  return {
    valid: true,
    detectedFormat: declaredFormat,
    mimeType: sig.mimeType,
  };
}

/**
 * Detects format from the leading magic bytes of a buffer.
 */
export function detectFormatFromBuffer(buffer: Buffer): DocumentFormat | undefined {
  if (!buffer || buffer.length < 4) return undefined;

  for (const [key, sig] of Object.entries(KNOWN_SIGNATURES)) {
    for (const expected of sig.magicBytes) {
      if (buffer.length >= expected.length) {
        let match = true;
        for (let i = 0; i < expected.length; i++) {
          if (buffer[i] !== expected[i]) {
            match = false;
            break;
          }
        }
        if (match) {
          return sig.format;
        }
      }
    }
  }

  return undefined;
}
