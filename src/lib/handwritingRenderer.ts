import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  BASE_CANVAS_HEIGHT,
  BASE_CANVAS_WIDTH,
  getPaperById,
  getStyleById,
  RECORD_SHEET_IMAGE_URL,
} from '../constants/presets';
import { StudioSettings } from '../types';

/**
 * Deterministic PRNG so human jitter stays rock-solid across animation frames.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Cache procedural grain pattern canvas to keep 60fps animation smooth
let cachedGrainCanvas: HTMLCanvasElement | null = null;
function getGrainCanvas(): HTMLCanvasElement {
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 240;
  const ctx = c.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(c.width, c.height);
    const rng = mulberry32(1337);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = rng() > 0.5 ? 255 : 30;
      const alpha = Math.floor(rng() * 18);
      img.data[i] = n;
      img.data[i + 1] = n - (n === 255 ? 4 : 0);
      img.data[i + 2] = n - (n === 255 ? 10 : 0);
      img.data[i + 3] = alpha;
    }
    ctx.putImageData(img, 0, 0);

    ctx.strokeStyle = 'rgba(120, 106, 86, 0.08)';
    ctx.lineWidth = 0.6;
    for (let f = 0; f < 45; f++) {
      const x = rng() * c.width;
      const y = rng() * c.height;
      const ang = rng() * Math.PI * 2;
      const len = 3 + rng() * 9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  }
  cachedGrainCanvas = c;
  return c;
}

// Preload & cache the cleaned A4 college record sheet image
let cachedRecordImg: HTMLImageElement | null = null;
let recordImgPromise: Promise<HTMLImageElement | null> | null = null;

export function loadRecordSheetImage(): Promise<HTMLImageElement | null> {
  if (cachedRecordImg && cachedRecordImg.complete && cachedRecordImg.naturalWidth > 0) {
    return Promise.resolve(cachedRecordImg);
  }
  if (recordImgPromise) return recordImgPromise;

  recordImgPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedRecordImg = img;
      resolve(img);
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = RECORD_SHEET_IMAGE_URL;
  });

  return recordImgPromise;
}

export interface RenderedGlyph {
  char: string;
  x: number;
  y: number;
  rotation: number;
  skewX: number;
  alpha: number;
  fontPx: number;
  weight: number;
  width: number;
  color: string;
  isHeading: boolean;
  isUnderlineStart?: boolean;
  underlineWidth?: number;
  underlineY?: number;
}

export interface PageLayout {
  glyphs: RenderedGlyph[];
  totalChars: number;
  overflow: boolean;
  lineCount: number;
  firstLineY: number;
  lineHeight: number;
  leftPx: number;
  rightPx: number;
  topPx: number;
  bottomPx: number;
}

/**
 * Ensures handwriting Google Font (and optional record sheet image) are loaded before measuring/rendering.
 */
export async function ensureFontLoaded(styleId: string, paperId?: string): Promise<void> {
  const tasks: Array<Promise<unknown>> = [];
  if (paperId === 'record' || !paperId) {
    tasks.push(loadRecordSheetImage());
  }
  if ('fonts' in document) {
    const style = getStyleById(styleId);
    tasks.push(
      document.fonts.load(`${style.defaultWeight} 28px ${style.fontFamily}`).catch(() => {})
    );
    tasks.push(
      document.fonts.load(`700 30px ${style.fontFamily}`).catch(() => {})
    );
  }
  await Promise.all(tasks);
}

function measureGlyphWidth(
  ctx: CanvasRenderingContext2D,
  char: string,
  settings: StudioSettings,
  styleSpacing: number
): number {
  const w = ctx.measureText(char).width;
  if (char === ' ') {
    return w + settings.wordSpacingPx;
  }
  return w + settings.letterSpacingPx + styleSpacing;
}

