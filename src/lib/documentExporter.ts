import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import { A4_HEIGHT_MM, A4_WIDTH_MM } from '../constants/presets';
import { DocumentPage, StudioSettings } from '../types';
import { ensureFontLoaded, renderPageToCanvas } from './handwritingRenderer';

export interface ExportProgress {
  current: number;
  total: number;
  label: string;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding failed'));
      },
      mime,
      quality
    );
  });
}

function slugifyFileName(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return clean || 'inkflow-assignment';
}

/**
 * Exports all included pages into one print-ready true A4 PDF document (210mm x 297mm).
 */
export async function exportDocumentToPdf(
  pages: DocumentPage[],
  settings: StudioSettings,
  title: string,
  dpi: 150 | 240 | 300 = 150,
  onProgress?: (p: ExportProgress) => void
): Promise<void> {
  const activePages = pages.filter((p) => p.included);
  if (activePages.length === 0) {
    throw new Error('No pages selected for export.');
  }

  await ensureFontLoaded(settings.styleId, settings.paperId);

  const widthPx = dpi === 300 ? 2480 : dpi === 240 ? 1984 : 1240;
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  for (let i = 0; i < activePages.length; i++) {
    onProgress?.({
      current: i + 1,
      total: activePages.length,
      label: `Rendering page ${i + 1} of ${activePages.length}`,
    });

    // Yield briefly so the progress bar stays responsive on 20+ page assignments
    await new Promise((r) => setTimeout(r, 12));

    const canvas = renderPageToCanvas(activePages[i].text, i, activePages.length, settings, widthPx);
    const imgData = canvas.toDataURL('image/jpeg', dpi >= 240 ? 0.94 : 0.9);

    if (i > 0) {
      pdf.addPage([A4_WIDTH_MM, A4_HEIGHT_MM], 'portrait');
    }
    pdf.addImage(imgData, 'JPEG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'FAST');
  }

  onProgress?.({
    current: activePages.length,
    total: activePages.length,
    label: 'Saving PDF document...',
  });

  pdf.save(`${slugifyFileName(title)}.pdf`);
}

/**
 * Exports a single page as PNG or JPEG.
 */
export async function exportSinglePageImage(
  page: DocumentPage,
  pageIndex: number,
  totalPages: number,
  settings: StudioSettings,
  format: 'png' | 'jpeg',
  widthPx = 1654 // ~200 DPI crisp image
): Promise<void> {
  await ensureFontLoaded(settings.styleId, settings.paperId);
  const canvas = renderPageToCanvas(page.text, pageIndex, totalPages, settings, widthPx);
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const blob = await canvasToBlob(canvas, mime, format === 'jpeg' ? 0.94 : undefined);
  const num = String(pageIndex + 1).padStart(2, '0');
  triggerDownload(blob, `${slugifyFileName(page.title || 'record')}-page-${num}.${format}`);
}

/**
 * Exports ALL included pages bundled cleanly into a single ZIP file of numbered PNG/JPEG images.
 */
export async function exportAllPagesAsZip(
  pages: DocumentPage[],
  settings: StudioSettings,
  title: string,
  format: 'png' | 'jpeg' = 'png',
  onProgress?: (p: ExportProgress) => void
): Promise<void> {
  const activePages = pages.filter((p) => p.included);
  if (activePages.length === 0) throw new Error('No pages selected.');

  await ensureFontLoaded(settings.styleId, settings.paperId);

  const zip = new JSZip();
  const folder = zip.folder(slugifyFileName(title)) || zip;
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';

  for (let i = 0; i < activePages.length; i++) {
    onProgress?.({
      current: i + 1,
      total: activePages.length,
      label: `Packaging page ${i + 1} of ${activePages.length}`,
    });
    await new Promise((r) => setTimeout(r, 12));

    const canvas = renderPageToCanvas(activePages[i].text, i, activePages.length, settings, 1488);
    const blob = await canvasToBlob(canvas, mime, format === 'jpeg' ? 0.92 : undefined);
    const num = String(i + 1).padStart(2, '0');
    folder.file(`page-${num}.${format}`, blob);
  }

  onProgress?.({
    current: activePages.length,
    total: activePages.length,
    label: 'Compressing ZIP archive...',
  });

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(zipBlob, `${slugifyFileName(title)}-${activePages.length}-pages.zip`);
}

/**
 * Exports the full document text as a plain .txt file with clear page separators.
 */
export function exportDocumentToText(pages: DocumentPage[], title: string): void {
  const activePages = pages.filter((p) => p.included);
  const content = activePages
    .map((p, i) => `=== Page ${i + 1}: ${p.title} ===\n\n${p.text.trim()}`)
    .join('\n\n\n---page---\n\n\n');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${slugifyFileName(title)}.txt`);
}
