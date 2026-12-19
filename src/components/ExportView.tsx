import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Archive,
  Check,
  FileImage,
  FileText,
  Printer,
} from 'lucide-react';
import { getInkById, getPaperById, getStyleById } from '../constants/presets';
import {
  exportAllPagesAsZip,
  exportDocumentToPdf,
  exportDocumentToText,
  ExportProgress,
  exportSinglePageImage,
} from '../lib/documentExporter';
import { DocumentPage, StudioSettings } from '../types';

interface ExportViewProps {
  pages: DocumentPage[];
  activePageIndex: number;
  settings: StudioSettings;
  documentTitle: string;
  onChangeTitle: (title: string) => void;
}

export const ExportView: React.FC<ExportViewProps> = ({
  pages,
  activePageIndex,
  settings,
  documentTitle,
  onChangeTitle,
}) => {
  const [pdfDpi, setPdfDpi] = useState<150 | 240 | 300>(240);
  const [zipFormat, setZipFormat] = useState<'png' | 'jpeg'>('png');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const includedPages = pages.filter((p) => p.included);
  const activePage = pages[activePageIndex] || pages[0];
  const style = getStyleById(settings.styleId);
  const paper = getPaperById(settings.paperId);
  const ink = getInkById(settings.inkId);

  const runExport = async (label: string, fn: () => Promise<void>) => {
    setBusyLabel(label);
    setDoneMessage(null);
    try {
      await fn();
      setDoneMessage(`${label} ready and downloaded.`);
    } finally {
      setBusyLabel(null);
      setProgress(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-8 py-8 flex flex-col gap-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
            Export & Print Suite
          </h1>
          <p className="text-sm text-slate-400 mt-2 max-w-xl leading-relaxed">
            Bundle all {includedPages.length} handwritten A4 pages into a single print-ready PDF, download individual sheets, or save an entire image archive.
          </p>
        </div>

        <label className="flex flex-col gap-1 min-w-[240px]">
          <span className="text-[11px] text-slate-400">Output Filename</span>
          <input
            type="text"
            value={documentTitle}
            onChange={(e) => onChangeTitle(e.target.value)}
            className="px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-sm text-white focus:border-sky-300/50 focus:outline-none"
          />
        </label>
      </div>

      {/* Unboxed document metadata summary */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400 pb-4 border-b border-white/[0.08]">
        <span className="text-slate-200 font-medium tabular-nums">
          {includedPages.length} A4 Pages (210 × 297 mm)
        </span>
        <span aria-hidden="true">·</span>
        <span>{style.name}</span>
        <span aria-hidden="true">·</span>
        <span>{paper.name}</span>
        <span aria-hidden="true">·</span>
        <span>{settings.inkId === 'custom' ? settings.inkColor : ink.name}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          Margins {settings.marginTopMm}/{settings.marginRightMm}/{settings.marginBottomMm}/{settings.marginLeftMm} mm
        </span>
      </div>

      {/* Live export progress bar */}
      {busyLabel && (
        <div className="glass-surface rounded-xl p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-slate-200">
            <span>{progress?.label || `Preparing ${busyLabel}…`}</span>
            {progress && (
              <span className="font-mono tabular-nums text-sky-200">
                {progress.current}/{progress.total}
              </span>
            )}
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-sky-400 to-white rounded-full"
              animate={{
                width: progress
                  ? `${Math.round((progress.current / Math.max(1, progress.total)) * 100)}%`
                  : '40%',
              }}
              transition={{ duration: 0.2 }}
            />
          </div>
        </div>
      )}

      {doneMessage && (
        <div className="glass-surface rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-emerald-200 border border-emerald-400/25">
          <Check className="w-4 h-4" />
          <span>{doneMessage}</span>
        </div>
      )}

      {/* Export cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* PDF Primary Card */}
        <div className="glass-panel rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Print-Ready A4 PDF
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Combines all {includedPages.length} pages into a single true A4 PDF document sized exactly for home or print-shop paper.
              </p>
            </div>
            <Printer className="w-5 h-5 text-sky-200 shrink-0" />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
            <span className="text-xs text-slate-300">Print quality</span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
              {([150, 240, 300] as const).map((dpi) => (
                <button
                  key={dpi}
                  type="button"
                  onClick={() => setPdfDpi(dpi)}
                  className={`px-2.5 py-1 rounded-md font-mono text-[11px] tabular-nums cursor-pointer transition-colors ${
                    pdfDpi === dpi
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {dpi} DPI
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={!!busyLabel || includedPages.length === 0}
            onClick={() =>
              runExport('PDF Document', () =>
                exportDocumentToPdf(pages, settings, documentTitle, pdfDpi, setProgress)
              )
            }
            className="mt-auto w-full py-3 rounded-xl bg-white text-slate-950 hover:bg-slate-100 text-xs font-semibold disabled:opacity-50 cursor-pointer transition-all"
          >
            Download Complete PDF ({includedPages.length} pages)
          </button>
        </div>

        {/* ZIP All Pages */}
        <div className="glass-surface rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                All Pages Archive (ZIP)
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Saves every page as high-resolution numbered images bundled neatly inside one downloadable ZIP folder.
              </p>
            </div>
            <Archive className="w-5 h-5 text-slate-300 shrink-0" />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
            <span className="text-xs text-slate-300">Image format</span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
              {(['png', 'jpeg'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setZipFormat(fmt)}
                  className={`px-3 py-1 rounded-md font-mono text-[11px] uppercase cursor-pointer transition-colors ${
                    zipFormat === fmt
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={!!busyLabel || includedPages.length === 0}
            onClick={() =>
              runExport('ZIP Archive', () =>
                exportAllPagesAsZip(pages, settings, documentTitle, zipFormat, setProgress)
              )
            }
            className="mt-auto w-full py-3 rounded-xl glass-btn text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            Download All as {zipFormat.toUpperCase()} ZIP
          </button>
        </div>

        {/* Current Page Image */}
        <div className="glass-surface rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Current Page Image
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Export page {activePageIndex + 1} alone as a crisp standalone PNG or compact JPEG for instant sharing.
              </p>
            </div>
            <FileImage className="w-5 h-5 text-slate-300 shrink-0" />
          </div>

          <div className="mt-auto grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={!!busyLabel || !activePage}
              onClick={() =>
                runExport('PNG Image', () =>
                  exportSinglePageImage(activePage, activePageIndex, pages.length, settings, 'png')
                )
              }
              className="py-2.5 rounded-xl glass-btn text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              Save PNG
            </button>
            <button
              type="button"
              disabled={!!busyLabel || !activePage}
              onClick={() =>
                runExport('JPEG Image', () =>
                  exportSinglePageImage(activePage, activePageIndex, pages.length, settings, 'jpeg')
                )
              }
              className="py-2.5 rounded-xl glass-btn text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              Save JPEG
            </button>
          </div>
        </div>

        {/* Source Text Export */}
        <div className="glass-surface rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Editable Source Text
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Save your organized multi-page text with clear page breaks so you can continue editing or re-import anytime.
              </p>
            </div>
            <FileText className="w-5 h-5 text-slate-300 shrink-0" />
          </div>

          <button
            type="button"
            disabled={includedPages.length === 0}
            onClick={() => exportDocumentToText(pages, documentTitle)}
            className="mt-auto w-full py-2.5 rounded-xl glass-btn text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
          >
            Download Plain Text (.txt)
          </button>
        </div>
      </div>
    </div>
  );
};