const HEADING_KEYWORD_RE =
  /^(AIM|OBJECTIVE|APPARATUS|COMPONENTS|REQUIRED|THEORY|PRINCIPLE|FORMULA|FORMULAE|FORMULAS|PROCEDURE|METHOD|ALGORITHM|PROGRAM|CODE|SOURCE CODE|OBSERVATIONS?|TABULATION|TABLE|CALCULATIONS?|OUTPUT|RESULT|RESULTS|CONCLUSION|NOTE|PRECAUTIONS?|VIVA|EXPT\.?\s*NO|EXPERIMENT|PROGRAM\s*NO|READING\s*#?\d+|STEP\s*\d+|Q\d+[.):]|FINAL\s*ANSWER|ANSWER|GIVEN)\b/i;

/**
 * Detects whether a line should be styled as a Black-ink heading or if it has an inline heading prefix (e.g. "AIM: ...").
 */
function classifyLine(trimmed: string, exactVerbatim: boolean): {
  isHeadingLine: boolean;
  inlinePrefixLen: number;
  isH1: boolean;
  isH2: boolean;
} {
  if (!exactVerbatim && trimmed.startsWith('# ')) {
    return { isHeadingLine: true, inlinePrefixLen: 0, isH1: true, isH2: false };
  }
  if (!exactVerbatim && trimmed.startsWith('## ')) {
    return { isHeadingLine: true, inlinePrefixLen: 0, isH1: false, isH2: true };
  }

  // Standalone markdown heading even in exact mode? Keep # text verbatim but black!
  if (/^#{1,3}\s+/.test(trimmed)) {
    return { isHeadingLine: true, inlinePrefixLen: 0, isH1: false, isH2: false };
  }

  // Standalone heading ending with ':' (e.g. "AIM:", "PROCEDURE:", "Reading #1 (No Filter):")
  if (trimmed.length <= 44 && trimmed.endsWith(':') && !/^[0-9]/.test(trimmed)) {
    return { isHeadingLine: true, inlinePrefixLen: 0, isH1: false, isH2: false };
  }

  // Short ALL-CAPS heading line (no lowercase letters, at least 3 letters)
  const lettersOnly = trimmed.replace(/[^A-Za-z]/g, '');
  if (
    lettersOnly.length >= 3 &&
    lettersOnly === lettersOnly.toUpperCase() &&
    trimmed.length <= 42
  ) {
    return { isHeadingLine: true, inlinePrefixLen: 0, isH1: false, isH2: false };
  }

  // Inline prefix like "AIM: To study..." or "RESULT: Verified..." or "Step 1: Initialize..."
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 26) {
    const prefix = trimmed.slice(0, colonIdx);
    if (HEADING_KEYWORD_RE.test(prefix)) {
      return { isHeadingLine: false, inlinePrefixLen: colonIdx + 1, isH1: false, isH2: false };
    }
  }

  if (HEADING_KEYWORD_RE.test(trimmed) && trimmed.length <= 48) {
    return { isHeadingLine: true, inlinePrefixLen: 0, isH1: false, isH2: false };
  }

  return { isHeadingLine: false, inlinePrefixLen: 0, isH1: false, isH2: false };
}

/**
 * Precomputes the exact deterministic position, rotation, color (black heading vs blue paragraph),
 * and opacity of every character on an A4 page.
 */
