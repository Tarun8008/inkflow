import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { DocumentPage } from '../types';

interface PageEditorModalProps {
  open: boolean;
  onClose: () => void;
  pages: DocumentPage[];
  activePageIndex: number;
  onSelectPage: (index: number) => void;
  onUpdatePage: (index: number, patch: Partial<DocumentPage>) => void;
  onAddPage: () => void;
  onDuplicatePage: (index: number) => void;
  onDeletePage: (index: number) => void;
  onMovePage: (from: number, to: number) => void;
  onReflowAll: () => void;
}

export const PageEditorModal: React.FC<PageEditorModalProps> = ({
  open,
  onClose,
  pages,
  activePageIndex,
  onSelectPage,
  onUpdatePage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onMovePage,
  onReflowAll,
}) => {
  const activePage = pages[activePageIndex] || pages[0];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const wordCount = activePage?.text.trim()
    ? activePage.text.trim().split(/\s+/).length
    : 0;

  return (
    <AnimatePresence>
      {open && activePage && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/65 backdrop-blur-md no-print"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel rounded-2xl w-full max-w-5xl h-[min(86vh,760px)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Write & Organize Pages
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Use <span className="font-mono text-slate-300">#</span> for headings,{' '}
                  <span className="font-mono text-slate-300">##</span> for subheadings, and{' '}
                  <span className="font-mono text-slate-300">-</span> for bullets.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onReflowAll();
                    onClose();
                  }}
                  className="glass-btn px-3 py-1.5 rounded-lg text-xs font-medium text-slate-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Auto-Reflow to A4
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close editor"
                  className="w-8 h-8 rounded-lg glass-btn flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body split */}
            <div className="flex-1 flex flex-col md:flex-row min-h-0">
              {/* Page list */}
              <div className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-white/[0.07] flex flex-col min-h-0 max-h-44 md:max-h-none">
                <div className="p-3 border-b border-white/[0.06] flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300 tabular-nums">
                    {pages.length} {pages.length === 1 ? 'Page' : 'Pages'}
                  </span>
                  <button
                    type="button"
                    onClick={onAddPage}
                    className="text-xs text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New page
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
                  {pages.map((p, idx) => {
                    const selected = idx === activePageIndex;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectPage(idx)}
                        className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex items-center gap-2 cursor-pointer border ${
                          selected
                            ? 'bg-white/[0.11] border-sky-300/40 text-white'
                            : 'border-transparent hover:bg-white/[0.05] text-slate-300'
                        }`}
                      >
                        <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="text-xs truncate flex-1">
                          {p.title || `Page ${idx + 1}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editor textarea */}
              <div className="flex-1 flex flex-col min-w-0 min-h-0 p-4 gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={activePage.title}
                    onChange={(e) => onUpdatePage(activePageIndex, { title: e.target.value })}
                    placeholder="Page title"
                    className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-black/30 border border-white/10 text-sm font-medium text-white placeholder:text-slate-500 focus:border-sky-300/50 focus:outline-none"
                  />

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onMovePage(activePageIndex, activePageIndex - 1)}
                      disabled={activePageIndex === 0}
                      title="Move page up"
                      className="w-8 h-8 rounded-lg glass-btn flex items-center justify-center text-slate-300 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMovePage(activePageIndex, activePageIndex + 1)}
                      disabled={activePageIndex >= pages.length - 1}
                      title="Move page down"
                      className="w-8 h-8 rounded-lg glass-btn flex items-center justify-center text-slate-300 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicatePage(activePageIndex)}
                      title="Duplicate page"
                      className="w-8 h-8 rounded-lg glass-btn flex items-center justify-center text-slate-300 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePage(activePageIndex)}
                      disabled={pages.length <= 1}
                      title="Delete page"
                      className="w-8 h-8 rounded-lg glass-btn flex items-center justify-center text-rose-300 disabled:opacity-35 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <textarea
                  value={activePage.text}
                  onChange={(e) => onUpdatePage(activePageIndex, { text: e.target.value })}
                  placeholder="Type or paste assignment text for this A4 page..."
                  className="flex-1 w-full p-4 rounded-xl bg-black/30 border border-white/10 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 resize-none focus:border-sky-300/50 focus:outline-none"
                />

                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="tabular-nums">
                    {wordCount} words · {activePage.text.length} characters
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-1.5 rounded-lg bg-white text-slate-950 font-semibold hover:bg-slate-100 cursor-pointer transition-colors"
                  >
                    Done Editing
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
