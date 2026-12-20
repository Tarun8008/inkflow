import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  Download,
  Film,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AIExplanationResult,
  DocumentPage,
  ExplanationStep,
  StudioSettings,
  VideoExportOptions,
  VideoFormat,
  VideoLanguage,
  VideoResolution,
  VideoSourceMode,
  VoiceName,
} from '../types';
import {
  generateSinglePageExplainerVideo,
  MAX_VIDEO_DURATION_SEC,
  VideoProgress,
} from '../lib/videoExporter';
import { parseUploadedFiles } from '../lib/documentParser';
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

const VIDEO_LANGUAGES: Array<{ id: VideoLanguage; label: string; native: string; bcp47: string }> = [
  { id: 'english', label: 'English', native: 'English', bcp47: 'en-US' },
  { id: 'telugu', label: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN' },
  { id: 'hindi', label: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN' },
  { id: 'tamil', label: 'Tamil', native: 'தமிழ்', bcp47: 'ta-IN' },
  { id: 'kannada', label: 'Kannada', native: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
];

interface SuggestedQuestion {
  label: string;
  text: string;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export const VideoStudioView: React.FC<VideoStudioViewProps> = ({
  pages,
  activePageIndex,
  settings,
  onUpdateSettings,
  onApplyToStudio,
}) => {
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewProgressRef = useRef(0.75);
  const renderPreviewRef = useRef<((timeSec: number) => void) | null>(null);

  const [sourceMode, setSourceMode] = useState<VideoSourceMode>('question');
  const [selectedPageIdx, setSelectedPageIdx] = useState(activePageIndex);
  const [questionInput, setQuestionInput] = useState('');
  const [topicInput, setTopicInput] = useState('');
  const [aiQuestions, setAiQuestions] = useState<SuggestedQuestion[]>([]);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);

  // Upload a File source state
  const [uploadedPages, setUploadedPages] = useState<DocumentPage[]>([]);
  const [uploadedPageIdx, setUploadedPageIdx] = useState(0);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isParsingUpload, setIsParsingUpload] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [voice, setVoice] = useState<VoiceName>('Kore');
  const [language, setLanguage] = useState<VideoLanguage>('english');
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

  // Live preview & browser voice read-aloud
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [scrubberPct, setScrubberPct] = useState(0.75);
  const [isSpeakingPreview, setIsSpeakingPreview] = useState(false);
  const [scriptView, setScriptView] = useState<'storyboard' | 'full'>('storyboard');

  // Keep selectedPageIdx in sync if page count shrinks
  useEffect(() => {
    if (selectedPageIdx >= pages.length) {
      setSelectedPageIdx(Math.max(0, pages.length - 1));
    }
  }, [pages.length, selectedPageIdx]);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      abortRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLoadAiQuestions = async (customTopic?: string) => {
    setIsLoadingQuestions(true);
    setError(null);
    try {
      const resp = await fetch('/api/ai/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: (customTopic ?? topicInput).trim() || undefined }),
      });
      const data = await safeReadJson<{ questions?: SuggestedQuestion[]; error?: string }>(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not load AI questions.');
      }
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        setAiQuestions(data.questions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI questions.');
    } finally {
      setIsLoadingQuestions(false);
    }
  };

  // Load fresh AI questions when Video Studio opens
  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoadingQuestions(true);
      try {
        const resp = await fetch('/api/ai/questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const raw = await resp.text();
        if (!active || !resp.ok || !raw.trim()) return;
        const data = JSON.parse(raw) as { questions?: SuggestedQuestion[] };
        if (active && Array.isArray(data.questions) && data.questions.length > 0) {
          setAiQuestions(data.questions);
        }
      } catch {
        // Silent initial prefetch failure; user can retry with AI Questions button
      } finally {
        if (active) setIsLoadingQuestions(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const currentProjectPage = pages[selectedPageIdx] || pages[0];
  const currentUploadPage = uploadedPages[uploadedPageIdx] || null;

  // Unified source resolution
  const activeSourceTitle = useMemo(() => {
    if (sourceMode === 'question') return 'Concept Explanation';
    if (sourceMode === 'upload') return currentUploadPage?.title || uploadedFileName || 'Uploaded File';
    return currentProjectPage?.title || `Page ${selectedPageIdx + 1}`;
  }, [sourceMode, currentUploadPage, uploadedFileName, currentProjectPage, selectedPageIdx]);

  const activeSourceText = useMemo(() => {
    if (sourceMode === 'question') return questionInput;
    if (sourceMode === 'upload') return currentUploadPage?.text || '';
    return currentProjectPage?.text || '';
  }, [sourceMode, questionInput, currentUploadPage, currentProjectPage]);

  // Narration stats
  const narrationWordCount = useMemo(() => {
    const src = aiResult?.fullNarration || activeSourceText;
    return src.trim() ? src.trim().split(/\s+/).length : 0;
  }, [aiResult, activeSourceText]);

  const estimatedSpeechSec = useMemo(() => {
    return Math.max(0, Math.round(narrationWordCount / 2.15));
  }, [narrationWordCount]);

  // Resolve the active diagram (AI-generated spec or smart fallback built from current source)
  const activeDiagram = useMemo(() => {
    if (aiResult?.diagram && aiResult.diagram.nodes?.length > 0) {
      return aiResult.diagram;
    }
    return buildFallbackDiagram(activeSourceTitle, activeSourceText);
  }, [aiResult, activeSourceTitle, activeSourceText]);

  // Live animated diagram preview loop (pauses automatically while recording or tab is hidden)
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !options.showDiagrams) return;

    const totalSteps = aiResult?.steps.length || activeDiagram.nodes.length || 4;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);

    const renderPreviewFrame = (timeSec: number) => {
      const cssW = canvas.clientWidth || 560;
      const cssH = canvas.clientHeight || 320;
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
          progress: Math.min(1, previewProgressRef.current),
          totalSteps,
          timeSec,
          theme: options.diagramTheme,
        });
      }
    };

    // Always draw one sharp static frame immediately and expose for instant scrubbing
    renderPreviewRef.current = renderPreviewFrame;
    renderPreviewFrame(0);
    if (isRecording || !previewPlaying) return;

    let rafId = 0;
    const startWall = performance.now();
    let lastTs = startWall;
    let lastDrawTs = 0;
    let lastUiSync = 0;
    const frameStepMs = 33; // Smooth ~30fps cap keeps UI & mobile responsive

    const draw = (ts: number) => {
      if (document.hidden) {
        lastTs = ts;
        rafId = requestAnimationFrame(draw);
        return;
      }
      const dt = Math.max(0, Math.min(0.08, (ts - lastTs) / 1000));
      lastTs = ts;

      if (ts - lastDrawTs < frameStepMs) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      lastDrawTs = ts;

      const timeSec = Math.max(0, (ts - startWall) / 1000);
      let next = previewProgressRef.current + dt * 0.12;
      if (next > 1.08) next = 0;
      previewProgressRef.current = next;
      if (ts - lastUiSync > 180) {
        setScrubberPct(Math.min(1, next));
        lastUiSync = ts;
      }

      renderPreviewFrame(timeSec);
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [activeDiagram, aiResult?.steps.length, isRecording, options.diagramTheme, options.showDiagrams, previewPlaying]);

  const jumpPreviewTo = (pct: number, pause = false) => {
    const clamped = Math.max(0, Math.min(1, pct));
    previewProgressRef.current = clamped;
    setScrubberPct(clamped);
    renderPreviewRef.current?.(clamped * 4);
    if (pause) setPreviewPlaying(false);
  };

  const handleToggleSpeechPreview = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError('Speech preview is not supported in this browser.');
      return;
    }
    if (isSpeakingPreview) {
      window.speechSynthesis.cancel();
      setIsSpeakingPreview(false);
      return;
    }
    const text =
      aiResult?.fullNarration?.trim() || formatExactTextForSpeech(activeSourceText);
    if (!text.trim()) {
      setError('Enter a question, upload a file, or select a page first.');
      return;
    }
    window.speechSynthesis.cancel();
    const langInfo = VIDEO_LANGUAGES.find((l) => l.id === language) || VIDEO_LANGUAGES[0];
    const utter = new SpeechSynthesisUtterance(text.slice(0, 2000));
    utter.lang = langInfo.bcp47;
    utter.rate = 0.98;
    utter.onend = () => setIsSpeakingPreview(false);
    utter.onerror = () => setIsSpeakingPreview(false);
    setIsSpeakingPreview(true);
    window.speechSynthesis.speak(utter);
  };

  const handleUploadSourceFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setIsParsingUpload(true);
    setUploadStatus('Reading file…');
    try {
      const file = files[0];
      const result = await parseUploadedFiles([file], (p) => {
        setUploadStatus(p.status);
      });
      if (result.pages.length === 0) {
        setError(result.warnings[0] || 'Could not extract readable text from this file.');
        return;
      }
      setUploadedFileName(file.name);
      setUploadedPages(result.pages);
      setUploadedPageIdx(0);
      setSourceMode('upload');
      setAiResult(null);
      if (result.warnings.length > 0) {
        setError(result.warnings[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read the uploaded file.');
    } finally {
      setIsParsingUpload(false);
      setUploadStatus(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const safeReadJson = async <T,>(resp: Response): Promise<T> => {
    const raw = await resp.text();
    const contentType = resp.headers.get('content-type') || '';
    if (!raw.trim()) {
      throw new Error(
        resp.ok
          ? 'Server returned an empty response. Please try again.'
          : `Server request failed (HTTP ${resp.status}). Please try again.`
      );
    }
    if (!contentType.includes('application/json') && raw.trim().startsWith('<')) {
      throw new Error(
        !resp.ok
          ? `Server busy or timed out (HTTP ${resp.status}). Please try again.`
          : 'The AI service returned an unexpected page. Please wait a moment and try again.'
      );
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      if (!resp.ok) {
        const snippet = raw.trim().slice(0, 120);
        throw new Error(
          snippet ? `Request failed (HTTP ${resp.status}): ${snippet}` : `Request failed (HTTP ${resp.status}).`
        );
      }
      throw new Error('Could not read the server response. Please check your connection and try again.');
    }
  };

  const handleGenerateScript = async (): Promise<AIExplanationResult | null> => {
    if (!activeSourceText.trim()) {
      setError(
        sourceMode === 'question'
          ? 'Please type a question first.'
          : sourceMode === 'upload'
            ? 'Please upload a PDF, DOCX, TXT, or MD file first.'
            : 'The selected page is empty.'
      );
      return null;
    }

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
          pageText: sourceMode !== 'question' ? activeSourceText : undefined,
          maxDurationSec: Math.min(MAX_VIDEO_DURATION_SEC, options.targetDurationSec),
          language,
        }),
      });

      const data = await safeReadJson<AIExplanationResult & { error?: string }>(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not generate AI explanation.');
      }

      setAiResult(data);
      jumpPreviewTo(0, false);
      setPreviewPlaying(true);
      setScriptView('storyboard');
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

  const handleUpdateStep = (index: number, patch: Partial<ExplanationStep>) => {
    setAiResult((prev) => {
      if (!prev) return prev;
      const nextSteps = prev.steps.map((s, i) => (i === index ? { ...s, ...patch } : s));
      const nextNarration = nextSteps.map((s) => s.spoken.trim()).filter(Boolean).join(' ');
      return {
        ...prev,
        steps: nextSteps,
        fullNarration: nextNarration || prev.fullNarration,
      };
    });
  };

  const handleCreateVideo = async () => {
    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
      setOutputUrl(null);
      setOutputSizeMb(null);
      setOutputDurationSec(null);
    }
    setError(null);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeakingPreview(false);
    }

    let activeExplanation = aiResult;

    if (sourceMode === 'question' && !activeExplanation) {
      activeExplanation = await handleGenerateScript();
      if (!activeExplanation) return;
    }

    const finalTitle = activeExplanation?.title || activeSourceTitle;
    const finalText = activeExplanation?.handwrittenText || activeSourceText;

    if (!finalText.trim()) {
      setError('Please enter a question, upload a file, or select a page containing text.');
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
            language,
          }),
          signal: controller.signal,
        });

        const ttsType = (ttsResp.headers.get('content-type') || '').toLowerCase();
        if (!ttsResp.ok) {
          const errData = await safeReadJson<{ error?: string }>(ttsResp).catch(() => ({
            error: `Voice generation failed (HTTP ${ttsResp.status}).`,
          }));
          throw new Error(errData?.error || 'Could not generate AI voiceover audio.');
        }

        // Read raw bytes first so mobile proxies stripping Content-Type: audio/wav
        // never cause JSON.parse() to fail with "invalid response format".
        const rawBytes = await ttsResp.arrayBuffer();
        const view = new Uint8Array(rawBytes);
        const isRiffWav =
          view.length >= 12 &&
          view[0] === 0x52 && // R
          view[1] === 0x49 && // I
          view[2] === 0x46 && // F
          view[3] === 0x46 && // F
          view[8] === 0x57 && // W
          view[9] === 0x41 && // A
          view[10] === 0x56 && // V
          view[11] === 0x45; // E
        const isMp3 =
          view.length >= 3 &&
          ((view[0] === 0x49 && view[1] === 0x44 && view[2] === 0x33) ||
            (view[0] === 0xff && (view[1] & 0xe0) === 0xe0));
        const looksLikeJson =
          ttsType.includes('application/json') ||
          (view.length > 0 && (view[0] === 0x7b || view[0] === 0x5b));

        if (isRiffWav || isMp3 || ttsType.includes('audio/') || ttsType.includes('octet-stream') || !looksLikeJson) {
          if (rawBytes.byteLength < 64) {
            throw new Error('Voice service returned empty audio. Please try again.');
          }
          audioArrayBuffer = rawBytes;
          audioMimeType = isRiffWav ? 'audio/wav' : isMp3 ? 'audio/mpeg' : ttsType || 'audio/wav';
        } else {
          const decodedText = new TextDecoder().decode(view);
          let ttsData: { audioBase64?: string; mimeType?: string; error?: string };
          try {
            ttsData = JSON.parse(decodedText) as {
              audioBase64?: string;
              mimeType?: string;
              error?: string;
            };
          } catch {
            throw new Error('Could not read voice audio response. Please try again.');
          }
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
          pageIndex: selectedPageIdx,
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
    a.download = `inkflow-explainer.${outputExt}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadDiagramPng = () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inkflow-diagram.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadScript = () => {
    if (!aiResult) return;
    const content = [
      `TITLE: ${aiResult.title}`,
      '',
      '=== HANDWRITTEN A4 ANSWER ===',
      aiResult.handwrittenText,
      '',
      '=== SPOKEN NARRATION ===',
      aiResult.fullNarration,
      '',
      '=== SCENE STEPS ===',
      ...aiResult.steps.map(
        (s, i) => `Step ${i + 1}: ${s.label}\n  Write: ${s.writeChunk}\n  Say: ${s.spoken}`
      ),
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inkflow-video-script.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const previewDuration = Math.min(MAX_VIDEO_DURATION_SEC, options.targetDurationSec);
  const storyboardSteps = aiResult?.steps.length ? aiResult.steps : [];

  return (
    <div className="max-w-[1320px] mx-auto w-full px-4 sm:px-8 py-8 flex flex-col gap-7">
      {/* Studio Heading */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
            AI Video
          </h1>
          <p className="text-sm text-slate-400 mt-2 max-w-2xl leading-relaxed">
            Turn any typed question, uploaded file, or single A4 page into a narrated handwriting video with animated schematic diagrams and voiceover in English, Telugu, Hindi, Tamil, or Kannada.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-400 shrink-0">
          <span>{narrationWordCount} words</span>
          <span>~{formatClock(estimatedSpeechSec)} spoken</span>
          <span>Max 3:00</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 flex flex-col gap-5">
          {/* 3-mode Video Source selector */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-slate-300">Video Source</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/35 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setSourceMode('question');
                  setAiResult(null);
                }}
                className={`py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  sourceMode === 'question'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                Question
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceMode('upload');
                  setAiResult(null);
                }}
                className={`py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  sourceMode === 'upload'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                Upload File
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceMode('page');
                  setAiResult(null);
                }}
                className={`py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  sourceMode === 'page'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                Page {selectedPageIdx + 1}
              </button>
            </div>
          </div>

          {/* Source input body */}
          {sourceMode === 'question' && (
            <div className="flex flex-col gap-3">
              {/* AI Question generator bar */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleLoadAiQuestions();
                    }
                  }}
                  placeholder="Topic for AI questions (optional, e.g. Optics, C, Circuits)"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-black/35 border border-white/10 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-sky-300/50 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isLoadingQuestions}
                  onClick={() => handleLoadAiQuestions()}
                  className="glass-btn px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-sky-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isLoadingQuestions ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  AI Questions
                </button>
              </div>

              {/* Dynamic AI-suggested questions */}
              {isLoadingQuestions && aiQuestions.length === 0 ? (
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5 px-1">
                  <Loader2 className="w-3 h-3 animate-spin text-sky-300" />
                  Generating fresh AI questions…
                </div>
              ) : aiQuestions.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {aiQuestions.map((qp, idx) => (
                    <button
                      key={`${qp.label}-${idx}`}
                      type="button"
                      onClick={() => {
                        setQuestionInput(qp.text);
                        setAiResult(null);
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] glass-subtle text-slate-300 hover:text-white cursor-pointer transition-colors"
                    >
                      {qp.label}
                    </button>
                  ))}
                </div>
              ) : null}

              <textarea
                value={questionInput}
                onChange={(e) => {
                  setQuestionInput(e.target.value);
                  setAiResult(null);
                }}
                rows={4}
                placeholder="Type your question or click an AI-generated question above…"
                className="w-full p-3 rounded-xl bg-black/35 border border-white/10 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 resize-none focus:border-sky-300/50 focus:outline-none"
              />
            </div>
          )}

          {sourceMode === 'upload' && (
            <div className="flex flex-col gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                className="hidden"
                onChange={(e) => handleUploadSourceFile(e.target.files)}
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  handleUploadSourceFile(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-xl border border-dashed p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                  isDraggingFile
                    ? 'border-sky-300/70 bg-sky-400/10'
                    : 'border-white/15 bg-black/25 hover:border-white/30'
                }`}
              >
                {isParsingUpload ? (
                  <Loader2 className="w-5 h-5 animate-spin text-sky-300 mb-2" />
                ) : (
                  <Upload className="w-5 h-5 text-sky-200 mb-2" />
                )}
                <div className="text-xs font-medium text-white">
                  {isParsingUpload
                    ? uploadStatus || 'Reading file…'
                    : uploadedFileName
                      ? `Replace: ${uploadedFileName}`
                      : 'Click or drop a file (PDF, DOCX, TXT, MD)'}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Extracts text so AI can build your 1-page video &amp; diagram
                </p>
              </div>

              {uploadedPages.length > 0 && (
                <div className="flex flex-col gap-2">
                  {uploadedPages.length > 1 && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400">Select page</span>
                      <select
                        value={uploadedPageIdx}
                        onChange={(e) => {
                          setUploadedPageIdx(Number(e.target.value));
                          setAiResult(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-slate-100 focus:border-sky-300/50 focus:outline-none"
                      >
                        {uploadedPages.map((pg, idx) => (
                          <option key={pg.id} value={idx} className="bg-slate-900">
                            Page {idx + 1} ({pg.text.length} ch)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <textarea
                    value={currentUploadPage?.text || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUploadedPages((prev) =>
                        prev.map((p, idx) => (idx === uploadedPageIdx ? { ...p, text: val } : p))
                      );
                      setAiResult(null);
                    }}
                    rows={4}
                    className="w-full p-3 rounded-xl bg-black/35 border border-white/10 text-xs leading-relaxed text-slate-100 resize-none focus:border-sky-300/50 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {sourceMode === 'page' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Choose studio page</span>
                <select
                  value={selectedPageIdx}
                  onChange={(e) => {
                    setSelectedPageIdx(Number(e.target.value));
                    setAiResult(null);
                  }}
                  className="max-w-[220px] px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-slate-100 focus:border-sky-300/50 focus:outline-none truncate"
                >
                  {pages.map((pg, idx) => (
                    <option key={pg.id} value={idx} className="bg-slate-900">
                      {idx + 1}. {pg.title || `Page ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-xl p-3.5 bg-black/25 border border-white/[0.08] flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-white truncate">
                    {currentProjectPage?.title || `Page ${selectedPageIdx + 1}`}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {currentProjectPage?.text.length || 0} ch
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-3 whitespace-pre-wrap leading-relaxed">
                  {currentProjectPage?.text || 'This page is empty.'}
                </p>
              </div>
            </div>
          )}

          {/* Quick Sheet Style selector */}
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

          {/* Frame, Quality & FPS */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] text-slate-400">Frame</span>
              <div className="grid grid-cols-2 gap-0.5 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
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
                    className={`py-1.5 rounded-md font-mono text-[10px] cursor-pointer transition-colors ${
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
              <div className="grid grid-cols-2 gap-0.5 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
                {(['720p', '1080p'] as VideoResolution[]).map((res) => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, resolution: res }))}
                    className={`py-1.5 rounded-md font-mono text-[10px] cursor-pointer transition-colors ${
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

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] text-slate-400">FPS</span>
              <div className="grid grid-cols-2 gap-0.5 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
                {([30, 60] as const).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, fps }))}
                    className={`py-1.5 rounded-md font-mono text-[10px] cursor-pointer transition-colors ${
                      options.fps === fps
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fps}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Diagrams, Voice & Visual toggles */}
          <div className="pt-2 border-t border-white/[0.07] flex flex-col gap-3">
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Animated explanation diagrams</span>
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
                    {theme} style
                  </button>
                ))}
              </div>
            )}

            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span className="flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-sky-200" />
                AI Voiceover (reads exact values)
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
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-slate-400">Video Language</span>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1 p-1 rounded-lg bg-black/30 border border-white/[0.07]">
                    {VIDEO_LANGUAGES.map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => {
                          setLanguage(lang.id);
                          setAiResult(null);
                        }}
                        className={`py-1.5 px-1 rounded-md text-[10px] font-medium cursor-pointer transition-colors leading-tight ${
                          language === lang.id
                            ? 'bg-white/15 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                        title={`${lang.label} (${lang.native})`}
                      >
                        {lang.native}
                      </button>
                    ))}
                  </div>
                </div>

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
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>Captions</span>
                <input
                  type="checkbox"
                  checked={options.showCaptions}
                  onChange={(e) => setOptions((o) => ({ ...o, showCaptions: e.target.checked }))}
                  className="accent-sky-400 w-4 h-4 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>Pen cursor</span>
                <input
                  type="checkbox"
                  checked={options.showPenCursor}
                  onChange={(e) => setOptions((o) => ({ ...o, showPenCursor: e.target.checked }))}
                  className="accent-sky-400 w-4 h-4 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Primary Actions */}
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
              {aiResult ? 'Regenerate Script & Diagram' : 'Step 1: Prepare Script & Diagram'}
            </button>

            {!isRecording ? (
              <button
                type="button"
                disabled={isGeneratingScript}
                onClick={handleCreateVideo}
                className="w-full py-3 rounded-xl bg-white text-slate-950 hover:bg-slate-100 active:scale-[0.98] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-[0_0_28px_rgba(255,255,255,0.16)] disabled:opacity-50"
              >
                <Film className="w-4 h-4" />
                Generate Explanation Video
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCancel}
                className="w-full py-3 rounded-xl glass-btn border border-rose-400/40 text-rose-200 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop &amp; Cancel
              </button>
            )}
          </div>

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/25 rounded-lg p-3 leading-relaxed">
              {error}
            </p>
          )}
        </div>

        {/* Right Stage: Output Video, Live Diagram Timeline, and Editable Storyboard */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Generated Video Output */}
          {outputUrl ? (
            <div className="glass-panel rounded-2xl p-6 flex flex-col items-center gap-4">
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
                  {outputExt.toUpperCase()} · {options.resolution} · {options.fps}fps
                  {outputDurationSec ? ` · ${Math.round(outputDurationSec)}s` : ''}
                  {outputSizeMb ? ` · ${outputSizeMb} MB` : ''}
                </span>
                <div className="flex items-center gap-2">
                  {options.showDiagrams && (
                    <button
                      type="button"
                      onClick={handleDownloadDiagramPng}
                      className="glass-btn px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Diagram PNG
                    </button>
                  )}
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
            </div>
          ) : isRecording || isGeneratingScript ? (
            <div className="glass-panel rounded-2xl p-8 min-h-[300px] flex flex-col items-center justify-center text-center gap-4">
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

          {/* Live Animated Diagram Preview with Timeline Scrubber */}
          {options.showDiagrams && (
            <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <h2 className="text-xs font-semibold text-white">
                    {activeDiagram.title || 'Live Animated Diagram Preview'}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {activeDiagram.type} · {activeDiagram.nodes.length} nodes
                    {activeDiagram.waveforms?.length ? ` · ${activeDiagram.waveforms.length} waveforms` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleSpeechPreview}
                    className="glass-btn px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-100 flex items-center gap-1 cursor-pointer"
                  >
                    {isSpeakingPreview ? (
                      <VolumeX className="w-3 h-3 text-sky-300" />
                    ) : (
                      <Volume2 className="w-3 h-3 text-sky-300" />
                    )}
                    {isSpeakingPreview ? 'Stop' : 'Listen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      jumpPreviewTo(0, false);
                      setPreviewPlaying(true);
                    }}
                    className="glass-btn p-1.5 rounded-lg text-slate-200 cursor-pointer"
                    aria-label="Restart preview"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPlaying((p) => !p)}
                    className="glass-btn px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-100 flex items-center gap-1 cursor-pointer"
                  >
                    {previewPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                    {previewPlaying ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadDiagramPng}
                    className="glass-btn p-1.5 rounded-lg text-slate-200 cursor-pointer"
                    aria-label="Download diagram PNG"
                    title="Download diagram PNG"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="w-full h-[320px] rounded-xl overflow-hidden">
                <canvas
                  ref={previewCanvasRef}
                  className="w-full h-full block"
                  aria-label="Live animated diagram preview"
                />
              </div>

              {/* Timeline scrubber */}
              <div className="flex items-center gap-3 px-1">
                <span className="font-mono text-[11px] tabular-nums text-slate-400 w-9">
                  {formatClock(scrubberPct * previewDuration)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={scrubberPct}
                  onChange={(e) => jumpPreviewTo(Number(e.target.value), true)}
                  className="studio-slider flex-1"
                  aria-label="Diagram timeline position"
                />
                <span className="font-mono text-[11px] tabular-nums text-slate-400 w-9 text-right">
                  {formatClock(previewDuration)}
                </span>
              </div>

              {/* Step jump buttons */}
              <div className="flex flex-wrap items-center gap-1.5 px-1">
                {(storyboardSteps.length ? storyboardSteps : activeDiagram.nodes).map(
                  (item, idx, arr) => {
                    const lbl = 'label' in item ? item.label : `Step ${idx + 1}`;
                    const target = (idx + 0.92) / Math.max(1, arr.length);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => jumpPreviewTo(target, true)}
                        className="px-2.5 py-1 rounded-md text-[11px] glass-subtle text-slate-300 hover:text-white cursor-pointer transition-colors"
                      >
                        {idx + 1}. {lbl}
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          )}

          {/* Editable AI Answer & Storyboard */}
          {aiResult && (
            <div className="glass-surface rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[200px]">
                  <input
                    type="text"
                    value={aiResult.title}
                    onChange={(e) => setAiResult({ ...aiResult, title: e.target.value })}
                    className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none border-b border-transparent focus:border-sky-300/40 pb-0.5"
                    aria-label="Explanation title"
                  />
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {aiResult.steps.length} scenes · {narrationWordCount} words · ~{formatClock(estimatedSpeechSec)} narration
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center p-0.5 rounded-lg bg-black/30 border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setScriptView('storyboard')}
                      className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer transition-colors ${
                        scriptView === 'storyboard' ? 'bg-white/15 text-white font-medium' : 'text-slate-400'
                      }`}
                    >
                      Scenes
                    </button>
                    <button
                      type="button"
                      onClick={() => setScriptView('full')}
                      className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer transition-colors ${
                        scriptView === 'full' ? 'bg-white/15 text-white font-medium' : 'text-slate-400'
                      }`}
                    >
                      Full Text
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadScript}
                    className="glass-btn px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Script
                  </button>

                  <button
                    type="button"
                    onClick={() => onApplyToStudio(aiResult.title, aiResult.handwrittenText)}
                    className="glass-btn px-3 py-1.5 rounded-lg text-[11px] font-medium text-sky-200 flex items-center gap-1 cursor-pointer"
                  >
                    Open in Studio
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {scriptView === 'storyboard' ? (
                <div className="flex flex-col gap-2.5">
                  {aiResult.steps.map((step, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl p-3 bg-black/25 border border-white/[0.07] flex flex-col gap-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-sky-300 shrink-0">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={step.label}
                          onChange={(e) => handleUpdateStep(idx, { label: e.target.value })}
                          className="flex-1 bg-transparent text-xs font-medium text-white focus:outline-none"
                          aria-label={`Step ${idx + 1} title`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            jumpPreviewTo((idx + 0.92) / Math.max(1, aiResult.steps.length), true)
                          }
                          className="text-[11px] text-slate-400 hover:text-sky-200 cursor-pointer"
                        >
                          Preview
                        </button>
                      </div>
                      <textarea
                        value={step.spoken}
                        onChange={(e) => handleUpdateStep(idx, { spoken: e.target.value })}
                        rows={2}
                        className="w-full p-2 rounded-lg bg-black/30 border border-white/[0.07] text-xs leading-relaxed text-slate-200 resize-none focus:border-sky-300/40 focus:outline-none"
                        aria-label={`Step ${idx + 1} narration`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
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
                      Spoken Narration (numbers &amp; symbols read aloud)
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
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