export function buildPageLayout(
  text: string,
  pageIndex: number,
  settings: StudioSettings
): PageLayout {
  const style = getStyleById(settings.styleId);
  const mmToPxX = BASE_CANVAS_WIDTH / A4_WIDTH_MM;
  const mmToPxY = BASE_CANVAS_HEIGHT / A4_HEIGHT_MM;

  const isRecord = settings.paperId === 'record';

  // Exact safe writing bounds inside the AITS Kadapa ornamental blue border
  const leftPx = isRecord ? 104 : settings.marginLeftMm * mmToPxX;
  const rightPx = isRecord ? 110 : settings.marginRightMm * mmToPxX;
  const topPx = isRecord ? 302 : settings.marginTopMm * mmToPxY;
  const bottomPx = isRecord ? 94 : settings.marginBottomMm * mmToPxY;

  const headerReserve = isRecord ? 0 : settings.header.enabled ? 68 : 0;
  const footerReserve = isRecord ? 0 : settings.showPageNumbers ? 36 : 0;

  const startX =
    isRecord
      ? leftPx
      : leftPx + (settings.showMarginLine ? 12 : 0);
  const maxX = BASE_CANVAS_WIDTH - rightPx;
  const usableWidth = Math.max(140, maxX - startX);
  const maxY = BASE_CANVAS_HEIGHT - bottomPx - footerReserve;

  const lineHeight = Math.max(18, settings.lineSpacingPx * style.lineHeightMultiplier);
  const firstLineY = topPx + headerReserve + lineHeight * style.baselineOffset;

  const baseFontPx = Math.max(12, Math.round(settings.fontSizePx * style.sizeMultiplier));
  const measureCanvas = document.createElement('canvas');
  const ctx = measureCanvas.getContext('2d');
  if (!ctx) {
    return {
      glyphs: [],
      totalChars: 0,
      overflow: false,
      lineCount: 0,
      firstLineY,
      lineHeight,
      leftPx,
      rightPx,
      topPx,
      bottomPx,
    };
  }

  const rng = mulberry32(settings.randomSeed * 9973 + (pageIndex + 1) * 7919);
  const wobble = settings.wobbleAmount * style.wobbleScale;
  const pressure = settings.pressureVariation;
  const baseSlantRad = Math.tan(((settings.slantDeg + style.defaultSlant) * Math.PI) / 180) * 0.25;

  const headingColor = settings.dualInkMode ? settings.headingInkColor : settings.inkColor;
  const bodyColor = settings.inkColor;

  const glyphs: RenderedGlyph[] = [];
  let cursorY = firstLineY;
  let overflow = false;
  let lineCount = 0;

  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const rawLine = paragraphs[pIdx];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      cursorY += lineHeight * 0.72;
      if (cursorY > maxY) {
        overflow = true;
        break;
      }
      continue;
    }

    const { isHeadingLine, inlinePrefixLen, isH1, isH2 } = classifyLine(
      trimmed,
      settings.exactVerbatim
    );
    const isBullet = !settings.exactVerbatim && /^[-*•]\s+(?![0-9+\-×÷=])/.test(trimmed);
    const isIndented = /^\s{2,}/.test(rawLine) && !isBullet;

    const headingScale = isH1 ? 1.2 : isH2 ? 1.1 : isHeadingLine ? 1.04 : 1.0;
    const fontPx = Math.round(baseFontPx * headingScale);
    const weight = isHeadingLine || isH1 || isH2 ? 700 : style.defaultWeight;
    const cleanText = isH1
      ? trimmed.slice(2)
      : isH2
      ? trimmed.slice(3)
      : isBullet
      ? `•  ${trimmed.replace(/^[-*•]\s+/, '')}`
      : trimmed;

    const lineStartX = startX + (isBullet ? 12 : isIndented ? 26 : 0);

    if (isHeadingLine && lineCount > 0) {
      cursorY += lineHeight * 0.16;
    }

    if (cursorY > maxY) {
      overflow = true;
      break;
    }

    ctx.font = `${weight} ${fontPx}px ${style.fontFamily}`;

    const tokens = cleanText.split(/(\s+)/);
    const visualLines: Array<{ text: string; charOffset: number }> = [];
    let current = '';
    let currentW = 0;
    let totalConsumed = 0;
    let currentStartOffset = 0;

    for (const token of tokens) {
      let tokenW = 0;
      for (const ch of token) {
        tokenW += measureGlyphWidth(ctx, ch, settings, style.defaultLetterSpacing);
      }

      const maxLineW = usableWidth - (lineStartX - startX);
      if (current && currentW + tokenW > maxLineW && token.trim().length > 0) {
        const trimmedCurr = current.trimEnd();
        visualLines.push({ text: trimmedCurr, charOffset: currentStartOffset });
        currentStartOffset = totalConsumed;
        current = '';
        currentW = 0;
      }

      if (!current && tokenW > maxLineW && token.trim().length > 1) {
        for (const ch of token) {
          const cw = measureGlyphWidth(ctx, ch, settings, style.defaultLetterSpacing);
          if (currentW + cw > maxLineW && current) {
            visualLines.push({ text: current, charOffset: currentStartOffset });
            currentStartOffset = totalConsumed;
            current = ch;
            currentW = cw;
          } else {
            current += ch;
            currentW += cw;
          }
          totalConsumed += 1;
        }
      } else {
        if (!current && /^\s+$/.test(token)) {
          totalConsumed += token.length;
          currentStartOffset = totalConsumed;
          continue;
        }
        current += token;
        currentW += tokenW;
        totalConsumed += token.length;
      }
    }
    if (current.trimEnd()) {
      visualLines.push({ text: current.trimEnd(), charOffset: currentStartOffset });
    }

    for (let vIdx = 0; vIdx < visualLines.length; vIdx++) {
      if (cursorY > maxY) {
        overflow = true;
        break;
      }

      const { text: lineStr, charOffset } = visualLines[vIdx];
      const lineDriftX = (rng() - 0.5) * 4.2 * wobble;
      const lineDriftY = (rng() - 0.5) * 2.0 * wobble;
      const lineAngleWave = (rng() - 0.5) * 0.007 * wobble;

      let cursorX = lineStartX + lineDriftX + (isBullet && vIdx > 0 ? 14 : 0);
      const lineGlyphStartIdx = glyphs.length;
      const lineBaselineY = cursorY + lineDriftY;

      for (let cIdx = 0; cIdx < lineStr.length; cIdx++) {
        const ch = lineStr[cIdx];
        const globalIdx = charOffset + cIdx;
        const isInlineHeadingChar =
          !isHeadingLine && inlinePrefixLen > 0 && globalIdx < inlinePrefixLen;
        const glyphIsHeading = isHeadingLine || isInlineHeadingChar;
        const glyphColor = glyphIsHeading ? headingColor : bodyColor;
        const glyphWeight = glyphIsHeading ? 700 : weight;

        ctx.font = `${glyphWeight} ${fontPx}px ${style.fontFamily}`;
        const advance = measureGlyphWidth(ctx, ch, settings, style.defaultLetterSpacing);

        if (ch !== ' ') {
          const microY =
            Math.sin((cIdx + lineCount * 3) * 0.55) * 0.85 * wobble +
            (rng() - 0.5) * 1.9 * wobble +
            cIdx * lineAngleWave * 4;
          const microRot = (rng() - 0.5) * 0.05 * wobble;
          const microSkew = baseSlantRad + (rng() - 0.5) * 0.045 * wobble;
          const alphaJitter = 1 - rng() * 0.22 * pressure;
          const microSize = Math.max(10, fontPx + (rng() - 0.5) * 1.2 * wobble);

          glyphs.push({
            char: ch,
            x: cursorX,
            y: lineBaselineY + microY,
            rotation: microRot,
            skewX: microSkew,
            alpha: Math.max(0.5, Math.min(1, settings.inkOpacity * alphaJitter)),
            fontPx: microSize,
            weight: glyphWeight,
            width: advance,
            color: glyphColor,
            isHeading: glyphIsHeading,
          });
        }

        const spaceJitter =
          ch === ' ' ? (rng() - 0.5) * 2.4 * wobble : (rng() - 0.5) * 0.6 * wobble;
        cursorX += advance + spaceJitter;
      }

      // Subtle hand-drawn underline on major standalone headings in dual-ink mode
      if (isHeadingLine && settings.dualInkMode && glyphs.length > lineGlyphStartIdx) {
        const first = glyphs[lineGlyphStartIdx];
        first.isUnderlineStart = true;
        first.underlineWidth = Math.max(36, cursorX - first.x - 4);
        first.underlineY = lineBaselineY + 4.5;
      }

      lineCount += 1;
      cursorY += lineHeight * (isH1 ? 1.16 : isHeadingLine ? 1.05 : 1.0);
    }

    if (overflow) break;
  }

  return {
    glyphs,
    totalChars: glyphs.length,
    overflow,
    lineCount,
    firstLineY,
    lineHeight,
    leftPx,
    rightPx,
    topPx,
    bottomPx,
  };
}

