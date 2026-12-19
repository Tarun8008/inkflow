import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  Download,
  Film,
  FileText,
  HelpCircle,
  Loader2,
  Square,
  Video,
  Volume2,
} from 'lucide-react';
import {
  AIExplanationResult,
  DocumentPage,
  StudioSettings,
  VideoExportOptions,
  VideoFormat,
  VideoResolution,
  VideoSourceMode,
  VoiceName,
} from '../types';
import {
  generateSinglePageExplainerVideo,
  MAX_VIDEO_DURATION_SEC,
  VideoProgress,
} from '../lib/videoExporter';
import { formatExactTextForSpeech } from '../lib/speechFormatter';

interface VideoStudioViewProps {
  pages: DocumentPage[];
  activePageIndex: number;
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onApplyToStudio: (title: string, text: string) => void;
}

const DURATION_PRESETS = [30, 60, 90, 120, 180];
const VOICES: Array<{ id: VoiceName; label: string }> = [
  { id: 'Kore', label: 'Kore · Clear' },
  { id: 'Puck', label: 'Puck · Warm' },
  { id: 'Charon', label: 'Charon · Deep' },
  { id: 'Fenrir', label: 'Fenrir · Crisp' },
  { id: 'Zephyr', label: 'Zephyr · Calm' },
];

