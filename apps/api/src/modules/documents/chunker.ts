import type { ExtractedPage } from './extract.js';

export interface Chunk {
  index: number;
  text: string;
  page: number | null;
  pageEnd: number | null;
  heading: string | null;
}

const HEADING_MD = /^#{1,6}\s+(.{2,200})$/;

function looksLikeHeading(line: string): boolean {
  const t = line.trim();
  if (HEADING_MD.test(t)) return true;
  // Short line, no terminal punctuation, mostly title-case or upper-case: a likely PDF heading.
  if (t.length < 3 || t.length > 90 || /[.!?,;:]$/.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 12) return false;
  const capitalised = words.filter((w) => /^[\p{Lu}\d]/u.test(w)).length;
  return capitalised / words.length >= 0.6;
}

function cleanHeading(line: string): string {
  return line.trim().replace(/^#{1,6}\s+/, '').slice(0, 300);
}

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Splits an over-long paragraph on sentence boundaries, then hard-wraps as a last resort. */
function splitLong(paragraph: string, size: number): string[] {
  if (paragraph.length <= size) return [paragraph];
  const sentences = paragraph.match(/[^.!?।]+[.!?।]+["')\]]*\s*|[^.!?।]+$/g) ?? [paragraph];
  const out: string[] = [];
  let current = '';
  for (const s of sentences) {
    if ((current + s).length > size && current) {
      out.push(current.trim());
      current = '';
    }
    if (s.length > size) {
      for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size).trim());
    } else {
      current += s;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/**
 * Structure-aware chunking: paragraphs are packed into chunks of about `size` characters,
 * never across a heading boundary, with `overlap` characters of trailing context carried into
 * the next chunk. Each chunk remembers its page range and nearest heading for citations.
 */
export function chunkPages(pages: ExtractedPage[], size: number, overlap: number): Chunk[] {
  const chunks: Chunk[] = [];
  let buffer = '';
  let bufferPage: number | null = null;
  let bufferPageEnd: number | null = null;
  let heading: string | null = null;
  let bufferHeading: string | null = null;

  const flush = (keepOverlap: boolean) => {
    const text = buffer.trim();
    if (text.length >= 20) {
      chunks.push({ index: chunks.length, text, page: bufferPage, pageEnd: bufferPageEnd, heading: bufferHeading });
    }
    if (keepOverlap && overlap > 0 && text.length > overlap) {
      const tail = text.slice(-overlap);
      const cut = tail.indexOf(' ');
      buffer = cut > 0 ? tail.slice(cut + 1) : tail;
    } else {
      buffer = '';
    }
    bufferPage = bufferPageEnd;
    bufferHeading = heading;
  };

  for (const { page, text } of pages) {
    // Never let a chunk span two pages: citations must point at the right page.
    if (buffer.trim() && page !== null && bufferPageEnd !== null && page !== bufferPageEnd) flush(false);
    const paragraphs = normalizeWhitespace(text).split(/\n\s*\n|\n(?=#{1,6}\s)/);
    for (const raw of paragraphs) {
      const lines = raw.split('\n');
      const first = lines[0]?.trim() ?? '';
      if (first && looksLikeHeading(first)) {
        if (buffer.trim()) flush(false);
        heading = cleanHeading(first);
        bufferHeading = heading;
        lines.shift();
      }
      const body = lines.join(' ').trim();
      if (!body) continue;
      for (const piece of splitLong(body, size)) {
        if (buffer && buffer.length + piece.length + 2 > size) flush(true);
        if (!buffer.trim()) {
          bufferPage = page;
          bufferHeading = heading;
        }
        buffer += (buffer ? '\n\n' : '') + piece;
        bufferPageEnd = page;
        bufferPage ??= page;
      }
    }
  }
  if (buffer.trim()) flush(false);
  return chunks;
}