/**
 * Draws the realistic A4 paper background — including the exact College Record Sheet photo
 * with crisp filled header boxes when paperId === 'record'.
 */
export function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  settings: StudioSettings,
  pageIndex: number,
  totalPages: number,
  layout: PageLayout
): void {
  const paper = getPaperById(settings.paperId);
  const w = BASE_CANVAS_WIDTH;
  const h = BASE_CANVAS_HEIGHT;

  if (settings.paperId === 'record') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    if (cachedRecordImg && cachedRecordImg.complete && cachedRecordImg.naturalWidth > 0) {
      ctx.drawImage(cachedRecordImg, 0, 0, w, h);
    }

    // Subtle paper grain if desired
    if (settings.paperGrain > 0.05) {
      const grain = getGrainCanvas();
      const pattern = ctx.createPattern(grain, 'repeat');
      if (pattern) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.45, settings.paperGrain * 0.65);
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }

    // Fill the printed header boxes accurately on the AITS Kadapa Record Sheet
    const style = getStyleById(settings.styleId);
    const headingColor = settings.dualInkMode ? settings.headingInkColor : settings.inkColor;
    const bodyColor = settings.inkColor;

    if (settings.header.enabled) {
      ctx.save();
      ctx.textBaseline = 'alphabetic';

      // Expt./Prog.No. value (left top box)
      if (settings.header.exptNo) {
        ctx.fillStyle = headingColor;
        ctx.globalAlpha = Math.min(0.95, settings.inkOpacity);
        ctx.font = `700 ${Math.round(17 * Math.min(1.12, style.sizeMultiplier))}px ${style.fontFamily}`;
        ctx.fillText(settings.header.exptNo, 206, 234);
      }

      // ROLL No. value (left bottom box)
      if (settings.header.rollNo) {
        ctx.fillStyle = bodyColor;
        ctx.globalAlpha = Math.min(0.92, settings.inkOpacity);
        ctx.font = `600 ${Math.round(13.5 * Math.min(1.08, style.sizeMultiplier))}px ${style.fontFamily}`;
        ctx.fillText(settings.header.rollNo, 174, 275, 70);
      }

      // Center wide box: Experiment / Record Title in crisp BLACK ink
      if (settings.header.subject) {
        ctx.fillStyle = headingColor;
        ctx.globalAlpha = Math.min(0.95, settings.inkOpacity);
        ctx.font = `700 ${Math.round(19 * Math.min(1.1, style.sizeMultiplier))}px ${style.fontFamily}`;
        ctx.textAlign = 'center';
        const title = settings.header.subject.trim();
        const maxTitleW = 368;
        if (ctx.measureText(title).width > maxTitleW) {
          const words = title.split(/\s+/);
          let line1 = '';
          let line2 = '';
          for (const word of words) {
            const candidate = line1 ? `${line1} ${word}` : word;
            if (ctx.measureText(candidate).width <= maxTitleW && !line2) {
              line1 = candidate;
            } else {
              line2 = line2 ? `${line2} ${word}` : word;
            }
          }
          ctx.fillText(line1, 446, 240, maxTitleW);
          if (line2) ctx.fillText(line2, 446, 268, maxTitleW);
        } else {
          ctx.fillText(title, 446, 255, maxTitleW);
        }
        ctx.textAlign = 'left';
      }

      // Right top box: Page No.
      if (settings.showPageNumbers) {
        ctx.fillStyle = headingColor;
        ctx.globalAlpha = Math.min(0.94, settings.inkOpacity);
        ctx.font = `700 ${Math.round(17 * Math.min(1.1, style.sizeMultiplier))}px ${style.fontFamily}`;
        ctx.fillText(`${pageIndex + 1}`, 742, 234);
      }

      // Right bottom box: DATE
      if (settings.header.date) {
        ctx.fillStyle = bodyColor;
        ctx.globalAlpha = Math.min(0.92, settings.inkOpacity);
        ctx.font = `600 ${Math.round(14 * Math.min(1.06, style.sizeMultiplier))}px ${style.fontFamily}`;
        ctx.fillText(settings.header.date, 712, 275, 88);
      }

      ctx.restore();
    } else if (settings.showPageNumbers) {
      ctx.save();
      ctx.fillStyle = headingColor;
      ctx.font = `700 ${Math.round(16 * Math.min(1.1, style.sizeMultiplier))}px ${style.fontFamily}`;
      ctx.fillText(`${pageIndex + 1}`, 742, 234);
      ctx.restore();
    }

    return;
  }

  // Standard procedural A4 paper textures (Lined, Plain, College, Exam, Grid, Dotted, Parchment)
  ctx.fillStyle = paper.bgHex;
  ctx.fillRect(0, 0, w, h);

  const edgeGrad = ctx.createRadialGradient(w * 0.45, h * 0.4, w * 0.15, w * 0.5, h * 0.5, h * 0.72);
  edgeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  edgeGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
  edgeGrad.addColorStop(1, 'rgba(28, 22, 16, 0.08)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, w, h);

  const spineGrad = ctx.createLinearGradient(0, 0, 34, 0);
  spineGrad.addColorStop(0, 'rgba(20, 18, 16, 0.065)');
  spineGrad.addColorStop(1, 'rgba(20, 18, 16, 0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, 34, h);

  if (settings.paperGrain > 0.02) {
    const grain = getGrainCanvas();
    const pattern = ctx.createPattern(grain, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, settings.paperGrain * 1.15);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  const startLineY = layout.firstLineY + 5;
  const bottomLimit = h - layout.bottomPx - (settings.showPageNumbers ? 24 : 0);

  ctx.save();
  if (settings.paperId === 'ruled' || settings.paperId === 'college' || settings.paperId === 'exam') {
    const ruleStep =
      settings.paperId === 'college' ? Math.max(24, layout.lineHeight * 0.85) : layout.lineHeight;

    if (settings.header.enabled && settings.paperId === 'exam') {
      ctx.fillStyle = paper.headerBg;
      ctx.fillRect(layout.leftPx - 14, layout.topPx - 8, w - layout.leftPx - layout.rightPx + 28, 56);
      ctx.strokeStyle = 'rgba(54, 70, 92, 0.34)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(layout.leftPx - 14, layout.topPx - 8, w - layout.leftPx - layout.rightPx + 28, 56);
    }

    const headerRuleY = startLineY - layout.lineHeight;
    if (headerRuleY > 30) {
      ctx.strokeStyle = settings.paperId === 'exam' ? paper.marginColor : paper.lineColor;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, headerRuleY);
      ctx.lineTo(w, headerRuleY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, headerRuleY + 4);
      ctx.lineTo(w, headerRuleY + 4);
      ctx.stroke();
    }

    ctx.strokeStyle = paper.lineColor;
    ctx.lineWidth = 1;
    for (let y = startLineY; y <= bottomLimit; y += ruleStep) {
      ctx.beginPath();
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(w, Math.round(y) + 0.5);
      ctx.stroke();
    }
  } else if (settings.paperId === 'grid') {
    const step = 21.4;
    ctx.strokeStyle = paper.lineColor;
    ctx.lineWidth = 0.8;
    for (let x = step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = paper.marginColor;
    ctx.lineWidth = 1.1;
    ctx.strokeRect(
      layout.leftPx - 8,
      layout.topPx - 8,
      w - layout.leftPx - layout.rightPx + 16,
      h - layout.topPx - layout.bottomPx + 16
    );
  } else if (settings.paperId === 'dotted') {
    const step = 21.4;
    ctx.fillStyle = paper.lineColor;
    for (let y = step; y < h - step / 2; y += step) {
      for (let x = step; x < w - step / 2; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (settings.paperId === 'parchment') {
    ctx.strokeStyle = 'rgba(130, 102, 72, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(26, 26, w - 52, h - 52);
    ctx.strokeStyle = 'rgba(130, 102, 72, 0.14)';
    ctx.strokeRect(32, 32, w - 64, h - 64);
  }

  if (settings.showMarginLine) {
    const mx = layout.leftPx - 4;
    ctx.strokeStyle = paper.marginColor;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(mx, 0);
    ctx.lineTo(mx, h);
    ctx.stroke();
    if (settings.paperId === 'exam') {
      ctx.beginPath();
      ctx.moveTo(mx + 4.5, 0);
      ctx.lineTo(mx + 4.5, h);
      ctx.stroke();
    }
    // On Plain A4, also show a subtle top margin hairline when margin line is enabled
    if (settings.paperId === 'blank') {
      const ty = Math.max(24, layout.topPx);
      ctx.strokeStyle = 'rgba(196, 74, 84, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, ty);
      ctx.lineTo(w, ty);
      ctx.stroke();
    }
  }

  if (settings.showBinderHoles) {
    const holeX = 34;
    const positions = [h * 0.16, h * 0.5, h * 0.84];
    for (const hy of positions) {
      ctx.fillStyle = '#0c0f18';
      ctx.beginPath();
      ctx.arc(holeX, hy, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(holeX, hy, 13.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(holeX, hy, 16, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();

  if (settings.header.enabled) {
    const style = getStyleById(settings.styleId);
    const headerY = Math.max(40, layout.topPx + 18);
    const headingColor = settings.dualInkMode ? settings.headingInkColor : settings.inkColor;
    ctx.save();
    ctx.fillStyle = headingColor;
    ctx.globalAlpha = Math.min(0.88, settings.inkOpacity * 0.9);
    ctx.font = `700 ${Math.round(16 * Math.min(1.12, style.sizeMultiplier))}px ${style.fontFamily}`;

    const leftText = settings.header.subject || '';
    const rightTop = settings.header.date || '';
    const leftSub = [
      settings.header.exptNo ? `Expt #${settings.header.exptNo}` : '',
      settings.header.studentName,
      settings.header.rollNo,
    ]
      .filter(Boolean)
      .join('  ·  ');

    if (leftText) ctx.fillText(leftText, layout.leftPx + 10, headerY);
    if (rightTop) {
      ctx.textAlign = 'right';
      ctx.fillText(rightTop, w - layout.rightPx, headerY);
      ctx.textAlign = 'left';
    }
    if (leftSub) {
      ctx.fillStyle = settings.inkColor;
      ctx.globalAlpha = Math.min(0.75, settings.inkOpacity * 0.78);
      ctx.font = `400 ${Math.round(14 * Math.min(1.12, style.sizeMultiplier))}px ${style.fontFamily}`;
      ctx.fillText(leftSub, layout.leftPx + 10, headerY + 24);
    }
    ctx.restore();
  }

  if (settings.showPageNumbers) {
    ctx.save();
    ctx.fillStyle = 'rgba(54, 62, 78, 0.62)';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      `Page ${pageIndex + 1} / ${totalPages}`,
      w - layout.rightPx,
      h - Math.max(22, layout.bottomPx * 0.55)
    );
    ctx.restore();
  }
}

export interface RenderOptions {
  progress: number;
  scale?: number;
  showPenCursor?: boolean;
  skipBackground?: boolean;
}

/**
 * Draws a contiguous slice of completed glyphs [startIndex, endIndex) onto a scaled canvas.
 * Used by the video exporter to commit newly finished characters incrementally instead of
 * re-drawing the entire page on every frame.
 */
export function drawGlyphRange(
  ctx: CanvasRenderingContext2D,
  layout: PageLayout,
  settings: StudioSettings,
  startIndex: number,
  endIndex: number,
  scale = 1
): void {
  const from = Math.max(0, startIndex);
  const to = Math.min(layout.glyphs.length, endIndex);
  if (from >= to) return;

  const style = getStyleById(settings.styleId);
  const useBleed = settings.inkBleed > 0.05;
  let lastFont = '';

  ctx.save();
  ctx.scale(scale, scale);
  ctx.textBaseline = 'alphabetic';

  for (let i = from; i < to; i++) {
    const g = layout.glyphs[i];
    const fontStr = `${g.weight} ${g.fontPx.toFixed(1)}px ${style.fontFamily}`;

    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.transform(1, Math.sin(g.rotation), g.skewX, 1, 0, 0);
    if (fontStr !== lastFont) {
      ctx.font = fontStr;
      lastFont = fontStr;
    }
    ctx.fillStyle = g.color;
    ctx.globalAlpha = g.alpha;

    if (useBleed) {
      ctx.shadowColor = g.color;
      ctx.shadowBlur = settings.inkBleed * 1.1;
    }

    ctx.fillText(g.char, 0, 0);

    if (g.isHeading) {
      ctx.globalAlpha = g.alpha * 0.25;
      ctx.fillText(g.char, 0.38, 0.15);
    }

    ctx.restore();

    if (g.isUnderlineStart && g.underlineWidth && g.underlineY) {
      ctx.save();
      ctx.strokeStyle = g.color;
      ctx.globalAlpha = Math.min(0.65, settings.inkOpacity * 0.7);
      ctx.lineWidth = 1.45;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(g.x, g.underlineY);
      ctx.quadraticCurveTo(
        g.x + g.underlineWidth * 0.5,
        g.underlineY + 1.8,
        g.x + g.underlineWidth,
        g.underlineY - 0.5
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Draws only the single partially-revealed glyph and animated fountain pen nib for smooth 60fps video recording.
 */
export function drawActiveGlyphAndNib(
  ctx: CanvasRenderingContext2D,
  layout: PageLayout,
  settings: StudioSettings,
  progress: number,
  scale: number,
  showPenCursor: boolean
): void {
  const total = layout.glyphs.length;
  const clamped = Math.max(0, Math.min(1, progress));
  if (total === 0 || clamped >= 1) return;

  const floatCount = clamped * total;
  const fullCount = Math.floor(floatCount);
  const frac = floatCount - fullCount;
  if (fullCount >= total) return;

  const style = getStyleById(settings.styleId);
  const g = layout.glyphs[fullCount];

  ctx.save();
  ctx.scale(scale, scale);
  ctx.textBaseline = 'alphabetic';

  if (frac > 0.01) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.transform(1, Math.sin(g.rotation), g.skewX, 1, 0, 0);
    ctx.font = `${g.weight} ${g.fontPx.toFixed(1)}px ${style.fontFamily}`;
    ctx.fillStyle = g.color;
    ctx.globalAlpha = g.alpha * Math.min(1, 0.35 + frac * 0.65);
    ctx.beginPath();
    ctx.rect(-6, -g.fontPx * 1.35, (g.width + 12) * Math.min(1, frac * 1.15), g.fontPx * 1.9);
    ctx.clip();
    ctx.fillText(g.char, 0, 0);
    if (g.isHeading) {
      ctx.globalAlpha = g.alpha * 0.25;
      ctx.fillText(g.char, 0.38, 0.15);
    }
    ctx.restore();

    if (g.isUnderlineStart && g.underlineWidth && g.underlineY) {
      const drawW = Math.min(g.underlineWidth, g.underlineWidth * frac);
      ctx.save();
      ctx.strokeStyle = g.color;
      ctx.globalAlpha = Math.min(0.65, settings.inkOpacity * 0.7);
      ctx.lineWidth = 1.45;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(g.x, g.underlineY);
      ctx.quadraticCurveTo(g.x + drawW * 0.5, g.underlineY + 1.8, g.x + drawW, g.underlineY - 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (showPenCursor && settings.showPenCursor && clamped > 0.001 && clamped < 0.999) {
    const nibX = g.x + g.width * frac;
    const nibY = g.y - 2;
    const activeColor = g.color;
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(activeColor) ? activeColor : '#193b8c';

    ctx.save();
    const glow = ctx.createRadialGradient(nibX, nibY, 0, nibX, nibY, 16);
    glow.addColorStop(0, safeColor);
    glow.addColorStop(0.28, `${safeColor}55`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(nibX, nibY, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(nibX, nibY);
    ctx.rotate(-0.62);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.beginPath();
    ctx.ellipse(18, 22, 22, 4, 0.18, 0, Math.PI * 2);
    ctx.fill();

    const barrelGrad = ctx.createLinearGradient(0, -6, 0, 6);
    barrelGrad.addColorStop(0, '#1e293b');
    barrelGrad.addColorStop(0.45, '#475569');
    barrelGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = barrelGrad;
    ctx.beginPath();
    ctx.moveTo(22, -4.5);
    ctx.lineTo(106, -6.5);
    ctx.lineTo(106, 6.5);
    ctx.lineTo(22, 4.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d4af63';
    ctx.fillRect(20, -5, 4.5, 10);

    const nibGrad = ctx.createLinearGradient(0, -4, 22, 4);
    nibGrad.addColorStop(0, '#e2e8f0');
    nibGrad.addColorStop(0.6, '#94a3b8');
    nibGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = nibGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(20, -5);
    ctx.lineTo(20, 5);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(12, 0);
    ctx.stroke();

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders an A4 page with Black headings and Blue paragraph ink onto any Canvas 2D context.
 */
export function renderHandwrittenPage(
  ctx: CanvasRenderingContext2D,
  layout: PageLayout,
  settings: StudioSettings,
  pageIndex: number,
  totalPages: number,
  options: RenderOptions
): void {
  const scale = options.scale ?? 1;
  const clamped = Math.max(0, Math.min(1, options.progress));

  if (!options.skipBackground) {
    ctx.save();
    ctx.scale(scale, scale);
    drawPaperBackground(ctx, settings, pageIndex, totalPages, layout);
    ctx.restore();
  }

  const total = layout.glyphs.length;
  const fullCount = Math.floor(clamped * total);

  if (fullCount > 0) {
    drawGlyphRange(ctx, layout, settings, 0, fullCount, scale);
  }
  drawActiveGlyphAndNib(
    ctx,
    layout,
    settings,
    clamped,
    scale,
    Boolean(options.showPenCursor)
  );
}

/**
 * Helper to render a full high-DPI A4 page onto a fresh offscreen canvas for exports.
 */
export function renderPageToCanvas(
  text: string,
  pageIndex: number,
  totalPages: number,
  settings: StudioSettings,
  targetWidthPx = 1240
): HTMLCanvasElement {
  const scale = targetWidthPx / BASE_CANVAS_WIDTH;
  const targetHeightPx = Math.round(BASE_CANVAS_HEIGHT * scale);
  const canvas = document.createElement('canvas');
  canvas.width = targetWidthPx;
  canvas.height = targetHeightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const layout = buildPageLayout(text, pageIndex, settings);
  renderHandwrittenPage(ctx, layout, settings, pageIndex, totalPages, {
    progress: 1,
    scale,
    showPenCursor: false,
  });

  return canvas;
}