export const VideoStudioView: React.FC<VideoStudioViewProps> = ({
  pages,
  activePageIndex,
  settings,
  onUpdateSettings,
  onApplyToStudio,
}) => {
  const abortRef = useRef<AbortController | null>(null);
  const activePage = pages[activePageIndex] || pages[0];

  const [sourceMode, setSourceMode] = useState<VideoSourceMode>('question');
  const [questionInput, setQuestionInput] = useState(
    'Explain the working of a half-wave rectifier with a 470 µF filter capacitor and show AIM, THEORY, OBSERVATIONS, and RESULT.'
  );
  const [voice, setVoice] = useState<VoiceName>('Kore');
  const [options, setOptions] = useState<VideoExportOptions>({
    format: 'studio16x9',
    resolution: '720p',
    fps: 30,
    targetDurationSec: 60,
    showPenCursor: true,
    showCaptions: true,
    includeVoiceAudio: true,
  });

  const [aiResult, setAiResult] = useState<AIExplanationResult | null>(null);
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [progress, setProgress] = useState<VideoProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputExt, setOutputExt] = useState('webm');
  const [outputDurationSec, setOutputDurationSec] = useState<number | null>(null);
  const [outputSizeMb, setOutputSizeMb] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGenerateScript = async (): Promise<AIExplanationResult | null> => {
    setError(null);
    setIsGeneratingScript(true);
    setStatusLabel('Solving & writing exact 1-page answer…');

    try {
      const resp = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: sourceMode,
          question: sourceMode === 'question' ? questionInput : undefined,
          pageText: sourceMode === 'page' ? activePage?.text : undefined,
          maxDurationSec: Math.min(MAX_VIDEO_DURATION_SEC, options.targetDurationSec),
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not generate AI explanation.');
      }

      const result = data as AIExplanationResult;
      setAiResult(result);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate explanation.';
      setError(msg);
      return null;
    } finally {
      setIsGeneratingScript(false);
      setStatusLabel(null);
    }
  };

  const handleCreateVideo = async () => {
    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
      setOutputUrl(null);
      setOutputSizeMb(null);
      setOutputDurationSec(null);
    }
    setError(null);

    let activeExplanation = aiResult;

    // For Type a Question mode, ensure AI solves it first if not generated yet
    if (sourceMode === 'question' && !activeExplanation) {
      activeExplanation = await handleGenerateScript();
      if (!activeExplanation) return;
    }

    const finalTitle =
      activeExplanation?.title ||
      (sourceMode === 'page' ? activePage?.title || `Page ${activePageIndex + 1}` : 'Solution');
    const finalText =
      activeExplanation?.handwrittenText ||
      (sourceMode === 'page' ? activePage?.text || '' : '');

    if (!finalText.trim()) {
      setError('Please enter a question or select a page containing text.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRecording(true);

    let audioBase64: string | null = null;
    let audioMimeType = 'audio/wav';

    try {
      // Optional real Gemini TTS audio voiceover reading exact numbers & special characters
      if (options.includeVoiceAudio) {
        setStatusLabel('Generating AI voiceover reading exact numbers & symbols…');
        const spokenScript =
          activeExplanation?.fullNarration?.trim() || formatExactTextForSpeech(finalText);

        const ttsResp = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: spokenScript.slice(0, 3000),
            voice,
          }),
          signal: controller.signal,
        });

        const ttsData = await ttsResp.json();
        if (!ttsResp.ok) {
          throw new Error(ttsData?.error || 'Could not generate AI voiceover audio.');
        }
        audioBase64 = ttsData.audioBase64;
        audioMimeType = ttsData.mimeType || 'audio/wav';
      }

      setStatusLabel(null);
      setProgress({
        percent: 0,
        elapsedSec: 0,
        totalSec: Math.min(MAX_VIDEO_DURATION_SEC, options.targetDurationSec),
        stage: 'Starting 1-page AI animation recorder…',
      });

      const result = await generateSinglePageExplainerVideo(
        {
          title: finalTitle,
          text: finalText,
          pageIndex: activePageIndex,
          steps: activeExplanation?.steps,
          audioBase64,
          audioMimeType,
        },
        settings,
        {
          ...options,
          targetDurationSec: Math.min(MAX_VIDEO_DURATION_SEC, options.targetDurationSec),
        },
        controller.signal,
        (p) => setProgress(p)
      );

      setOutputUrl(result.url);
      setOutputExt(result.extension);
      setOutputDurationSec(result.durationSec);
      setOutputSizeMb((result.blob.size / (1024 * 1024)).toFixed(2));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate video.';
      if (!msg.toLowerCase().includes('cancelled')) {
        setError(msg);
      }
    } finally {
      setIsRecording(false);
      setStatusLabel(null);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleDownload = () => {
    if (!outputUrl) return;
    const a = document.createElement('a');
    a.href = outputUrl;
    a.download = `inkflow-ai-explainer.${outputExt}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="max-w-6xl mx-auto w-full px-4 sm:px-8 py-8 flex flex-col gap-7">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
            AI Explainer Video Studio
          </h1>
          <p className="text-sm text-slate-400 mt-2 max-w-2xl leading-relaxed">
            Create a narrated handwritten animation video for <span className="text-slate-200 font-medium">1 single A4 page</span> or <span className="text-slate-200 font-medium">type any question</span>. Exact numbers and special characters are written accurately and spoken clearly—strictly up to 3 minutes.
          </p>
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
          1 Page Only · Max 3:00 (180s)
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 flex flex-col gap-5">
          {/* Source mode: Type a Question vs 1 Single Page */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-slate-300">Video Source</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/30 border border-white/[0.07]">
              <button
                type="button"
                onClick={() => {
                  setSourceMode('question');
                  setAiResult(null);
                }}
                className={`py-2 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  sourceMode === 'question'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Type a Question
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceMode('page');
                  setAiResult(null);
                }}
                className={`py-2 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  sourceMode === 'page'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                1 Page ({activePageIndex + 1})
              </button>
            </div>
          </div>

          {sourceMode === 'question' ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-300">
                Enter your question
              </span>
              <textarea
                value={questionInput}
                onChange={(e) => {
                  setQuestionInput(e.target.value);
                  setAiResult(null);
                }}
                rows={4}
                placeholder="Type any math, physics, science, or assignment question (numbers & symbols supported)…"
                className="w-full p-3 rounded-xl bg-black/35 border border-white/10 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 resize-none focus:border-sky-300/50 focus:outline-none"
              />
            </div>
          ) : (
            <div className="rounded-xl p-3.5 bg-black/25 border border-white/[0.08] flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white truncate">
                  {activePage?.title || `Page ${activePageIndex + 1}`}
                </span>
                <span className="font-mono text-[11px] text-slate-400 shrink-0">
                  {activePage?.text.length || 0} ch
                </span>
              </div>
              <p className="text-[11px] text-slate-400 line-clamp-3 whitespace-pre-wrap leading-relaxed">
                {activePage?.text || 'This page is empty.'}
              </p>
            </div>
          )}

          {/* Quick Record vs Lined vs Plain A4 selector */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-slate-300">Sheet Style</span>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/30 border border-white/[0.07]">
              <button
                type="button"
                onClick={() => onUpdateSettings({ paperId: 'record' })}
                className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  settings.paperId === 'record'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Record
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ paperId: 'ruled' })}
                className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  settings.paperId !== 'blank' && settings.paperId !== 'record'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Lined A4
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ paperId: 'blank' })}
                className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  settings.paperId === 'blank'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Plain A4
              </button>
            </div>
          </div>

          {/* Max 3 min duration selector */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">Max Video Length</span>
              <span className="font-mono tabular-nums text-sky-200">
                {options.targetDurationSec >= 60
                  ? `${(options.targetDurationSec / 60).toFixed(options.targetDurationSec % 60 === 0 ? 0 : 1)} min`
                  : `${options.targetDurationSec}s`}
                {' '}(cap 3 min)
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
              {DURATION_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, targetDurationSec: sec }))}
                  className={`py-1.5 rounded-md font-mono text-[11px] tabular-nums cursor-pointer transition-colors ${
                    options.targetDurationSec === sec
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sec === 180 ? '3m' : sec === 120 ? '2m' : sec === 60 ? '1m' : `${sec}s`}
                </button>
              ))}
            </div>
          </div>

          {/* Frame, Resolution & FPS */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] text-slate-400">Frame</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
                {(
                  [
                    { id: 'studio16x9', label: '16:9' },
                    { id: 'portrait', label: 'A4' },
                  ] as Array<{ id: VideoFormat; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, format: item.id }))}
                    className={`py-1.5 rounded-md font-mono text-[11px] cursor-pointer transition-colors ${
                      options.format === item.id
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] text-slate-400">Quality</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
                {(['720p', '1080p'] as VideoResolution[]).map((res) => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, resolution: res }))}
                    className={`py-1.5 rounded-md font-mono text-[11px] cursor-pointer transition-colors ${
                      options.resolution === res
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {res}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Voiceover controls */}
          <div className="pt-2 border-t border-white/[0.07] flex flex-col gap-3">
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span className="flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-sky-200" />
                AI Voice Explanation (reads numbers & symbols)
              </span>
              <input
                type="checkbox"
                checked={options.includeVoiceAudio}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, includeVoiceAudio: e.target.checked }))
                }
                className="accent-sky-400 w-4 h-4 cursor-pointer"
              />
            </label>

            {options.includeVoiceAudio && (
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value as VoiceName)}
                className="w-full px-3 py-2 rounded-lg bg-black/35 border border-white/10 text-xs text-slate-100 focus:border-sky-300/50 focus:outline-none"
              >
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id} className="bg-slate-900">
                    {v.label}
                  </option>
                ))}
              </select>
            )}

            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Show step-by-step captions</span>
              <input
                type="checkbox"
                checked={options.showCaptions}
                onChange={(e) => setOptions((o) => ({ ...o, showCaptions: e.target.checked }))}
                className="accent-sky-400 w-4 h-4 cursor-pointer"
              />
            </label>
          </div>

          {/* Buttons */}
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              disabled={isGeneratingScript || isRecording}
              onClick={handleGenerateScript}
              className="w-full py-2.5 rounded-xl glass-btn text-xs font-medium text-white flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isGeneratingScript ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              {aiResult ? 'Regenerate AI Answer & Script' : 'Step 1: Prepare Answer & Script'}
            </button>

            {!isRecording ? (
              <button
                type="button"
                disabled={isGeneratingScript}
                onClick={handleCreateVideo}
                className="w-full py-3 rounded-xl bg-white text-slate-950 hover:bg-slate-100 active:scale-[0.98] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-[0_0_28px_rgba(255,255,255,0.16)] disabled:opacity-50"
              >
                <Film className="w-4 h-4" />
                Generate AI Animation Video
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCancel}
                className="w-full py-3 rounded-xl glass-btn border border-rose-400/40 text-rose-200 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop & Cancel
              </button>
            )}
          </div>

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/25 rounded-lg p-3 leading-relaxed">
              {error}
            </p>
          )}
        </div>

        {/* Right Stage: Script Review + Video Player */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Generated Video Output */}
          <div className="glass-panel rounded-2xl p-6 min-h-[360px] flex flex-col items-center justify-center gap-5">
            {outputUrl ? (
              <>
                <div className="w-full rounded-xl overflow-hidden bg-black/60 border border-white/10 shadow-2xl">
                  <video
                    src={outputUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full max-h-[440px] object-contain mx-auto"
                  />
                </div>
                <div className="w-full flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {outputExt.toUpperCase()} · {options.resolution}
                    {outputDurationSec ? ` · ${Math.round(outputDurationSec)}s` : ''}
                    {outputSizeMb ? ` · ${outputSizeMb} MB` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="px-5 py-2.5 rounded-xl bg-white text-slate-950 hover:bg-slate-100 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Download Video
                  </button>
                </div>
              </>
            ) : (isRecording || isGeneratingScript) ? (
              <div className="w-full max-w-md flex flex-col items-center text-center gap-4 py-8">
                <div className="w-14 h-14 rounded-2xl glass-btn flex items-center justify-center text-sky-200">
                  {statusLabel ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <Video className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {statusLabel || progress?.stage || 'Rendering video…'}
                  </h2>
                  {progress && !statusLabel && (
                    <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                      {progress.percent}% · {Math.floor(progress.elapsedSec)}s / {Math.floor(progress.totalSec)}s
                    </p>
                  )}
                </div>
                {progress && !statusLabel && (
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <motion.div
                      className="h-full bg-gradient-to-r from-sky-400 to-white rounded-full"
                      animate={{ width: `${progress.percent}%` }}
                      transition={{ duration: 0.15 }}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center text-center max-w-md gap-3 py-10">
                <div className="w-14 h-14 rounded-2xl glass-subtle flex items-center justify-center text-slate-400">
                  <Film className="w-6 h-6" />
                </div>
                <h2 className="font-display text-lg font-semibold text-white">
                  1-Page AI Animated Explanation
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Type a question or pick your active A4 page. Inkflow prepares the exact answer with all numbers and special symbols, generates spoken narration, and records an animated A4 video (max 3 minutes).
                </p>
              </div>
            )}
          </div>

          {/* Generated exact answer & narration preview */}
          {aiResult && (
            <div className="glass-surface rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">{aiResult.title}</h3>
                  <p className="text-[11px] text-slate-400">
                    Exact single-page answer · {aiResult.steps.length} animated steps
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onApplyToStudio(aiResult.title, aiResult.handwrittenText)}
                  className="glass-btn px-3 py-1.5 rounded-lg text-xs font-medium text-sky-200 flex items-center gap-1.5 cursor-pointer"
                >
                  Open Answer in Studio
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-slate-400">Exact Handwritten A4 Text</span>
                  <textarea
                    value={aiResult.handwrittenText}
                    onChange={(e) =>
                      setAiResult({ ...aiResult, handwrittenText: e.target.value })
                    }
                    rows={8}
                    className="p-3 rounded-xl bg-black/30 border border-white/10 text-xs font-mono leading-relaxed text-slate-100 resize-none focus:border-sky-300/40 focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-slate-400">
                    Spoken Narration (numbers & symbols read aloud)
                  </span>
                  <textarea
                    value={aiResult.fullNarration}
                    onChange={(e) =>
                      setAiResult({ ...aiResult, fullNarration: e.target.value })
                    }
                    rows={8}
                    className="p-3 rounded-xl bg-black/30 border border-white/10 text-xs leading-relaxed text-slate-200 resize-none focus:border-sky-300/40 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
