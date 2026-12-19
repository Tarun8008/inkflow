import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import { DocumentPage, ParseProgress, StudioSettings } from '../types';
import { BASE_CANVAS_HEIGHT, BASE_CANVAS_WIDTH, A4_HEIGHT_MM, A4_WIDTH_MM, getStyleById } from '../constants/presets';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function createPageId(prefix = 'pg'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Extract structured lines from a single pdf.js page's text items by grouping Y coordinates.
 */
function reconstructPageText(items: Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>): string {
  const lines: Array<{ y: number; chunks: Array<{ x: number; text: string }> }> = [];

  for (const raw of items) {
    const text = raw.str ?? '';
    if (!text) continue;
    const x = raw.transform?.[4] ?? 0;
    const y = raw.transform?.[5] ?? 0;

    // Group chunks whose baseline Y is within 3.5pt
    let line = lines.find((l) => Math.abs(l.y - y) < 3.5);
    if (!line) {
      line = { y, chunks: [] };
      lines.push(line);
    }
    line.chunks.push({ x, text });
  }

  // Sort top to bottom (PDF Y axis increases upward)
  lines.sort((a, b) => b.y - a.y);

  const output: string[] = [];
  let prevY: number | null = null;

  for (const line of lines) {
    line.chunks.sort((a, b) => a.x - b.x);
    const joined = line.chunks
      .map((c) => c.text)
      .join(' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    if (!joined) continue;

    // Insert blank paragraph break if vertical gap is larger than normal line spacing
    if (prevY !== null && prevY - line.y > 20) {
      output.push('');
    }
    output.push(joined);
    prevY = line.y;
  }

  return output.join('\n').trim();
}

/**
 * Reads ALL pages of a PDF file using pdf.js and returns one DocumentPage per PDF page.
 */
async function parsePdfFile(
  file: File,
  onProgress?: (progress: ParseProgress) => void
): Promise<{ pages: DocumentPage[]; emptyPages: number[] }> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;

  const pages: DocumentPage[] = [];
  const emptyPages: number[] = [];

  for (let i = 1; i <= totalPages; i++) {
    onProgress?.({
      fileName: file.name,
      currentPage: i,
      totalPages,
      status: `Reading page ${i} of ${totalPages}`,
    });

    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = reconstructPageText(content.items as Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>);

    if (!text) {
      emptyPages.push(i);
    }

    pages.push({
      id: createPageId('pdf'),
      title: `${file.name.replace(/\.pdf$/i, '')} — Page ${i}`,
      text: text || `[Page ${i} contained no selectable text — likely a scanned image. You can paste or type the text for this page here.]`,
      sourceName: file.name,
      sourcePageNumber: i,
      included: true,
    });
  }

  return { pages, emptyPages };
}

/**
 * Reads a .docx Word document and splits into natural pages.
 */
async function parseDocxFile(
  file: File,
  onProgress?: (progress: ParseProgress) => void
): Promise<DocumentPage[]> {
  onProgress?.({
    fileName: file.name,
    currentPage: 1,
    totalPages: 1,
    status: `Extracting text from ${file.name}`,
  });

  const buffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  const rawText = (result.value || '').replace(/\r\n/g, '\n').trim();

  // Respect explicit page break markers if present, otherwise return as a chunk to reflow
  const sections = rawText.split(/\f|\n-{3,}\n/).map((s) => s.trim()).filter(Boolean);
  const baseName = file.name.replace(/\.docx?$/i, '');

  if (sections.length === 0) {
    return [
      {
        id: createPageId('docx'),
        title: baseName,
        text: '',
        sourceName: file.name,
        sourcePageNumber: 1,
        included: true,
      },
    ];
  }

  return sections.map((text, idx) => ({
    id: createPageId('docx'),
    title: sections.length > 1 ? `${baseName} — Part ${idx + 1}` : baseName,
    text,
    sourceName: file.name,
    sourcePageNumber: idx + 1,
    included: true,
  }));
}

/**
 * Reads plain text or markdown files, respecting `---page---` or form-feed breaks.
 */
async function parseTextFile(
  file: File,
  onProgress?: (progress: ParseProgress) => void
): Promise<DocumentPage[]> {
  onProgress?.({
    fileName: file.name,
    currentPage: 1,
    totalPages: 1,
    status: `Reading ${file.name}`,
  });

  const content = (await file.text()).replace(/\r\n/g, '\n').trim();
  const baseName = file.name.replace(/\.(txt|md)$/i, '');
  const parts = content
    .split(/\f|\n\s*---+\s*page\s*---+\s*\n|\n\s*===\s*\n/i)
    .map((s) => s.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return [
      {
        id: createPageId('txt'),
        title: baseName,
        text: '',
        sourceName: file.name,
        sourcePageNumber: 1,
        included: true,
      },
    ];
  }

  return parts.map((text, idx) => ({
    id: createPageId('txt'),
    title: parts.length > 1 ? `${baseName} — Page ${idx + 1}` : baseName,
    text,
    sourceName: file.name,
    sourcePageNumber: idx + 1,
    included: true,
  }));
}

export interface BatchParseResult {
  pages: DocumentPage[];
  warnings: string[];
  totalFiles: number;
}

/**
 * Parses multiple uploaded documents sequentially (PDFs read every single page).
 */
export async function parseUploadedFiles(
  files: File[],
  onProgress?: (progress: ParseProgress) => void
): Promise<BatchParseResult> {
  const allPages: DocumentPage[] = [];
  const warnings: string[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.pdf')) {
        const { pages, emptyPages } = await parsePdfFile(file, onProgress);
        allPages.push(...pages);
        if (emptyPages.length > 0) {
          warnings.push(
            `${file.name}: ${emptyPages.length} page${emptyPages.length > 1 ? 's' : ''} (${emptyPages.slice(0, 6).join(', ')}${emptyPages.length > 6 ? '...' : ''}) had no embedded text and may be scanned images.`
          );
        }
      } else if (lower.endsWith('.docx')) {
        const pages = await parseDocxFile(file, onProgress);
        allPages.push(...pages);
      } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
        const pages = await parseTextFile(file, onProgress);
        allPages.push(...pages);
      } else {
        warnings.push(`${file.name}: Unsupported format. Upload PDF, DOCX, TXT, or MD files.`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to parse file';
      warnings.push(`${file.name}: ${message}`);
    }
  }

  return {
    pages: allPages,
    warnings,
    totalFiles: files.length,
  };
}

