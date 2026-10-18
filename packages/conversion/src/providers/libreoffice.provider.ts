import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import { spawn } from 'child_process';
import { pathToFileURL } from 'url';
import { ConversionDirection, DocumentFormat } from '@dce/shared';
import { ConversionProvider, ConversionRequest, ConversionResult, ProviderCapability } from '../types.js';
import { validateFileSignature } from '../validator.js';

export interface LibreOfficeProviderOptions {
  executablePath?: string;
  timeoutMs?: number;
  scratchBaseDir?: string;
  mockMode?: boolean; // For deterministic unit testing without spawning real process
}

/**
 * Standard Windows and Unix locations for LibreOffice executable
 */
const DEFAULT_CANDIDATE_PATHS = [
  'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
  'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
  '/usr/bin/soffice',
  '/usr/local/bin/soffice',
  '/usr/bin/libreoffice',
  '/Applications/LibreOffice.app/Contents/MacOS/soffice',
];

export class LibreOfficeProvider implements ConversionProvider {
  public readonly id = 'libreoffice-local';
  public readonly name = 'LibreOffice Local Windows Engine';

  private executablePath: string | null = null;
  private timeoutMs: number;
  private scratchBaseDir: string;
  private mockMode: boolean;

  constructor(options: LibreOfficeProviderOptions = {}) {
    this.timeoutMs = options.timeoutMs || 120_000;
    this.scratchBaseDir = options.scratchBaseDir || path.resolve(os.tmpdir(), 'docmorph-libreoffice');
    this.mockMode = options.mockMode || false;

    this.resolveExecutablePath(options.executablePath);
  }

  /**
   * Resolves the soffice executable path from options, environment variable, or known candidate paths.
   */
  private resolveExecutablePath(explicitPath?: string): void {
    if (explicitPath !== undefined) {
      this.executablePath = explicitPath;
      return;
    }

    const envPath = process.env.LIBREOFFICE_PATH;
    if (envPath !== undefined) {
      this.executablePath = envPath;
      return;
    }

    for (const candidate of DEFAULT_CANDIDATE_PATHS) {
      if (fs.existsSync(candidate)) {
        this.executablePath = candidate;
        return;
      }
    }

    this.executablePath = null;
  }

  public getExecutablePath(): string | null {
    return this.executablePath;
  }

  public setExecutablePath(newPath: string | null): void {
    this.executablePath = newPath;
  }

  public getCapabilities(): ProviderCapability[] {
    const isAvail = this.mockMode || (this.executablePath !== null && fs.existsSync(this.executablePath));
    return [
      {
        direction: 'word_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Native vector PDF conversion via local LibreOffice headless Writer',
        isAvailable: isAvail,
      },
      {
        direction: 'excel_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Native vector PDF conversion via local LibreOffice headless Calc',
        isAvailable: isAvail,
      },
      {
        direction: 'powerpoint_to_pdf',
        status: 'READY FOR IMPLEMENTATION',
        fidelity: 'High',
        notes: 'Native vector PDF conversion via local LibreOffice headless Impress',
        isAvailable: isAvail,
      },
    ];
  }

  public supports(direction: ConversionDirection): boolean {
    return ['word_to_pdf', 'excel_to_pdf', 'powerpoint_to_pdf'].includes(direction);
  }

  public async isHealthy(): Promise<boolean> {
    if (this.mockMode) return true;
    if (!this.executablePath) {
      this.resolveExecutablePath();
    }
    if (!this.executablePath) return false;
    return fs.existsSync(this.executablePath);
  }

