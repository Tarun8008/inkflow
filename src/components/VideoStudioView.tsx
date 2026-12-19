import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  Download,
  Film,
  FileText,
  HelpCircle,
  Loader2,
  Pause,
  Play,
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
import { buildFallbackDiagram, drawAnimatedDiagram } from '../lib/diagramRenderer';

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
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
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
    showDiagrams: true,
    diagramTheme: 'blueprint',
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

  // Live diagram preview animation state
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [previewProgress, setPreviewProgress] = useState(0.85);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resolve the active diagram (AI-generated spec or smart fallback built from current page/question)
  const activeDiagram = useMemo(() => {
    if (aiResult?.diagram && aiResult.diagram.nodes?.length > 0) {
      return aiResult.diagram;
    }
    const title = sourceMode === 'question' ? 'Concept Explanation' : activePage?.title || 'Lab Record';
    const text = sourceMode === 'question' ? questionInput : activePage?.text || '';
    return buildFallbackDiagram(title, text);
  }, [aiResult, sourceMode, questionInput, activePage]);

  // Continuous smooth live diagram preview loop (shows flowing pulses & live waveforms!)
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !options.showDiagrams) return;

    let rafId = 0;
    const startWall = performance.now();
    let localProg = previewProgress;
    let lastTs = performance.now();

    const draw = (ts: number) => {
      const dt = Math.min(0.08, (ts - lastTs) / 1000);
      lastTs = ts;
      const timeSec = (ts - startWall) / 1000;

      if (previewPlaying) {
        localProg += dt * 0.14;
        if (localProg > 1.15) localProg = 0;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = canvas.clientWidth || 560;
      const cssH = canvas.clientHeight || 300;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);
        drawAnimatedDiagram(ctx, activeDiagram, 0, 0, cssW, cssH, {
          progress: Math.min(1, localProg),
          totalSteps: aiResult?.steps.length || activeDiagram.nodes.length || 4,
          timeSec,
          theme: options.diagramTheme,
        });
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [activeDiagram, aiResult?.steps.length, options.diagramTheme, options.showDiagrams, previewPlaying, previewProgress]);

  const safeReadJson = async <T,>(resp: Response): Promise<T> => {
    const raw = await resp.text();
    const contentType = resp.headers.get('content-type') || '';
    if (!raw.trim()) {
      throw new Error('Server returned an empty response. Please try again.');
    }
    if (!contentType.includes('application/json') && raw.trim().startsWith('<')) {
      throw new Error(
        'The AI service returned an HTML page instead of JSON. Please wait a moment and try again.'
      );
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw new Error('Received an invalid response format from the server. Please try again.');
    }
  };

  const handleGenerateScript = async (): Promise<AIExplanationResult | null> => {
    setError(null);
    setIsGeneratingScript(true);
    setStatusLabel('Solving answer, narration & visual diagram…');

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

      const data = await safeReadJson<AIExplanationResult & { error?: string }>(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not generate AI explanation.');
      }

      setAiResult(data);
      setPreviewProgress(0);
      setPreviewPlaying(true);
      return data;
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

    let audioArrayBuffer: ArrayBuffer | null = null;
    let audioBase64: string | null = null;
    let audioMimeType = 'audio/wav';

    try {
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

        const ttsType = ttsResp.headers.get('content-type') || '';
        if (!ttsResp.ok) {
          const errData = await safeReadJson<{ error?: string }>(ttsResp).catch(() => ({
            error: `Voice generation failed (HTTP ${ttsResp.status}).`,
          }));
          throw new Error(errData?.error || 'Could not generate AI voiceover audio.');
        }

        if (ttsType.includes('audio/')) {
          audioArrayBuffer = await ttsResp.arrayBuffer();
          audioMimeType = ttsType;
        } else {
          const ttsData = await safeReadJson<{ audioBase64?: string; mimeType?: string; error?: string }>(ttsResp);
          if (!ttsData.audioBase64) {
            throw new Error(ttsData.error || 'Voice service returned no audio data.');
          }
          audioBase64 = ttsData.audioBase64;
          audioMimeType = ttsData.mimeType || 'audio/wav';
        }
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
          diagram: activeExplanation?.diagram || activeDiagram,
          audioArrayBuffer,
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
            Create a narrated handwritten animation video paired with <span className="text-slate-200 font-medium">live animated diagrams, circuit symbols, and waveforms</span> for <span className="text-slate-200 font-medium">1 single page</span> or <span className="text-slate-200 font-medium">any typed question</span>—up to 3 minutes.
          </p>
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
          1 Page · Diagrams + Voice · Max 3:00
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 flex flex-col gap-5">
          {/* Source mode */}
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
                placeholder="Type any circuit, physics, program, or lab record question…"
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

          {/* Frame, Resolution & Diagram Theme */}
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

          {/* Diagrams & Voiceover toggles */}
          <div className="pt-2 border-t border-white/[0.07] flex flex-col gap-3">
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Show animated explanation diagrams</span>
              <input
                type="checkbox"
                checked={options.showDiagrams}
                onChange={(e) => setOptions((o) => ({ ...o, showDiagrams: e.target.checked }))}
                className="accent-sky-400 w-4 h-4 cursor-pointer"
              />
            </label>

            {options.showDiagrams && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
                {(['blueprint', 'notebook'] as const).map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, diagramTheme: theme }))}
                    className={`py-1.5 rounded-md text-xs capitalize cursor-pointer transition-colors ${
                      options.diagramTheme === theme
                        ? 'bg-white/15 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {theme} diagrams
                  </button>
                ))}
              </div>
            )}

            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span className="flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-sky-200" />
                AI Voice Explanation (reads exact values)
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
              {aiResult ? 'Regenerate Answer, Diagram & Script' : 'Step 1: Prepare Answer & Diagram'}
            </button>

            {!isRecording ? (
              <button
                type="button"
                disabled={isGeneratingScript}
                onClick={handleCreateVideo}
                className="w-full py-3 rounded-xl bg-white text-slate-950 hover:bg-slate-100 active:scale-[0.98] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-[0_0_28px_rgba(255,255,255,0.16)] disabled:opacity-50"
              >
                <Film className="w-4 h-4" />
                Generate AI Explanation Video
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

        {/* Right Stage: Live Diagram Preview + Video Player + Script */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Generated Video Output */}
          {outputUrl ? (
            <div className="glass-panel rounded-2xl p-6 flex flex-col items-center gap-5">
              <div className="w-full rounded-xl overflow-hidden bg-black/60 border border-white/10 shadow-2xl">
                <video
                  src={outputUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full max-h-[460px] object-contain mx-auto"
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
            </div>
          ) : isRecording || isGeneratingScript ? (
            <div className="glass-panel rounded-2xl p-8 min-h-[340px] flex flex-col items-center justify-center text-center gap-4">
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
                <div className="w-full max-w-md h-2 rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    className="h-full bg-gradient-to-r from-sky-400 to-white rounded-full"
                    animate={{ width: `${progress.percent}%` }}
                    transition={{ duration: 0.15 }}
                  />
                </div>
              )}
            </div>
          ) : null}

          {/* Live Animated Diagram Preview Stage */}
          {options.showDiagrams && (
            <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <div>
                  <h2 className="text-xs font-semibold text-white">
                    Live Animated Diagram Preview
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Synced with your video explanation steps · {activeDiagram.nodes.length} nodes
                    {activeDiagram.waveforms?.length ? ` · ${activeDiagram.waveforms.length} waveforms` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewPlaying((p) => !p)}
                    className="glass-btn px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-100 flex items-center gap-1 cursor-pointer"
                  >
                    {previewPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                    {previewPlaying ? 'Pause' : 'Play'}
                  </button>
                </div>
              </div>

              <div className="w-full h-[310px] rounded-xl overflow-hidden">
                <canvas
                  ref={previewCanvasRef}
                  className="w-full h-full block"
                  aria-label="Live animated diagram preview"
                />
              </div>

              {/* Step jump buttons */}
              <div className="flex flex-wrap items-center gap-1.5 px-1">
                {(aiResult?.steps.length ? aiResult.steps : activeDiagram.nodes).map((item, idx, arr) => {
                  const lbl = 'label' in item ? item.label : `Step ${idx + 1}`;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setPreviewPlaying(false);
                        setPreviewProgress((idx + 0.92) / Math.max(1, arr.length));
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] glass-subtle text-slate-300 hover:text-white cursor-pointer transition-colors"
                    >
                      {idx + 1}. {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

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
                    rows={7}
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
                    rows={7}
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
