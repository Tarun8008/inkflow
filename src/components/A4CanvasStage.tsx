import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BASE_CANVAS_HEIGHT, BASE_CANVAS_WIDTH } from '../constants/presets';
import { DocumentPage, StudioSettings } from '../types';
import {
  buildPageLayout,
  ensureFontLoaded,
  renderHandwrittenPage,
} from '../lib/handwritingRenderer';
import { formatExactTextForSpeech } from '../lib/speechFormatter';

interface A4CanvasStageProps {
  pages: DocumentPage[];
  activePageIndex: number;
  onSelectPage: (index: number) => void;
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onOpenEditor: () => void;
  onAddPage: () => void;
}

const SPEED_OPTIONS = [0.5, 1, 2, 4, 8];

export const A4CanvasStage: React.FC<A4CanvasStageProps> = ({
  pages,
  activePageIndex,
  onSelectPage,
  settings,
  onUpdateSettings,
  onOpenEditor,
  onAddPage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const autoTurnTimerRef = useRef<number | null>(null);
  const directionRef = useRef<number>(1);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const clearAutoTurn = useCallback(() => {
    if (autoTurnTimerRef.current !== null) {
      window.clearTimeout(autoTurnTimerRef.current);
      autoTurnTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearAutoTurn();
      stopSpeech();
    };
  }, [clearAutoTurn, stopSpeech]);

  const [fontReady, setFontReady] = useState(false);
  const [progress, setProgress] = useState(1); // 0..1 for current page
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [zoom, setZoom] = useState(1);

  const activePage = pages[activePageIndex] || pages[0];
  const totalPages = pages.length;

  // Ensure handwriting Google Font and Record Sheet background image are ready
  useEffect(() => {
    let alive = true;
    setFontReady(false);
    ensureFontLoaded(settings.styleId, settings.paperId).then(() => {
      if (alive) setFontReady(true);
    });
    return () => {
      alive = false;
    };
  }, [settings.styleId, settings.paperId]);

  // Deterministic character layout recomputed only when text/settings/font change
  const layout = useMemo(() => {
    if (!activePage) return null;
    return buildPageLayout(activePage.text, activePageIndex, settings);
    // fontReady ensures canvas re-measures once webfonts finish loading
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage?.text, activePageIndex, settings, fontReady]);

  // Draw current frame to crisp DPR canvas
  const drawFrame = useCallback(
    (prog: number, showCursor: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas || !layout) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(BASE_CANVAS_WIDTH * dpr);
      const targetH = Math.round(BASE_CANVAS_HEIGHT * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, targetW, targetH);
      renderHandwrittenPage(ctx, layout, settings, activePageIndex, totalPages, {
        progress: prog,
        scale: dpr,
        showPenCursor: showCursor,
      });
    },
    [layout, settings, activePageIndex, totalPages]
  );

  // Redraw immediately when progress, layout, or settings update
  useEffect(() => {
    drawFrame(progress, isPlaying || (progress > 0 && progress < 1));
  }, [drawFrame, progress, isPlaying]);

  // Smooth real-time writing animation loop
  useEffect(() => {
    if (!isPlaying || !layout) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTsRef.current = null;
      return;
    }

    const charsPerSecBase = 48; // comfortable realistic writing cadence at 1x
    const totalChars = Math.max(1, layout.totalChars);

    const step = (ts: number) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = Math.min(0.08, (ts - lastTsRef.current) / 1000);
      lastTsRef.current = ts;

      setProgress((prev) => {
        const delta = (dt * charsPerSecBase * speed) / totalChars;
        const next = prev + delta;
        if (next >= 1) {
          if (autoAdvance && activePageIndex < totalPages - 1) {
            // Brief natural beat before turning page
            clearAutoTurn();
            autoTurnTimerRef.current = window.setTimeout(() => {
              autoTurnTimerRef.current = null;
              directionRef.current = 1;
              onSelectPage(activePageIndex + 1);
              setProgress(0);
              setIsPlaying(true);
            }, 340);
          }
          setIsPlaying(false);
          return 1;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTsRef.current = null;
    };
  }, [isPlaying, layout, speed, autoAdvance, activePageIndex, totalPages, onSelectPage, clearAutoTurn]);

  const handleTogglePlay = () => {
    clearAutoTurn();
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (progress >= 0.999) {
        setProgress(0);
      }
      setIsPlaying(true);
    }
  };

  const handleReplay = () => {
    clearAutoTurn();
    setProgress(0);
    setIsPlaying(true);
  };

  const goPrev = () => {
    if (activePageIndex <= 0) return;
    clearAutoTurn();
    directionRef.current = -1;
    setIsPlaying(false);
    setProgress(1);
    onSelectPage(activePageIndex - 1);
  };

  const goNext = () => {
    if (activePageIndex >= totalPages - 1) return;
    clearAutoTurn();
    directionRef.current = 1;
    setIsPlaying(false);
    setProgress(1);
    onSelectPage(activePageIndex + 1);
  };

  const jumpToPage = (idx: number) => {
    if (idx === activePageIndex) return;
    clearAutoTurn();
    directionRef.current = idx > activePageIndex ? 1 : -1;
    setIsPlaying(false);
    setProgress(1);
    onSelectPage(idx);
  };

  const handleToggleReadAloud = () => {
    if (!('speechSynthesis' in window) || !activePage?.text.trim()) return;
    if (isSpeaking) {
      stopSpeech();
      return;
    }
    stopSpeech();
    const spoken = formatExactTextForSpeech(activePage.text);
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.rate = 0.96;
    utter.pitch = 1;
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const typedChars = layout ? Math.round(progress * layout.totalChars) : 0;

  return (
    <div className="flex flex-col flex-1 min-w-0 h-full gap-4">
      {/* Top stage toolbar — liquid glass */}
      <div className="glass-surface rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goPrev}
              disabled={activePageIndex === 0}
              aria-label="Previous page"
              className="w-8 h-8 rounded-lg glass-btn flex items-center justify-center text-slate-200 disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-xs tabular-nums text-slate-200 px-2 whitespace-nowrap">
              {activePageIndex + 1} / {totalPages}
            </span>
            <button
              type="button"
              onClick={goNext}
              disabled={activePageIndex >= totalPages - 1}
              aria-label="Next page"
              className="w-8 h-8 rounded-lg glass-btn flex items-center justify-center text-slate-200 disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <span className="hidden sm:inline text-white/15">|</span>

          {/* Instant Record / Lined / Plain A4 paper toggle */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg glass-subtle shrink-0">
            <button
              type="button"
              onClick={() => onUpdateSettings({ paperId: 'record' })}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                settings.paperId === 'record'
                  ? 'bg-white/16 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Record
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ paperId: 'ruled' })}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                settings.paperId !== 'blank' && settings.paperId !== 'record'
                  ? 'bg-white/16 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Lined
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ paperId: 'blank' })}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                settings.paperId === 'blank'
                  ? 'bg-white/16 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Plain
            </button>
          </div>

          <div className="hidden xl:flex items-center gap-2 text-xs text-slate-400 truncate">
            <span className="truncate max-w-[160px] text-slate-200 font-medium">
              {activePage?.title || `Page ${activePageIndex + 1}`}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              210 × 297 mm
            </span>
            {layout?.overflow && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300 font-medium whitespace-nowrap">
                  Overflow — reflow suggested
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleReadAloud}
            title="Read exact answer, numbers, and special characters aloud"
            className={`glass-btn px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              isSpeaking ? 'text-sky-200 border-sky-300/45' : 'text-slate-100'
            }`}
          >
            {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            {isSpeaking ? 'Stop Reading' : 'Read Exact'}
          </button>

          <div className="hidden md:flex items-center gap-1 glass-subtle rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
              aria-label="Zoom out"
              className="w-7 h-7 rounded-md flex items-center justify-center text-slate-300 hover:bg-white/10 cursor-pointer transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] tabular-nums text-slate-300 w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.1).toFixed(2))))}
              aria-label="Zoom in"
              className="w-7 h-7 rounded-md flex items-center justify-center text-slate-300 hover:bg-white/10 cursor-pointer transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenEditor}
            className="glass-btn px-3 py-1.5 rounded-lg text-xs font-medium text-slate-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Text
          </button>
        </div>
      </div>

      {/* Central A4 floating stage with 3D perspective page turns */}
      <div className="relative flex-1 min-h-[460px] flex items-center justify-center overflow-auto py-4 px-2">
        <div
          className="relative transition-transform duration-200 ease-out origin-top"
          style={{
            width: `min(100%, ${Math.round(540 * zoom)}px)`,
            perspective: '1800px',
          }}
        >
          <AnimatePresence mode="wait" custom={directionRef.current}>
            <motion.div
              key={`${activePage?.id || activePageIndex}`}
              custom={directionRef.current}
              initial={{
                opacity: 0,
                rotateY: directionRef.current > 0 ? 14 : -14,
                x: directionRef.current > 0 ? 48 : -48,
                scale: 0.96,
              }}
              animate={{
                opacity: 1,
                rotateY: 0,
                x: 0,
                scale: 1,
              }}
              exit={{
                opacity: 0,
                rotateY: directionRef.current > 0 ? -14 : 14,
                x: directionRef.current > 0 ? -48 : 48,
                scale: 0.96,
              }}
              transition={{
                duration: 0.42,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative rounded-[4px] overflow-hidden a4-shadow bg-[#f8f6f0]"
              style={{
                aspectRatio: `${BASE_CANVAS_WIDTH} / ${BASE_CANVAS_HEIGHT}`,
                transformStyle: 'preserve-3d',
              }}
            >
              <canvas
                ref={canvasRef}
                className="w-full h-full block"
                aria-label={`Handwritten A4 page ${activePageIndex + 1}`}
              />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Real-time animation transport bar */}
      <div className="glass-panel rounded-xl px-4 py-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Play / Pause / Replay */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="h-9 px-4 rounded-lg bg-white text-slate-950 hover:bg-slate-100 active:scale-[0.98] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all shadow-[0_0_20px_rgba(255,255,255,0.18)] whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              {isPlaying ? 'Pause' : progress >= 0.999 ? 'Animate Writing' : 'Resume'}
            </button>

            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay writing animation"
              className="h-9 w-9 rounded-lg glass-btn flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setProgress(1);
              }}
              className="h-9 px-3 rounded-lg glass-btn text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
            >
              Complete Page
            </button>
          </div>

          {/* Speed selector + auto advance */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 glass-subtle rounded-lg p-0.5">
              {SPEED_OPTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`px-2 py-1 rounded-md font-mono text-[11px] tabular-nums cursor-pointer transition-colors ${
                    speed === s
                      ? 'bg-white/18 text-white font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>

            {totalPages > 1 && (
              <label className="hidden sm:flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={(e) => setAutoAdvance(e.target.checked)}
                  className="accent-sky-400 w-3.5 h-3.5 rounded cursor-pointer"
                />
                Auto-turn
              </label>
            )}
          </div>
        </div>

        {/* Scrubber */}
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => {
              setIsPlaying(false);
              setProgress(Number(e.target.value) / 1000);
            }}
            aria-label="Writing progress scrubber"
            className="studio-slider flex-1"
          />
          <span className="font-mono text-[11px] tabular-nums text-slate-400 w-24 text-right whitespace-nowrap">
            {typedChars} / {layout?.totalChars ?? 0} ch
          </span>
        </div>

        {/* Multi-page filmstrip navigator */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-0.5 border-t border-white/[0.06]">
          {pages.map((p, idx) => {
            const active = idx === activePageIndex;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => jumpToPage(idx)}
                className={`relative px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  active
                    ? 'text-white bg-white/14 border border-white/25'
                    : p.included
                    ? 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] border border-transparent'
                    : 'text-slate-600 line-through border border-transparent'
                }`}
              >
                {String(idx + 1).padStart(2, '0')}
              </button>
            );
          })}

          <button
            type="button"
            onClick={onAddPage}
            title="Add blank page"
            className="px-2.5 py-1.5 rounded-md text-xs text-slate-300 hover:text-white glass-subtle flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Plus className="w-3 h-3" />
            Add Page
          </button>
        </div>
      </div>
    </div>
  );
};