  /**
   * Determines if the input file extension matches the requested direction
   */
  private validateExtension(fileName: string, direction: ConversionDirection): { valid: boolean; ext: string } {
    const ext = path.extname(fileName).toLowerCase();
    const validExtensions: Record<ConversionDirection, string[]> = {
      word_to_pdf: ['.docx', '.doc', '.odt', '.rtf'],
      excel_to_pdf: ['.xlsx', '.xls', '.ods', '.csv'],
      powerpoint_to_pdf: ['.pptx', '.ppt', '.odp'],
      jpg_to_pdf: [],
      png_to_pdf: [],
      text_to_pdf: [],
      pdf_to_jpg: [],
      pdf_to_png: [],
      word_to_excel: [],
      excel_to_word: [],
      pdf_to_powerpoint: [],
      pdf_to_excel: [],
      pdf_to_word: [],
    };

    const allowed = validExtensions[direction] || [];
    return { valid: allowed.includes(ext), ext };
  }

  public async convert(request: ConversionRequest): Promise<ConversionResult> {
    if (!this.supports(request.direction)) {
      return {
        success: false,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        error: `Unsupported direction for LibreOffice adapter: ${request.direction}`,
        errorCode: 'DIRECTION_UNSUPPORTED',
      };
    }

    // Mock mode for deterministic tests
    if (this.mockMode) {
      const mockPdf = Buffer.from(
        '%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n/Pages 2 0 R\n>>\nendobj\n2 0 obj\n<<\n/Type /Pages\n/Count 1\n/Kids [3 0 R]\n>>\nendobj\n3 0 obj\n<<\n/Type /Page\n/Parent 2 0 R\n/MediaBox [0 0 612 792]\n>>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<<\n/Size 4\n/Root 1 0 R\n>>\nstartxref\n190\n%%EOF'
      );
      return {
        success: true,
        outputBuffer: mockPdf,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        details: { provider: this.id, mode: 'mock_contract', sourceFile: request.fileName },
      };
    }

    if (!this.executablePath || !fs.existsSync(this.executablePath)) {
      return {
        success: false,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        error:
          'LibreOffice executable not found. Configure the LIBREOFFICE_PATH environment variable (e.g. C:\\Program Files\\LibreOffice\\program\\soffice.exe).',
        errorCode: 'INTERNAL_ERROR',
        details: { blockedByConfiguration: true },
      };
    }

    // Validate input extension
    const extCheck = this.validateExtension(request.fileName, request.direction);
    if (!extCheck.valid) {
      return {
        success: false,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        error: `File extension '${extCheck.ext}' is not valid for ${request.direction}.`,
        errorCode: 'FILE_SIGNATURE_MISMATCH',
      };
    }

    // Create unique temporary workspace directory
    const jobId = crypto.randomUUID();
    const jobDir = path.join(this.scratchBaseDir, `job-${jobId}`);
    const profileDir = path.join(jobDir, 'profile');
    const inputDir = path.join(jobDir, 'input');
    const outDir = path.join(jobDir, 'output');

    try {
      fs.mkdirSync(jobDir, { recursive: true });
      fs.mkdirSync(profileDir, { recursive: true });
      fs.mkdirSync(inputDir, { recursive: true });
      fs.mkdirSync(outDir, { recursive: true });

      // Write input file to safe isolated path
      const safeFileName = path.basename(request.fileName);
      const inputFilePath = path.join(inputDir, safeFileName);
      fs.writeFileSync(inputFilePath, request.fileBuffer);

      // Construct file:/// URI for LibreOffice user profile
      const profileUri = pathToFileURL(profileDir).href;

      // Build headless argument list - avoid shell-based string concatenation
      const args = [
        '--headless',
        '--invisible',
        '--nodefault',
        '--view',
        '--nolockcheck',
        '--nologo',
        '--norestore',
        `-env:UserInstallation=${profileUri}`,
        '--convert-to',
        'pdf',
        '--outdir',
        outDir,
        inputFilePath,
      ];

      // Execute LibreOffice process directly
      const execResult = await this.executeProcess(this.executablePath, args, this.timeoutMs);

      if (execResult.exitCode !== 0) {
        return {
          success: false,
          outputFormat: 'pdf',
          mimeType: 'application/pdf',
          error: `LibreOffice conversion exited with code ${execResult.exitCode}: ${execResult.stderr.trim() || 'Unknown error'}`,
          errorCode: 'CONVERSION_FAILED',
        };
      }

      // Identify converted output file
      const baseNameWithoutExt = path.parse(safeFileName).name;
      const expectedOutFile = path.join(outDir, `${baseNameWithoutExt}.pdf`);

      if (!fs.existsSync(expectedOutFile)) {
        // Fallback: check if LibreOffice created any PDF file in output dir
        const createdFiles = fs.readdirSync(outDir).filter((f) => f.toLowerCase().endsWith('.pdf'));
        if (createdFiles.length === 0) {
          return {
            success: false,
            outputFormat: 'pdf',
            mimeType: 'application/pdf',
            error: 'LibreOffice completed without producing an output PDF file.',
            errorCode: 'CONVERSION_FAILED',
          };
        }
      }

      const finalPdfPath = fs.existsSync(expectedOutFile)
        ? expectedOutFile
        : path.join(outDir, fs.readdirSync(outDir).find((f) => f.toLowerCase().endsWith('.pdf'))!);

      const outputBuffer = fs.readFileSync(finalPdfPath);

      if (outputBuffer.length === 0) {
        return {
          success: false,
          outputFormat: 'pdf',
          mimeType: 'application/pdf',
          error: 'LibreOffice generated an empty (0 byte) PDF output file.',
          errorCode: 'OUTPUT_VALIDATION_FAILED',
        };
      }

      // Validate output signature
      const sigValidation = validateFileSignature(outputBuffer, 'pdf');
      if (!sigValidation.valid) {
        return {
          success: false,
          outputFormat: 'pdf',
          mimeType: 'application/pdf',
          error: `Generated output failed PDF signature verification: ${sigValidation.error}`,
          errorCode: 'OUTPUT_VALIDATION_FAILED',
        };
      }

      return {
        success: true,
        outputBuffer,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        details: {
          provider: this.id,
          bytes: outputBuffer.length,
          sourceFileName: request.fileName,
        },
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = message.includes('timed out') || message.includes('ETIMEDOUT');
      return {
        success: false,
        outputFormat: 'pdf',
        mimeType: 'application/pdf',
        error: isTimeout ? `LibreOffice conversion process timed out after ${this.timeoutMs / 1000}s.` : message,
        errorCode: isTimeout ? 'CONVERSION_TIMEOUT' : 'CONVERSION_FAILED',
      };
    } finally {
      // Ensure isolated job directory is cleaned up
      try {
        if (fs.existsSync(jobDir)) {
          fs.rmSync(jobDir, { recursive: true, force: true });
        }
      } catch {
        // Suppress cleanup warning on locked temp files
      }
    }
  }

  /**
   * Spawns child process directly without shell, tracking timeouts and stdout/stderr
   */
  private executeProcess(
    executable: string,
    args: string[],
    timeoutMs: number
  ): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      let stdoutData = '';
      let stderrData = '';
      let isTimedOut = false;

      const child = spawn(executable, args, {
        windowsHide: true,
        shell: false,
      });

      const timer = setTimeout(() => {
        isTimedOut = true;
        child.kill('SIGTERM');
        setTimeout(() => {
          if (!child.killed) {
            child.kill('SIGKILL');
          }
        }, 3000);
        reject(new Error(`LibreOffice conversion process timed out after ${timeoutMs / 1000}s.`));
      }, timeoutMs);

      child.stdout?.on('data', (chunk) => {
        stdoutData += chunk.toString();
      });

      child.stderr?.on('data', (chunk) => {
        stderrData += chunk.toString();
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        if (!isTimedOut) {
          reject(err);
        }
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (!isTimedOut) {
          resolve({
            exitCode: code ?? 0,
            stdout: stdoutData,
            stderr: stderrData,
          });
        }
      });
    });
  }
}
