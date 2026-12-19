import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Check,
  FilePlus2,
  FileText,
  Layers,
  Trash2,
  Upload,
} from 'lucide-react';
import { DocumentPage, ParseProgress, StudioSettings } from '../types';
import { parseUploadedFiles, reflowTextToA4Pages } from '../lib/documentParser';

interface BatchImportViewProps {
  pages: DocumentPage[];
  settings: StudioSettings;
  onReplacePages: (newPages: DocumentPage[]) => void;
  onAppendPages: (newPages: DocumentPage[]) => void;
  onUpdatePage: (index: number, patch: Partial<DocumentPage>) => void;
  onDeletePage: (index: number) => void;
  onOpenStudio: () => void;
}

export const BatchImportView: React.FC<BatchImportViewProps> = ({
  pages,
  settings,
  onReplacePages,
  onAppendPages,
  onUpdatePage,
  onDeletePage,
  onOpenStudio,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [progress, setProgress] = useState<ParseProgress | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [autoReflow, setAutoReflow] = useState(false);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [bulkPaste, setBulkPaste] = useState('');

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setIsParsing(true);
    setWarnings([]);
    setLastSummary(null);

    try {
      const result = await parseUploadedFiles(files, (p) => setProgress(p));
      let nextPages = result.pages;

      if (autoReflow && nextPages.length > 0) {
        const mergedText = nextPages.map((p) => p.text).join('\n\n');
        nextPages = reflowTextToA4Pages(mergedText, settings, 'Sheet');
      }

      if (nextPages.length > 0) {
        if (importMode === 'replace') {
          onReplacePages(nextPages);
        } else {
          onAppendPages(nextPages);
        }
        setLastSummary(
          `Processed ${nextPages.length} ${nextPages.length === 1 ? 'page' : 'pages'} from ${result.totalFiles} ${result.totalFiles === 1 ? 'file' : 'files'}.`
        );
      }

      setWarnings(result.warnings);
    } finally {
      setIsParsing(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleBulkPasteConvert = () => {
    const trimmed = bulkPaste.trim();
    if (!trimmed) return;
    const newPages = reflowTextToA4Pages(trimmed, settings, 'Page');
    if (importMode === 'replace') {
      onReplacePages(newPages);
    } else {
      onAppendPages(newPages);
    }
    setLastSummary(`Generated ${newPages.length} A4 ${newPages.length === 1 ? 'page' : 'pages'} from pasted text.`);
    setBulkPaste('');
  };

  const includedCount = pages.filter((p) => p.included).length;

  return (
    <div className="max-w-6xl mx-auto w-full px-4 sm:px-8 py-8 flex flex-col gap-8">
      {/* Intro heading */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
            Batch Multi-Page Import
          </h1>
          <p className="text-sm text-slate-400 mt-2 max-w-2xl leading-relaxed">
            Upload a 20-page PDF, Word document, or multiple text files. Inkflow reads every page sequentially and assembles one unified handwritten A4 document ready to animate, record, and print.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenStudio}
          className="px-4 py-2.5 rounded-xl bg-white text-slate-950 hover:bg-slate-100 text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all self-start md:self-auto"
        >
          Open in Studio ({includedCount} {includedCount === 1 ? 'page' : 'pages'})
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Upload Dropzone + Bulk Paste */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-stretch">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`lg:col-span-3 glass-panel rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-200 border ${
            dragging
              ? 'border-sky-300/70 bg-sky-400/[0.08] scale-[1.01]'
              : 'border-white/[0.1] hover:border-white/[0.22]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />

          <div className="w-14 h-14 rounded-2xl glass-btn flex items-center justify-center text-sky-200 mb-4">
            <Upload className="w-6 h-6" />
          </div>

          <h2 className="font-display text-lg font-semibold text-white">
            Drop documents to read all pages
          </h2>
          <p className="text-xs text-slate-400 mt-2 max-w-md leading-relaxed">
            Supports PDF (every page extracted), DOCX Word files, Markdown, and Plain Text. Drop one 20-page file or select multiple files together.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-300" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-black/30 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                  importMode === 'replace'
                    ? 'bg-white/15 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Replace document
              </button>
              <button
                type="button"
                onClick={() => setImportMode('append')}
                className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                  importMode === 'append'
                    ? 'bg-white/15 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Append pages
              </button>
            </div>

            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoReflow}
                onChange={(e) => setAutoReflow(e.target.checked)}
                className="accent-sky-400 w-3.5 h-3.5 cursor-pointer"
              />
              Auto-reflow to A4 line capacity
            </label>
          </div>

          {isParsing && progress && (
            <div className="mt-6 w-full max-w-md text-left">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                <span className="truncate">{progress.status}</span>
                <span className="font-mono tabular-nums text-sky-200">
                  {progress.currentPage}/{progress.totalPages}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <motion.div
                  className="h-full bg-sky-300"
                  initial={{ width: 0 }}
                  animate={{
                    width: `${Math.round((progress.currentPage / Math.max(1, progress.totalPages)) * 100)}%`,
                  }}
                  transition={{ duration: 0.2 }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Manual bulk paste box */}
        <div className="lg:col-span-2 glass-surface rounded-2xl p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <FilePlus2 className="w-4 h-4 text-slate-300" />
            <h2 className="text-sm font-semibold text-white">
              Paste Long Manuscript
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Paste an entire assignment at once. Separate manual pages with{' '}
            <span className="font-mono text-slate-300">---page---</span> or let Inkflow split across A4 sheets automatically.
          </p>
          <textarea
            value={bulkPaste}
            onChange={(e) => setBulkPaste(e.target.value)}
            placeholder="Paste multiple pages of text here..."
            className="flex-1 min-h-[160px] p-3 rounded-xl bg-black/30 border border-white/10 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 resize-none focus:border-sky-300/50 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleBulkPasteConvert}
            disabled={!bulkPaste.trim()}
            className="w-full py-2.5 rounded-xl glass-btn text-xs font-medium text-white disabled:opacity-40 cursor-pointer"
          >
            Convert & Split to A4 Pages
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {lastSummary && (
        <div className="glass-surface rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-emerald-200 border border-emerald-400/25">
          <Check className="w-4 h-4 shrink-0" />
          <span>{lastSummary}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="glass-surface rounded-xl px-4 py-3 flex flex-col gap-1.5 text-xs text-amber-200 border border-amber-400/25">
          {warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Extracted page inventory */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Layers className="w-4 h-4 text-slate-400" />
            <span>Unified Document Queue</span>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {includedCount} of {pages.length} pages included
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {pages.map((p, idx) => (
            <div
              key={p.id}
              className={`glass-surface rounded-xl p-4 flex flex-col gap-2.5 transition-opacity ${
                p.included ? 'opacity-100' : 'opacity-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono text-[11px] tabular-nums text-sky-200">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-xs font-medium text-white truncate">
                    {p.title || `Page ${idx + 1}`}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdatePage(idx, { included: !p.included })}
                    className="px-2 py-0.5 rounded text-[11px] glass-subtle text-slate-300 hover:text-white cursor-pointer"
                  >
                    {p.included ? 'Included' : 'Skipped'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePage(idx)}
                    disabled={pages.length <= 1}
                    aria-label="Remove page"
                    className="p-1 text-slate-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                value={p.text}
                onChange={(e) => onUpdatePage(idx, { text: e.target.value })}
                rows={4}
                className="w-full p-2.5 rounded-lg bg-black/25 border border-white/[0.07] text-[11px] leading-relaxed text-slate-300 resize-none focus:border-sky-300/40 focus:outline-none"
              />

              <div className="text-[11px] text-slate-500 flex items-center justify-between">
                <span>
                  {p.sourceName ? p.sourceName : 'Manual entry'}
                </span>
                <span className="font-mono tabular-nums">
                  {p.text.length} ch
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