/**
 * Smartly reflows long text into perfectly fitted A4 pages based on real Canvas font measurements.
 */
export function reflowTextToA4Pages(
  fullText: string,
  settings: StudioSettings,
  baseTitle = 'Page'
): DocumentPage[] {
  const style = getStyleById(settings.styleId);
  const mmToPxX = BASE_CANVAS_WIDTH / A4_WIDTH_MM;
  const mmToPxY = BASE_CANVAS_HEIGHT / A4_HEIGHT_MM;

  const isRecord = settings.paperId === 'record';
  const leftPx = isRecord ? 104 : settings.marginLeftMm * mmToPxX;
  const rightPx = isRecord ? 110 : settings.marginRightMm * mmToPxX;
  const topPx = isRecord ? 302 : settings.marginTopMm * mmToPxY;
  const bottomPx = isRecord ? 94 : settings.marginBottomMm * mmToPxY;
  const headerReserve = isRecord ? 0 : settings.header.enabled ? 68 : 0;
  const footerReserve = isRecord ? 0 : settings.showPageNumbers ? 34 : 0;

  const contentWidth = Math.max(180, BASE_CANVAS_WIDTH - leftPx - rightPx - 12);
  const contentHeight = Math.max(200, BASE_CANVAS_HEIGHT - topPx - bottomPx - headerReserve - footerReserve);
  const lineHeight = Math.max(18, settings.lineSpacingPx * style.lineHeightMultiplier);
  const maxLinesPerPage = Math.max(4, Math.floor(contentHeight / lineHeight));

  const measureCanvas = document.createElement('canvas');
  const ctx = measureCanvas.getContext('2d');
  const baseFontPx = Math.round(settings.fontSizePx * style.sizeMultiplier);

  if (ctx) {
    ctx.font = `${style.defaultWeight} ${baseFontPx}px ${style.fontFamily}`;
  }

  const measureLine = (text: string, isHeading: boolean, scale = 1): number => {
    if (!ctx) return text.length * baseFontPx * 0.45 * scale;
    const size = Math.round(baseFontPx * scale);
    ctx.font = `${isHeading ? 700 : style.defaultWeight} ${size}px ${style.fontFamily}`;
    const baseW = ctx.measureText(text).width;
    const extraSpacing =
      Math.max(0, text.length - 1) * (settings.letterSpacingPx + style.defaultLetterSpacing) +
      (text.match(/ /g)?.length ?? 0) * settings.wordSpacingPx;
    return baseW + extraSpacing;
  };

  // Preserve explicit page breaks first
  const explicitChunks = fullText
    .replace(/\r\n/g, '\n')
    .split(/\f|\n\s*---+\s*page\s*---+\s*\n/i);

  const outputPages: DocumentPage[] = [];

  for (const chunk of explicitChunks) {
    const rawLines = chunk.split('\n');
    let currentLines: string[] = [];
    let currentLineCount = 0;

    const flushPage = () => {
      const joined = currentLines.join('\n').trim();
      if (joined || outputPages.length === 0) {
        outputPages.push({
          id: createPageId('reflow'),
          title: `${baseTitle} ${outputPages.length + 1}`,
          text: joined,
          included: true,
        });
      }
      currentLines = [];
      currentLineCount = 0;
    };

    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        if (currentLineCount >= maxLinesPerPage - 1) {
          flushPage();
        } else if (currentLines.length > 0) {
          currentLines.push('');
          currentLineCount += 1;
        }
        continue;
      }

      const isH1 = trimmed.startsWith('# ');
      const isH2 = trimmed.startsWith('## ');
      const scale = isH1 ? 1.24 : isH2 ? 1.12 : 1.0;
      const lineWeight = isH1 ? 1.35 : isH2 ? 1.2 : 1.0;
      const display = isH1 ? trimmed.slice(2) : isH2 ? trimmed.slice(3) : trimmed;

      // Wrap raw line into visual lines to estimate exact line count
      const words = display.split(/\s+/);
      let visualLines = 1;
      let built = '';

      for (const word of words) {
        const candidate = built ? `${built} ${word}` : word;
        if (measureLine(candidate, isH1 || isH2, scale) > contentWidth && built) {
          visualLines += 1;
          built = word;
        } else {
          built = candidate;
        }
      }

      const needed = Math.ceil(visualLines * lineWeight);
      if (currentLineCount + needed > maxLinesPerPage && currentLines.length > 0) {
        flushPage();
      }

      currentLines.push(rawLine);
      currentLineCount += needed;
    }

    if (currentLines.length > 0) {
      flushPage();
    }
  }

  return outputPages.length > 0
    ? outputPages
    : [{ id: createPageId('reflow'), title: `${baseTitle} 1`, text: '', included: true }];
}
