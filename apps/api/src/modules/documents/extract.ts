import { env } from '../../config/env.js';

export const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  png: 'image/png',
  jpeg: 'image/jpeg',
} as const;

export class ExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExtractionError';
  }
}

/**
 * Determines the real file type from its bytes (magic numbers), cross-checked against the
 * extension. The client-supplied Content-Type is never trusted.
 */
export function sniffMimeType(buf: Buffer, originalName: string): string | null {
  const ext = originalName.toLowerCase().split('.').pop() ?? '';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return MIME.pdf;
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return MIME.png;
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return MIME.jpeg;
  if (buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    // A DOCX is a ZIP whose entry names (stored uncompressed) include word/document.xml.
    return ext === 'docx' && buf.includes('word/document.xml') ? MIME.docx : null;
  }
  if (isProbablyText(buf)) {
    if (ext === 'md' || ext === 'markdown') return MIME.md;
    if (ext === 'csv') return MIME.csv;
    if (ext === 'txt' || ext === 'text' || ext === '') return MIME.txt;
  }
  return null;
}

function isProbablyText(buf: Buffer): boolean {
  const sample = buf.subarray(0, 8192);
  if (sample.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample.subarray(0, lastCompleteUtf8(sample)));
    return true;
  } catch {
    return false;
  }
}

/** Avoids a false negative when the sample cuts a multi-byte UTF-8 sequence in half. */
function lastCompleteUtf8(buf: Buffer): number {
  const end = buf.length;
  for (let i = 1; i <= 3 && end - i >= 0; i += 1) {
    const byte = buf[end - i]!;
    if ((byte & 0xc0) === 0xc0) return end - i; // start of a sequence that may be truncated
    if ((byte & 0x80) === 0) break;
  }
  return end;
}

export interface ExtractedPage {
  page: number | null;
  text: string;
}

export interface Extraction {
  pages: ExtractedPage[];
  pageCount: number | null;
  ocrApplied: boolean;
}

function decodeText(buf: Buffer): string {
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

/** CSV rows become "header: value" lines so each row is self-describing for retrieval. */
function csvToText(raw: string): string {
  const rows = raw.split(/\r?\n/).filter((l) => l.trim());
  const split = (line: string) =>
    (line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? [])
      .map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim())
      .filter((_, i, arr) => i < arr.length - 1 || arr[i] !== '');
  const [header, ...body] = rows;
  if (!header) return '';
  const cols = split(header);
  return body
    .slice(0, 50_000)
    .map((line) => {
      const cells = split(line);
      return cols.map((c, i) => `${c}: ${cells[i] ?? ''}`).join('; ');
    })
    .join('\n');
}

async function ocrImage(buf: Buffer): Promise<string> {
  if (!env.OCR_ENABLED) {
    throw new ExtractionError('OCR is disabled on this server, so images cannot be processed');
  }
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(env.OCR_LANGUAGES);
  try {
    const { data } = await worker.recognize(buf);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

export async function extractText(buf: Buffer, mimeType: string): Promise<Extraction> {
  switch (mimeType) {
    case MIME.pdf: {
      const { extractText: pdfText, getDocumentProxy } = await import('unpdf');
      let pages: string[];
      let total: number;
      try {
        const pdf = await getDocumentProxy(new Uint8Array(buf));
        const res = await pdfText(pdf, { mergePages: false });
        pages = res.text;
        total = res.totalPages;
      } catch {
        throw new ExtractionError('The PDF could not be read. It may be corrupted or password-protected.');
      }
      const extracted = pages.map((text, i) => ({ page: i + 1, text }));
      const chars = extracted.reduce((s, p) => s + p.text.trim().length, 0);
      if (chars < 20 * Math.max(1, total) && chars < 200) {
        throw new ExtractionError(
          'This PDF contains no selectable text (it looks scanned). Upload the pages as PNG/JPEG images to run OCR.',
        );
      }
      return { pages: extracted, pageCount: total, ocrApplied: false };
    }
    case MIME.docx: {
      const mammoth = (await import('mammoth')).default;
      const { value } = await mammoth.extractRawText({ buffer: buf });
      return { pages: [{ page: null, text: value }], pageCount: null, ocrApplied: false };
    }
    case MIME.csv:
      return { pages: [{ page: null, text: csvToText(decodeText(buf)) }], pageCount: null, ocrApplied: false };
    case MIME.txt:
    case MIME.md:
      return { pages: [{ page: null, text: decodeText(buf) }], pageCount: null, ocrApplied: false };
    case MIME.png:
    case MIME.jpeg:
      return { pages: [{ page: 1, text: await ocrImage(buf) }], pageCount: 1, ocrApplied: true };
    default:
      throw new ExtractionError(`Unsupported file type: ${mimeType}`);
  }
}

/** Rough language detection by script, for the languages the platform supports. */
export function detectLanguage(text: string): string {
  const sample = text.slice(0, 5000);
  const count = (re: RegExp) => (sample.match(re) ?? []).length;
  const devanagari = count(/[ऀ-ॿ]/g);
  const gurmukhi = count(/[਀-੿]/g);
  const latin = count(/[A-Za-z]/g);
  if (gurmukhi > latin && gurmukhi >= devanagari) return 'pa';
  if (devanagari > latin) return 'hi';
  return 'en';
}
