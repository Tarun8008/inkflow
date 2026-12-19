import { BASE_CANVAS_HEIGHT, BASE_CANVAS_WIDTH } from '../constants/presets';
import { DiagramSpec, ExplanationStep, StudioSettings, VideoExportOptions } from '../types';
import { buildFallbackDiagram, drawAnimatedDiagram } from './diagramRenderer';
import {
  buildPageLayout,
  ensureFontLoaded,
  renderHandwrittenPage,
} from './handwritingRenderer';

export const MAX_VIDEO_DURATION_SEC = 180; // Strictly capped at 3 minutes

export interface VideoProgress {
  percent: number;
  elapsedSec: number;
  totalSec: number;
  stage: string;
}

function getSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return 'video/webm';
}

function drawStudioBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#070910');
  bg.addColorStop(0.5, '#0c111d');
  bg.addColorStop(1, '#06080d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const orb1 = ctx.createRadialGradient(w * 0.24, h * 0.2, 10, w * 0.24, h * 0.2, w * 0.44);
  orb1.addColorStop(0, 'rgba(66, 128, 232, 0.18)');
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, w, h);

  const orb2 = ctx.createRadialGradient(w * 0.8, h * 0.78, 10, w * 0.8, h * 0.78, w * 0.4);
  orb2.addColorStop(0, 'rgba(138, 182, 245, 0.13)');
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, w, h);
}

function drawCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stepLabel: string,
  captionText: string,
  is16x9: boolean
): void {
  if (!captionText && !stepLabel) return;

  const padX = is16x9 ? Math.round(w * 0.032) : 18;
  const maxWidth = is16x9 ? Math.round(w * 0.51) : w - 36;
  const boxH = is16x9 ? Math.round(h * 0.155) : 84;
  const boxX = is16x9 ? Math.round(w * 0.45) : 18;
  const boxY = is16x9 ? h - boxH - Math.round(h * 0.085) : h - boxH - 18;

  ctx.save();
  // Liquid glass caption panel
  ctx.fillStyle = 'rgba(10, 14, 24, 0.8)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;

  const r = 14;
  ctx.beginPath();
  ctx.moveTo(boxX + r, boxY);
  ctx.lineTo(boxX + maxWidth - r, boxY);
  ctx.quadraticCurveTo(boxX + maxWidth, boxY, boxX + maxWidth, boxY + r);
  ctx.lineTo(boxX + maxWidth, boxY + boxH - r);
  ctx.quadraticCurveTo(boxX + maxWidth, boxY + boxH, boxX + maxWidth - r, boxY + boxH);
  ctx.lineTo(boxX + r, boxY + boxH);
  ctx.quadraticCurveTo(boxX, boxY + boxH, boxX, boxY + boxH - r);
  ctx.lineTo(boxX, boxY + r);
  ctx.quadraticCurveTo(boxX, boxY, boxX + r, boxY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (stepLabel) {
    ctx.fillStyle = '#93c5fd';
    ctx.font = `600 ${is16x9 ? 15 : 12}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(stepLabel, boxX + padX * 0.5, boxY + (is16x9 ? 30 : 22));
  }

  if (captionText) {
    ctx.fillStyle = '#f1f5f9';
    const fontSize = is16x9 ? 18 : 13;
    ctx.font = `400 ${fontSize}px "DM Sans", sans-serif`;
    const words = captionText.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    const innerW = maxWidth - padX;
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > innerW && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    const visibleLines = lines.slice(0, 3);
    visibleLines.forEach((ln, idx) => {
      ctx.fillText(ln, boxX + padX * 0.5, boxY + (is16x9 ? 58 : 42) + idx * (fontSize + 6));
    });
  }

  ctx.restore();
}

function drawTitleHeader16x9(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  progress: number,
  elapsedSec: number,
  totalSec: number
): void {
  const x = Math.round(w * 0.45);
  const y = Math.round(h * 0.085);
  const panelW = Math.round(w * 0.51);

  ctx.save();
  ctx.fillStyle = 'rgba(147, 197, 253, 0.88)';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText('AI EXPLANATION · RECORD + DIAGRAM', x, y);

  ctx.fillStyle = '#ffffff';
  ctx.font = `600 ${Math.round(h * 0.036)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(title || 'Step-by-Step Solution', x, y + Math.round(h * 0.048), panelW);

  // Subtle progress bar & timer along bottom right
  const barY = h - Math.round(h * 0.045);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, barY, panelW, 4);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(x, barY, Math.round(panelW * progress), 4);

  const fmt = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  };
  ctx.fillStyle = 'rgba(226, 232, 240, 0.68)';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${fmt(elapsedSec)} / ${fmt(totalSec)}`, x + panelW, barY - 8);
  ctx.textAlign = 'left';
  ctx.restore();
}

export interface SinglePageVideoInput {
  title: string;
  text: string;
  pageIndex: number;
  steps?: ExplanationStep[];
  diagram?: DiagramSpec;
  audioArrayBuffer?: ArrayBuffer | null;
  audioBase64?: string | null;
  audioMimeType?: string;
}

/**
 * Records a SINGLE A4 page AI handwriting explanation video (strictly max 3 minutes / 180s),
 * with live animated diagrams and Gemini TTS WAV voice narration baked into the video.
 */
export async function generateSinglePageExplainerVideo(
  input: SinglePageVideoInput,
  settings: StudioSettings,
  options: VideoExportOptions,
  signal: AbortSignal,
  onProgress?: (p: VideoProgress) => void
): Promise<{ blob: Blob; url: string; mimeType: string; extension: string; durationSec: number }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  await ensureFontLoaded(settings.styleId, settings.paperId);

  const is16x9 = options.format === 'studio16x9';
  const outW = is16x9
    ? options.resolution === '1080p'
      ? 1920
      : 1280
    : options.resolution === '1080p'
    ? 900
    : 640;
  const outH = is16x9
    ? options.resolution === '1080p'
      ? 1080
      : 720
    : Math.round((outW * BASE_CANVAS_HEIGHT) / BASE_CANVAS_WIDTH);

  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = outW;
  outputCanvas.height = outH;
  const outCtx = outputCanvas.getContext('2d');
  if (!outCtx) throw new Error('Could not initialize video canvas.');

  // In 16:9 mode place A4 sheet cleanly on left; animated diagram & captions sit spaciously on right
  const sheetW = is16x9
    ? Math.round((outH * 0.9 * BASE_CANVAS_WIDTH) / BASE_CANVAS_HEIGHT)
    : outW;
  const sheetH = is16x9 ? Math.round(outH * 0.9) : outH;
  const sheetScale = sheetW / BASE_CANVAS_WIDTH;
  const sheetX = is16x9 ? Math.round(outW * 0.032) : 0;
  const sheetY = Math.round((outH - sheetH) / 2);

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = sheetW;
  sheetCanvas.height = sheetH;
  const sheetCtx = sheetCanvas.getContext('2d')!;

  const layout = buildPageLayout(input.text, input.pageIndex, settings);

  // Decode optional Gemini TTS WAV narration audio to bake right into the video stream
  let audioCtx: AudioContext | null = null;
  let audioBuffer: AudioBuffer | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  if (options.includeVoiceAudio && (input.audioArrayBuffer || input.audioBase64)) {
    audioCtx = new AudioContext();
    let bufferToDecode: ArrayBuffer;
    if (input.audioArrayBuffer) {
      bufferToDecode = input.audioArrayBuffer.slice(0);
    } else {
      const binary = atob(input.audioBase64!);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      bufferToDecode = bytes.buffer.slice(0);
    }
    audioBuffer = await audioCtx.decodeAudioData(bufferToDecode);
  }

  // Strictly enforce MAX 3 MINUTES (180 seconds)
  const clampedTarget = Math.max(10, Math.min(MAX_VIDEO_DURATION_SEC, options.targetDurationSec));
  const audioDurSec = audioBuffer ? audioBuffer.duration : 0;
  const totalDurationSec = audioBuffer
    ? Math.min(MAX_VIDEO_DURATION_SEC, Math.max(clampedTarget * 0.65, audioDurSec + 1.0))
    : clampedTarget;
  const totalMs = totalDurationSec * 1000;
  const holdEndMs = 800;
  const writeMs = Math.max(2000, totalMs - holdEndMs);

  const canvasStream = outputCanvas.captureStream(options.fps);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  if (audioCtx && audioBuffer) {
    const dest = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = audioBuffer;
    audioSource.connect(dest);
    const aTracks = dest.stream.getAudioTracks();
    combinedTracks.push(...aTracks);
  }

  const finalStream = new MediaStream(combinedTracks);
  const mimeType = getSupportedMimeType();
  const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const recorder = new MediaRecorder(finalStream, {
    mimeType,
    videoBitsPerSecond: options.resolution === '1080p' ? 5_200_000 : 3_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('Video encoder encountered an error.'));
  });

  const steps = input.steps && input.steps.length > 0 ? input.steps : [];
  const diagram =
    input.diagram && input.diagram.nodes?.length > 0
      ? input.diagram
      : buildFallbackDiagram(input.title, input.text);

  const drawFrame = (prog: number, elapsedSec: number) => {
    if (is16x9) {
      drawStudioBackdrop(outCtx, outW, outH);
      drawTitleHeader16x9(outCtx, outW, outH, input.title, prog, elapsedSec, totalDurationSec);
    } else {
      outCtx.fillStyle = '#07090f';
      outCtx.fillRect(0, 0, outW, outH);
    }

    renderHandwrittenPage(sheetCtx, layout, settings, input.pageIndex, 1, {
      progress: prog,
      scale: sheetScale,
      showPenCursor: options.showPenCursor,
    });

    outCtx.save();
    if (is16x9) {
      outCtx.shadowColor = 'rgba(0,0,0,0.68)';
      outCtx.shadowBlur = 46;
      outCtx.shadowOffsetY = 18;
    }
    outCtx.drawImage(sheetCanvas, sheetX, sheetY);
    outCtx.restore();

    // Live animated diagram synced to explanation progress
    if (options.showDiagrams) {
      const totalDiagramSteps = steps.length || diagram.nodes.length || 4;
      if (is16x9) {
        const diagX = Math.round(outW * 0.45);
        const diagY = Math.round(outH * 0.165);
        const diagW = Math.round(outW * 0.51);
        const captionReserve = options.showCaptions && steps.length > 0 ? Math.round(outH * 0.175) : 0;
        const diagH = Math.max(180, outH - diagY - captionReserve - Math.round(outH * 0.095));
        drawAnimatedDiagram(outCtx, diagram, diagX, diagY, diagW, diagH, {
          progress: prog,
          totalSteps: totalDiagramSteps,
          timeSec: elapsedSec,
          theme: options.diagramTheme,
        });
      } else {
        const diagW = outW - 36;
        const diagH = Math.round(outH * 0.25);
        const captionReserve = options.showCaptions && steps.length > 0 ? 96 : 0;
        const diagY = outH - diagH - captionReserve - 18;
        drawAnimatedDiagram(outCtx, diagram, 18, diagY, diagW, diagH, {
          progress: prog,
          totalSteps: totalDiagramSteps,
          timeSec: elapsedSec,
          theme: options.diagramTheme,
        });
      }
    }

    if (options.showCaptions && steps.length > 0) {
      const idx = Math.min(steps.length - 1, Math.floor(prog * steps.length));
      const activeStep = steps[idx];
      drawCaptionOverlay(
        outCtx,
        outW,
        outH,
        `Step ${idx + 1} of ${steps.length} · ${activeStep.label}`,
        activeStep.spoken,
        is16x9
      );
    }
  };

  drawFrame(0, 0);
  recorder.start(150);
  if (audioCtx && audioSource) {
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    audioSource.start(0);
  }

  const wallStart = performance.now();

  try {
    while (true) {
      if (signal.aborted) throw new Error('Video generation cancelled.');
      const elapsedMs = performance.now() - wallStart;
      const prog = Math.min(1, elapsedMs / writeMs);
      const elapsedSec = elapsedMs / 1000;

      drawFrame(prog, Math.min(totalDurationSec, elapsedSec));
      onProgress?.({
        percent: Math.min(99, Math.round((elapsedMs / totalMs) * 100)),
        elapsedSec,
        totalSec: totalDurationSec,
        stage:
          prog < 1
            ? `Animating & explaining page…`
            : 'Completing final frame…',
      });

      if (elapsedMs >= totalMs) break;
      await new Promise((r) => requestAnimationFrame(r));
    }
  } catch (err) {
    if (audioSource) {
      try {
        audioSource.stop();
      } catch {
        // Ignore
      }
    }
    if (recorder.state !== 'inactive') recorder.stop();
    canvasStream.getTracks().forEach((t) => t.stop());
    if (audioCtx) await audioCtx.close().catch(() => {});
    throw err;
  }

  if (audioSource) {
    try {
      audioSource.stop();
    } catch {
      // Ignore
    }
  }
  if (recorder.state !== 'inactive') recorder.stop();
  const blob = await stopPromise;
  canvasStream.getTracks().forEach((t) => t.stop());
  if (audioCtx) await audioCtx.close().catch(() => {});

  return {
    blob,
    url: URL.createObjectURL(blob),
    mimeType,
    extension,
    durationSec: totalDurationSec,
  };
}
