import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { ArrowUp, ChevronDown } from 'lucide-react';
import { AppTab, DocumentPage, StudioSettings } from '../types';
import { BASE_CANVAS_HEIGHT, BASE_CANVAS_WIDTH } from '../constants/presets';
import {
  buildPageLayout,
  ensureFontLoaded,
  loadRecordSheetImage,
  renderHandwrittenPage,
} from '../lib/handwritingRenderer';
import { InkflowLogo3D } from './InkflowLogo3D';

interface HomeViewProps {
  firstPage: DocumentPage;
  settings: StudioSettings;
  pageCount: number;
  isIntroVisible?: boolean;
  onEnter: (tab: AppTab) => void;
}

const PREVIEW_SCALE = 0.6;

const TERMS_SECTIONS = [
  {
    title: '1. Use of Inkflow',
    body: 'Inkflow lets you transform typed notes, uploaded documents, and single-page prompts into realistic A4 handwriting previews, printable PDFs, and narrated diagram videos. Use the app responsibly for lawful personal, academic, or creative work.',
  },
  {
    title: '2. Your Documents & Privacy',
    body: 'Your handwriting pages, styles, and sheet preferences are stored locally in your browser. When you request an AI explanation or voiceover inside Video Studio, only the specific page text or question you submit is sent to generate the script, diagram, and narration audio.',
  },
  {
    title: '3. AI-Generated Content',
    body: 'Explainer scripts, diagrams, numeric readings, and voiceovers are generated automatically to assist learning and presentation. Always review calculations, formulas, and final outputs before submitting or printing formal records.',
  },
  {
    title: '4. Intellectual Property',
    body: 'You retain full ownership of all text, files, and documents you upload or create inside Inkflow. Do not upload copyrighted material or confidential records you do not have permission to process.',
  },
  {
    title: '5. Availability & Limits',
    body: 'Video Studio supports single-page or single-question explainer videos up to 3 minutes in length. Features may update periodically to improve quality, export fidelity, and performance.',
  },
];

export const HomeView: React.FC<HomeViewProps> = ({
  firstPage,
  settings,
  pageCount,
  isIntroVisible = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let rafId = 0;

    const startPreview = async () => {
      await Promise.all([
        ensureFontLoaded(settings.styleId, settings.paperId),
        loadRecordSheetImage(),
      ]);
      if (cancelled || !canvasRef.current) return;

      const canvas = canvasRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.round(BASE_CANVAS_WIDTH * PREVIEW_SCALE);
      const height = Math.round(BASE_CANVAS_HEIGHT * PREVIEW_SCALE);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = '100%';
      canvas.style.height = 'auto';

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const layout = buildPageLayout(firstPage.text, 0, settings);
      const writeDurationMs = 9000;
      const startTime = performance.now();

      const drawFrame = (now: number) => {
        if (cancelled) return;
        const elapsed = Math.max(0, now - startTime);
        const progress = Math.min(1, elapsed / writeDurationMs);

        renderHandwrittenPage(ctx, layout, settings, 0, Math.max(1, pageCount), {
          progress,
          scale: PREVIEW_SCALE,
          showPenCursor: progress < 1,
        });

        if (progress < 1) {
          rafId = requestAnimationFrame(drawFrame);
        }
      };

      rafId = requestAnimationFrame(drawFrame);
    };

    startPreview();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [firstPage.text, settings, pageCount]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToTerms = () => {
    document.getElementById('terms')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="w-full flex flex-col">
      {/* Section 1: Pure, option-free Inkflow hero */}
      <section className="relative min-h-[calc(100vh-4rem)] max-w-[1320px] w-full mx-auto px-6 sm:px-10 lg:px-12 py-12 lg:py-16 flex flex-col justify-between">
        <div className="flex-1 flex flex-col lg:flex-row items-center justify-between gap-14 lg:gap-16">
          <div className="flex-1 max-w-[560px] w-full flex flex-col items-start">
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col sm:flex-row items-start sm:items-center gap-5 sm:gap-6 w-full"
            >
              <div className="w-[152px] h-[152px] sm:w-[178px] sm:h-[178px] shrink-0 rounded-2xl bg-[radial-gradient(circle_at_50%_46%,rgba(37,99,235,0.22),rgba(6,7,11,0)_72%)]">
                {!isIntroVisible && <InkflowLogo3D variant="hero" />}
              </div>

              <h1 className="font-display text-6xl sm:text-7xl lg:text-[88px] font-semibold tracking-[-0.045em] leading-[0.94] text-white">
                Inkflow
              </h1>
            </motion.div>

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="mt-7 text-base sm:text-lg leading-relaxed text-slate-300/90 max-w-[440px]"
            >
              Realistic A4 handwriting, live pen animation, diagram explainer videos, and
              print-ready PDF export.
            </motion.p>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[390px] lg:max-w-[420px] shrink-0"
          >
            <div className="glass-panel rounded-2xl p-3">
              <div className="relative rounded-lg overflow-hidden a4-shadow bg-white">
                <canvas ref={canvasRef} className="block w-full h-auto" />
              </div>
            </div>
          </motion.div>
        </div>

        {/* Quiet scroll cue leading into Terms & Conditions */}
        <div className="pt-8 flex justify-center">
          <button
            type="button"
            onClick={scrollToTerms}
            className="inline-flex flex-col items-center gap-1 text-[11px] uppercase tracking-[0.2em] text-slate-500 hover:text-slate-200 transition-colors cursor-pointer"
          >
            <span>Terms &amp; Conditions</span>
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Section 2: Continuous flow down to Terms & Conditions */}
      <section
        id="terms"
        className="w-full border-t border-white/[0.08] bg-gradient-to-b from-transparent via-black/25 to-black/45"
      >
        <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-24">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col gap-3 pb-10 border-b border-white/[0.08]"
          >
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
              Terms &amp; Conditions
            </h2>
            <p className="text-sm text-slate-400">
              Effective December 2026 · Last updated for Inkflow Web Studio
            </p>
          </motion.div>

          <div className="divide-y divide-white/[0.07]">
            {TERMS_SECTIONS.map((item, idx) => (
              <motion.article
                key={item.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.45, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                className="py-7 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-8"
              >
                <h3 className="md:col-span-4 text-sm font-medium text-white">
                  {item.title}
                </h3>
                <p className="md:col-span-8 text-sm leading-relaxed text-slate-300/85">
                  {item.body}
                </p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3: Unified seamless Footer */}
      <footer className="w-full border-t border-white/[0.08] bg-black/50">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-12 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-semibold tracking-tight text-white">
              Inkflow
            </span>
            <span className="text-slate-600">·</span>
            <span>A4 Handwriting &amp; Video Studio</span>
          </div>

          <div className="flex items-center gap-6">
            <span>© 2026 Inkflow. All rights reserved.</span>
            <button
              type="button"
              onClick={scrollToTop}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Back to top
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
