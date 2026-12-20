import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { InkflowLogo3D } from './components/InkflowLogo3D';
import { A4CanvasStage } from './components/A4CanvasStage';
import { ControlSidebar } from './components/ControlSidebar';
import { PageEditorModal } from './components/PageEditorModal';
import { BatchImportView } from './components/BatchImportView';
import { VideoStudioView } from './components/VideoStudioView';
import { ExportView } from './components/ExportView';
import { DEFAULT_SETTINGS, HANDWRITING_STYLES, INITIAL_PAGES } from './constants/presets';
import { exportDocumentToPdf } from './lib/documentExporter';
import { reflowTextToA4Pages } from './lib/documentParser';
import { AppTab, DocumentPage, StudioSettings } from './types';

const STORAGE_KEY_SETTINGS = 'inkflow_settings_v2';
const STORAGE_KEY_PAGES = 'inkflow_pages_v2';
const STORAGE_KEY_TITLE = 'inkflow_title_v2';

function loadSavedSettings(): StudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    const validStyleId =
      parsed.styleId && HANDWRITING_STYLES.some((s) => s.id === parsed.styleId)
        ? parsed.styleId
        : DEFAULT_SETTINGS.styleId;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      styleId: validStyleId,
      header: { ...DEFAULT_SETTINGS.header, ...(parsed.header || {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadSavedPages(): DocumentPage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PAGES);
    if (!raw) return INITIAL_PAGES;
    const parsed = JSON.parse(raw) as DocumentPage[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_PAGES;
  } catch {
    return INITIAL_PAGES;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [showIntro, setShowIntro] = useState(true);
  const [settings, setSettings] = useState<StudioSettings>(loadSavedSettings);
  const [pages, setPages] = useState<DocumentPage[]>(loadSavedPages);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [documentTitle, setDocumentTitle] = useState<string>(
    () => localStorage.getItem(STORAGE_KEY_TITLE) || 'Lab Record — Expt 01'
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Auto-transition from the 3D Inkflow logo intro straight into the Home page
  useEffect(() => {
    if (!showIntro) return;
    const timer = window.setTimeout(() => {
      setShowIntro(false);
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [showIntro]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 3200);
  }, []);

  // Persist locally so work survives page reloads
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PAGES, JSON.stringify(pages));
    } catch {
      // Ignore quota errors if very large documents exceed storage quota
    }
  }, [pages]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_TITLE, documentTitle);
    } catch {
      // Ignore
    }
  }, [documentTitle]);

  // Keep active page index within bounds when pages are deleted/replaced
  useEffect(() => {
    if (activePageIndex >= pages.length) {
      setActivePageIndex(Math.max(0, pages.length - 1));
    }
  }, [pages.length, activePageIndex]);

  const handleUpdateSettings = useCallback((patch: Partial<StudioSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdatePage = useCallback((index: number, patch: Partial<DocumentPage>) => {
    setPages((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }, []);

  const handleAddPage = useCallback(() => {
    const newPage: DocumentPage = {
      id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `Page ${pages.length + 1}`,
      text: '',
      included: true,
    };
    setPages((prev) => [...prev, newPage]);
    setActivePageIndex(pages.length);
  }, [pages.length]);

  const handleDuplicatePage = useCallback((index: number) => {
    setPages((prev) => {
      const target = prev[index];
      if (!target) return prev;
      const copy: DocumentPage = {
        ...target,
        id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: `${target.title} (Copy)`,
      };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
    setActivePageIndex(index + 1);
  }, []);

  const handleDeletePage = useCallback((index: number) => {
    setPages((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== index);
    });
    setActivePageIndex((curr) => Math.max(0, curr >= index && curr > 0 ? curr - 1 : curr));
  }, []);

  const handleMovePage = useCallback((from: number, to: number) => {
    setPages((prev) => {
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setActivePageIndex(to);
  }, []);

  const handleReflowAll = useCallback(() => {
    const combined = pages
      .filter((p) => p.included)
      .map((p) => p.text.trim())
      .filter(Boolean)
      .join('\n\n');
    if (!combined) return;
    const reflowed = reflowTextToA4Pages(combined, settings, 'Sheet');
    setPages(reflowed);
    setActivePageIndex(0);
    showToast(`Reflowed into ${reflowed.length} A4 ${reflowed.length === 1 ? 'page' : 'pages'}.`);
  }, [pages, settings, showToast]);

  const handleQuickExportPdf = useCallback(async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportDocumentToPdf(pages, settings, documentTitle, 240);
      showToast(`Exported ${pages.filter((p) => p.included).length}-page A4 PDF.`);
    } catch {
      showToast('Could not export PDF. Check that at least one page is included.');
    } finally {
      setIsExportingPdf(false);
    }
  }, [isExportingPdf, pages, settings, documentTitle, showToast]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen flex flex-col text-slate-100">
        <AmbientBackdrop paused={activeTab === 'video'} />

        <Header
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onQuickExportPdf={handleQuickExportPdf}
          isExportingPdf={isExportingPdf}
        />

        <main className="flex-1 flex flex-col">
          <AnimatePresence mode="wait">
            {activeTab === 'home' && (
              <motion.section
                key="view-home"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 flex flex-col justify-center"
              >
                <HomeView
                  firstPage={pages[0]}
                  settings={settings}
                  pageCount={pages.length}
                  isIntroVisible={showIntro}
                  onEnter={setActiveTab}
                />
              </motion.section>
            )}

            {activeTab === 'studio' && (
              <motion.section
                key="view-studio"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col lg:flex-row gap-6 items-stretch"
              >
                <A4CanvasStage
                  pages={pages}
                  activePageIndex={activePageIndex}
                  onSelectPage={setActivePageIndex}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onOpenEditor={() => setEditorOpen(true)}
                  onAddPage={handleAddPage}
                />

                <ControlSidebar
                  settings={settings}
                  onChange={handleUpdateSettings}
                  onReflowAll={handleReflowAll}
                  totalPages={pages.length}
                />
              </motion.section>
            )}

            {activeTab === 'import' && (
              <motion.section
                key="view-import"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 flex flex-col"
              >
                <BatchImportView
                  pages={pages}
                  settings={settings}
                  onReplacePages={(next) => {
                    setPages(next);
                    setActivePageIndex(0);
                  }}
                  onAppendPages={(next) => setPages((prev) => [...prev, ...next])}
                  onUpdatePage={handleUpdatePage}
                  onDeletePage={handleDeletePage}
                  onOpenStudio={() => setActiveTab('studio')}
                />
              </motion.section>
            )}

            {activeTab === 'video' && (
              <motion.section
                key="view-video"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 flex flex-col"
              >
                <VideoStudioView
                  pages={pages}
                  activePageIndex={activePageIndex}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onApplyToStudio={(title, text) => {
                    const newPage: DocumentPage = {
                      id: `ai-${Date.now()}`,
                      title,
                      text,
                      included: true,
                    };
                    setPages((prev) => {
                      const next = [...prev, newPage];
                      setActivePageIndex(next.length - 1);
                      return next;
                    });
                    setActiveTab('studio');
                    showToast('Added AI exact answer as a new A4 page.');
                  }}
                />
              </motion.section>
            )}

            {activeTab === 'export' && (
              <motion.section
                key="view-export"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 flex flex-col"
              >
                <ExportView
                  pages={pages}
                  activePageIndex={activePageIndex}
                  settings={settings}
                  documentTitle={documentTitle}
                  onChangeTitle={setDocumentTitle}
                />
              </motion.section>
            )}
          </AnimatePresence>
        </main>

        <PageEditorModal
          open={editorOpen}
          onClose={() => setEditorOpen(false)}
          pages={pages}
          activePageIndex={activePageIndex}
          onSelectPage={setActivePageIndex}
          onUpdatePage={handleUpdatePage}
          onAddPage={handleAddPage}
          onDuplicatePage={handleDuplicatePage}
          onDeletePage={handleDeletePage}
          onMovePage={handleMovePage}
          onReflowAll={handleReflowAll}
        />

        {/* Full-screen 3D Inkflow Logo Opening Reveal */}
        <AnimatePresence>
          {showIntro && (
            <motion.div
              key="inkflow-3d-intro"
              initial={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 1.04 }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => setShowIntro(false)}
              className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#06070b] cursor-pointer overflow-hidden"
            >
              {/* Soft radial cobalt halo behind the 3D scene */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 44%, rgba(30, 74, 180, 0.24) 0%, rgba(12, 22, 54, 0.14) 34%, rgba(6, 7, 11, 0) 68%)',
                }}
              />

              {/* Dedicated full-stage 3D WebGL mount (no backdrop-filter over canvas) */}
              <div className="relative w-full max-w-[560px] h-[360px] sm:h-[420px]">
                <InkflowLogo3D variant="intro" />
              </div>

              {/* Crisp rising Inkflow display title */}
              <motion.div
                initial={{ opacity: 0, y: 20, letterSpacing: '0.18em' }}
                animate={{ opacity: 1, y: 0, letterSpacing: '-0.03em' }}
                transition={{ duration: 0.85, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="relative -mt-4 text-center px-6"
              >
                <div className="font-display text-5xl sm:text-7xl font-semibold text-white">
                  Inkflow
                </div>
                <motion.p
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className="mt-2.5 text-xs sm:text-sm uppercase tracking-[0.26em] text-sky-200/75"
                >
                  A4 Handwriting &amp; Video Studio
                </motion.p>
              </motion.div>

              {/* Solid rgba control (zero backdrop-filter over WebGL) */}
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.75 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowIntro(false);
                }}
                className="relative mt-8 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-slate-950 bg-slate-100 hover:bg-white transition-colors cursor-pointer"
              >
                Enter Inkflow
                <ArrowRight className="w-3.5 h-3.5" />
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quiet liquid glass toast feedback */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 glass-panel rounded-xl px-4 py-2.5 text-xs font-medium text-white shadow-2xl no-print whitespace-nowrap"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
