import { DiagramNode, DiagramSpec, DiagramWaveform, WaveformKind } from '../types';

export interface DiagramThemePalette {
  bgStart: string;
  bgEnd: string;
  gridDot: string;
  gridLine: string;
  border: string;
  bracket: string;
  titleColor: string;
  subtitleColor: string;
  nodeFillTop: string;
  nodeFillBottom: string;
  nodeStroke: string;
  nodeActiveStroke: string;
  nodeText: string;
  nodeSubtext: string;
  edgeColor: string;
  edgeActiveColor: string;
  pulseColor: string;
  chipBg: string;
  chipBorder: string;
  chipText: string;
  waveBg: string;
  waveGrid: string;
  waveAxis: string;
}

const BLUEPRINT_THEME: DiagramThemePalette = {
  bgStart: 'rgba(9, 15, 30, 0.96)',
  bgEnd: 'rgba(5, 9, 18, 0.98)',
  gridDot: 'rgba(125, 190, 255, 0.18)',
  gridLine: 'rgba(56, 130, 220, 0.08)',
  border: 'rgba(125, 190, 255, 0.24)',
  bracket: 'rgba(125, 211, 252, 0.72)',
  titleColor: '#f0f7ff',
  subtitleColor: '#7dd3fc',
  nodeFillTop: 'rgba(22, 36, 62, 0.95)',
  nodeFillBottom: 'rgba(12, 20, 38, 0.96)',
  nodeStroke: 'rgba(148, 163, 184, 0.44)',
  nodeActiveStroke: '#7dd3fc',
  nodeText: '#f8fafc',
  nodeSubtext: '#93c5fd',
  edgeColor: 'rgba(148, 163, 184, 0.48)',
  edgeActiveColor: '#38bdf8',
  pulseColor: '#e0f2fe',
  chipBg: 'rgba(56, 189, 248, 0.11)',
  chipBorder: 'rgba(56, 189, 248, 0.26)',
  chipText: '#bae6fd',
  waveBg: 'rgba(4, 8, 16, 0.82)',
  waveGrid: 'rgba(96, 165, 250, 0.12)',
  waveAxis: 'rgba(148, 163, 184, 0.36)',
};

const NOTEBOOK_THEME: DiagramThemePalette = {
  bgStart: '#fcfaf4',
  bgEnd: '#f1ece0',
  gridDot: 'rgba(30, 64, 140, 0.16)',
  gridLine: 'rgba(30, 64, 140, 0.08)',
  border: 'rgba(30, 58, 138, 0.28)',
  bracket: 'rgba(25, 59, 140, 0.75)',
  titleColor: '#0f172a',
  subtitleColor: '#1e40af',
  nodeFillTop: '#ffffff',
  nodeFillBottom: '#f4f7fc',
  nodeStroke: '#1e3a8a',
  nodeActiveStroke: '#111827',
  nodeText: '#0f172a',
  nodeSubtext: '#1d4ed8',
  edgeColor: 'rgba(25, 59, 140, 0.52)',
  edgeActiveColor: '#0f172a',
  pulseColor: '#1d4ed8',
  chipBg: 'rgba(25, 59, 140, 0.07)',
  chipBorder: 'rgba(25, 59, 140, 0.22)',
  chipText: '#1e3a8a',
  waveBg: '#ffffff',
  waveGrid: 'rgba(30, 64, 140, 0.1)',
  waveAxis: 'rgba(71, 85, 105, 0.42)',
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

function colorWithAlpha(color: string, alpha: number, fallbackHex = '#60a5fa'): string {
  const clean = (color || '').trim();
  const a = clamp01(alpha);
  // 6-digit hex
  const m6 = clean.match(/^#([0-9a-fA-F]{6})$/);
  if (m6) {
    const r = parseInt(m6[1].slice(0, 2), 16);
    const g = parseInt(m6[1].slice(2, 4), 16);
    const b = parseInt(m6[1].slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  // 3-digit hex
  const m3 = clean.match(/^#([0-9a-fA-F]{3})$/);
  if (m3) {
    const r = parseInt(m3[1][0] + m3[1][0], 16);
    const g = parseInt(m3[1][1] + m3[1][1], 16);
    const b = parseInt(m3[1][2] + m3[1][2], 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  // rgb(...) / rgba(...)
  const rgbMatch = clean.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${a})`;
  }
  // Named fallback: use safe default hex
  const f = fallbackHex.replace('#', '');
  const r = parseInt(f.slice(0, 2), 16);
  const g = parseInt(f.slice(2, 4), 16);
  const b = parseInt(f.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

// Cache static CAD frame, grid lines, dot intersections, and corner brackets
let cachedDiagramBgKey = '';
let cachedDiagramBgCanvas: HTMLCanvasElement | null = null;

function getDiagramBgCanvas(
  w: number,
  h: number,
  themeName: 'blueprint' | 'notebook',
  palette: DiagramThemePalette
): HTMLCanvasElement {
  const iw = Math.max(1, Math.round(w));
  const ih = Math.max(1, Math.round(h));
  const key = `${iw}x${ih}:${themeName}`;
  if (cachedDiagramBgCanvas && cachedDiagramBgKey === key) {
    return cachedDiagramBgCanvas;
  }

  const c = cachedDiagramBgCanvas || document.createElement('canvas');
  c.width = iw;
  c.height = ih;
  const bctx = c.getContext('2d');
  if (bctx) {
    bctx.clearRect(0, 0, iw, ih);
    drawRoundedRect(bctx, 0, 0, iw, ih, 16);
    const bgGrad = bctx.createLinearGradient(0, 0, iw, ih);
    bgGrad.addColorStop(0, palette.bgStart);
    bgGrad.addColorStop(1, palette.bgEnd);
    bctx.fillStyle = bgGrad;
    bctx.fill();
    bctx.strokeStyle = palette.border;
    bctx.lineWidth = 1.25;
    bctx.stroke();

    bctx.save();
    drawRoundedRect(bctx, 1, 1, iw - 2, ih - 2, 15);
    bctx.clip();

    const gridStep = Math.max(24, Math.round(iw / 20));
    bctx.strokeStyle = palette.gridLine;
    bctx.lineWidth = 1;
    bctx.beginPath();
    for (let gx = gridStep; gx < iw; gx += gridStep) {
      bctx.moveTo(gx, 0);
      bctx.lineTo(gx, ih);
    }
    for (let gy = gridStep; gy < ih; gy += gridStep) {
      bctx.moveTo(0, gy);
      bctx.lineTo(iw, gy);
    }
    bctx.stroke();

    // Fast single-path dot grid (tiny rects render much faster than hundreds of arcs)
    bctx.fillStyle = palette.gridDot;
    for (let gx = gridStep; gx < iw; gx += gridStep) {
      for (let gy = gridStep; gy < ih; gy += gridStep) {
        bctx.fillRect(gx - 1, gy - 1, 2, 2);
      }
    }

    drawCornerBrackets(bctx, 9, 9, iw - 18, ih - 18, 12, palette.bracket);
    bctx.restore();
  }

  cachedDiagramBgCanvas = c;
  cachedDiagramBgKey = key;
  return c;
}

// Cache resolved node layout so repulsion solver does not re-run every animation frame
let cachedLayoutKey = '';
let cachedLayoutSpec: DiagramSpec | null = null;
let cachedLayoutMap: Map<string, { nx: number; ny: number; node: DiagramNode }> | null = null;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Generates an intelligent fallback animated diagram from any page's exact text
 * so every video always shows rich visual diagrams even before AI runs.
 */
export function buildFallbackDiagram(title: string, text: string): DiagramSpec {
  const lower = `${title} ${text}`.toLowerCase();

  if (/rectifier|diode|1n4007|capacitor|resistor|cro|ripple|transformer/.test(lower)) {
    const isFullWave = /full[- ]wave|bridge/.test(lower);
    return {
      title: isFullWave ? 'Full-Wave Bridge Rectifier & Filter' : 'Half-Wave Rectifier & Filter',
      type: 'circuit',
      nodes: [
        { id: 'ac', label: 'AC Supply', sublabel: '230V · 50Hz', x: 0.14, y: 0.48, kind: 'source', stepIndex: 0 },
        { id: 'd1', label: 'Diode', sublabel: isFullWave ? '4 × 1N4007' : '1N4007', x: 0.39, y: 0.28, kind: 'diode', stepIndex: 1 },
        { id: 'cap', label: 'Filter Cap', sublabel: '470 µF', x: 0.63, y: 0.68, kind: 'capacitor', stepIndex: 2 },
        { id: 'load', label: 'Load RL', sublabel: '1 kΩ', x: 0.86, y: 0.44, kind: 'resistor', stepIndex: 2 },
      ],
      edges: [
        { from: 'ac', to: 'd1', label: 'AC Input', stepIndex: 0 },
        { from: 'd1', to: 'load', label: 'Forward Bias', stepIndex: 1 },
        { from: 'd1', to: 'cap', label: 'Charge', stepIndex: 1 },
        { from: 'cap', to: 'load', label: 'Smooth DC', stepIndex: 3 },
      ],
      waveforms: [
        { label: 'Input AC (Vm)', kind: 'sine', color: '#60a5fa', stepIndex: 0 },
        {
          label: isFullWave ? 'Bridge Output' : 'Half-Wave Out',
          kind: isFullWave ? 'fullwave' : 'halfwave',
          color: '#fbbf24',
          stepIndex: 1,
        },
        { label: 'Filtered DC', kind: 'filtered_dc', color: '#34d399', stepIndex: 3 },
      ],
      annotations: ['RL = 1 kΩ', 'C = 470 µF', isFullWave ? 'Vdc = 2Vm ÷ π' : 'Vdc = Vm ÷ π'],
    };
  }

  if (/filter|rc|bode|cutoff|frequency|hz|nyquist|signal|wave|spectrum/.test(lower)) {
    return {
      title: title || 'Signal & Response Analysis',
      type: 'waveform',
      nodes: [
        { id: 'in', label: 'Input Signal', sublabel: 'x(t)', x: 0.16, y: 0.48, kind: 'source', stepIndex: 0 },
        { id: 'stage', label: 'RC Network', sublabel: 'R & C', x: 0.48, y: 0.36, kind: 'resistor', stepIndex: 1 },
        { id: 'cap', label: 'Shunt Cap', sublabel: 'fc Cutoff', x: 0.64, y: 0.72, kind: 'capacitor', stepIndex: 2 },
        { id: 'out', label: 'Output y(t)', sublabel: 'Filtered', x: 0.85, y: 0.46, kind: 'output', stepIndex: 3 },
      ],
      edges: [
        { from: 'in', to: 'stage', label: 'Vin(t)', stepIndex: 0 },
        { from: 'stage', to: 'cap', label: 'Phase Lag', stepIndex: 1 },
        { from: 'stage', to: 'out', label: 'Gain H(f)', stepIndex: 2 },
        { from: 'cap', to: 'out', label: 'Attenuate', stepIndex: 3 },
      ],
      waveforms: [
        { label: 'Input Sine', kind: 'sine', color: '#60a5fa', frequency: 2.2, stepIndex: 0 },
        { label: 'Clock / Sample', kind: 'square', color: '#f472b6', frequency: 3.0, stepIndex: 1 },
        { label: 'Output Response', kind: 'triangle', color: '#34d399', frequency: 1.8, stepIndex: 2 },
      ],
      annotations: ['fc = 1 ÷ (2πRC)', 'Phase Shift', 'Gain Roll-Off'],
    };
  }

  if (/program|algorithm|search|array|loop|binary|sort|code|output/.test(lower)) {
    return {
      title: title || 'Algorithm Execution Flow',
      type: 'flowchart',
      nodes: [
        { id: 'in', label: 'Input Data', sublabel: 'Read Values', x: 0.16, y: 0.34, kind: 'input', stepIndex: 0 },
        { id: 'proc', label: 'Process Step', sublabel: 'Evaluate', x: 0.48, y: 0.3, kind: 'process', stepIndex: 1 },
        { id: 'cond', label: 'Condition?', sublabel: 'Check Rule', x: 0.5, y: 0.72, kind: 'decision', stepIndex: 2 },
        { id: 'out', label: 'Result Out', sublabel: 'Print Final', x: 0.84, y: 0.5, kind: 'output', stepIndex: 3 },
      ],
      edges: [
        { from: 'in', to: 'proc', label: 'Load', stepIndex: 0 },
        { from: 'proc', to: 'cond', label: 'Iterate', stepIndex: 1 },
        { from: 'cond', to: 'out', label: 'Match / Done', stepIndex: 2 },
        { from: 'proc', to: 'out', label: 'Return', stepIndex: 3 },
      ],
      annotations: ['Start → Input → Decision → Output'],
    };
  }

  const detectedHeadings = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[A-Z][A-Z\s/0-9#]{2,20}:/.test(l))
    .map((l) => l.split(':')[0].trim())
    .slice(0, 4);

  const labels =
    detectedHeadings.length >= 3
      ? detectedHeadings
      : ['CONCEPT', 'PRINCIPLE', 'ANALYSIS', 'RESULT'];

  const positions = [
    { x: 0.15, y: 0.5 },
    { x: 0.38, y: 0.33 },
    { x: 0.62, y: 0.67 },
    { x: 0.85, y: 0.48 },
  ];

  const nodes: DiagramNode[] = labels.map((lbl, idx) => ({
    id: `s${idx}`,
    label: lbl,
    sublabel: `Step ${idx + 1}`,
    x: positions[idx]?.x ?? 0.5,
    y: positions[idx]?.y ?? 0.5,
    kind: idx === 0 ? 'input' : idx === labels.length - 1 ? 'output' : 'concept',
    stepIndex: idx,
  }));

  return {
    title: title || 'Concept Flow Diagram',
    type: 'block',
    nodes,
    edges: nodes.slice(0, -1).map((n, idx) => ({
      from: n.id,
      to: nodes[idx + 1].id,
      label: `Stage ${idx + 2}`,
      stepIndex: idx + 1,
    })),
    annotations: labels.map((l, i) => `${i + 1}. ${l}`),
  };
}

/**
 * Draws detailed animated electronic / schematic symbols inside a node.
 */
function drawNodeSymbol(
  ctx: CanvasRenderingContext2D,
  kind: DiagramNode['kind'],
  cx: number,
  cy: number,
  color: string,
  size: number,
  timeSec: number,
  isCurrent: boolean
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = isCurrent ? 2.2 : 1.85;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'source') {
    // Circle body
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    // Terminal leads
    ctx.beginPath();
    ctx.moveTo(cx - size * 1.05, cy);
    ctx.lineTo(cx - size * 0.68, cy);
    ctx.moveTo(cx + size * 0.68, cy);
    ctx.lineTo(cx + size * 1.05, cy);
    ctx.stroke();
    // Live oscillating sine wave inside source
    ctx.beginPath();
    for (let i = -10; i <= 10; i++) {
      const px = cx + (i / 10) * size * 0.44;
      const py = cy - Math.sin((i / 10) * Math.PI + timeSec * 4) * size * 0.24;
      if (i === -10) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (kind === 'diode') {
    // Leads
    ctx.beginPath();
    ctx.moveTo(cx - size * 1.02, cy);
    ctx.lineTo(cx - size * 0.36, cy);
    ctx.moveTo(cx + size * 0.36, cy);
    ctx.lineTo(cx + size * 1.02, cy);
    ctx.stroke();
    // Filled semi-transparent PN triangle
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.36, cy - size * 0.44);
    ctx.lineTo(cx + size * 0.34, cy);
    ctx.lineTo(cx - size * 0.36, cy + size * 0.44);
    ctx.closePath();
    ctx.save();
    ctx.globalAlpha *= 0.24;
    ctx.fill();
    ctx.restore();
    ctx.stroke();
    // Cathode bar
    ctx.beginPath();
    ctx.moveTo(cx + size * 0.36, cy - size * 0.46);
    ctx.lineTo(cx + size * 0.36, cy + size * 0.46);
    ctx.stroke();
    // Electron arrow glow when active
    if (isCurrent) {
      const dotX = cx - size * 0.6 + ((timeSec * 1.2) % 1) * size * 1.2;
      ctx.beginPath();
      ctx.arc(dotX, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'capacitor') {
    // Glow charge band between plates
    const charge = 0.2 + 0.25 * (0.5 + 0.5 * Math.sin(timeSec * 3.2));
    ctx.save();
    ctx.globalAlpha *= charge;
    ctx.fillRect(cx - size * 0.54, cy - size * 0.14, size * 1.08, size * 0.3);
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.78);
    ctx.lineTo(cx, cy - size * 0.16);
    ctx.moveTo(cx - size * 0.58, cy - size * 0.16);
    ctx.lineTo(cx + size * 0.58, cy - size * 0.16);
    ctx.moveTo(cx - size * 0.58, cy + size * 0.18);
    ctx.lineTo(cx + size * 0.58, cy + size * 0.18);
    ctx.moveTo(cx, cy + size * 0.18);
    ctx.lineTo(cx, cy + size * 0.78);
    ctx.stroke();
    // + mark
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.fillText('+', cx + size * 0.34, cy - size * 0.32);
  } else if (kind === 'resistor') {
    ctx.beginPath();
    ctx.moveTo(cx - size * 1.05, cy);
    ctx.lineTo(cx - size * 0.62, cy);
    ctx.lineTo(cx - size * 0.46, cy - size * 0.36);
    ctx.lineTo(cx - size * 0.22, cy + size * 0.36);
    ctx.lineTo(cx + size * 0.02, cy - size * 0.36);
    ctx.lineTo(cx + size * 0.26, cy + size * 0.36);
    ctx.lineTo(cx + size * 0.48, cy - size * 0.36);
    ctx.lineTo(cx + size * 0.62, cy);
    ctx.lineTo(cx + size * 1.05, cy);
    ctx.stroke();
    // Terminal dots
    ctx.beginPath();
    ctx.arc(cx - size * 1.05, cy, 1.8, 0, Math.PI * 2);
    ctx.arc(cx + size * 1.05, cy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ground') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.58);
    ctx.lineTo(cx, cy);
    ctx.moveTo(cx - size * 0.6, cy);
    ctx.lineTo(cx + size * 0.6, cy);
    ctx.moveTo(cx - size * 0.38, cy + size * 0.26);
    ctx.lineTo(cx + size * 0.38, cy + size * 0.26);
    ctx.moveTo(cx - size * 0.16, cy + size * 0.52);
    ctx.lineTo(cx + size * 0.16, cy + size * 0.52);
    ctx.stroke();
  }

  ctx.restore();
}

function sampleWaveform(kind: WaveformKind, phase: number): number {
  switch (kind) {
    case 'sine':
      return Math.sin(phase);
    case 'halfwave':
      return Math.max(0, Math.sin(phase));
    case 'fullwave':
      return Math.abs(Math.sin(phase));
    case 'filtered_dc': {
      const rect = Math.abs(Math.sin(phase));
      return 0.72 + 0.18 * Math.pow(rect, 0.7);
    }
    case 'square':
      return Math.sin(phase) >= 0 ? 0.8 : -0.8;
    case 'triangle':
      return (2 / Math.PI) * Math.asin(Math.sin(phase));
    default:
      return Math.sin(phase);
  }
}

function drawWaveformsStrip(
  ctx: CanvasRenderingContext2D,
  waveforms: DiagramWaveform[],
  x: number,
  y: number,
  w: number,
  h: number,
  progress: number,
  totalSteps: number,
  theme: DiagramThemePalette,
  timePhase: number
): void {
  const count = Math.min(3, waveforms.length);
  if (count === 0) return;

  const gap = 10;
  const colW = (w - gap * (count - 1)) / count;

  for (let i = 0; i < count; i++) {
    const wf = waveforms[i];
    const wx = x + i * (colW + gap);
    const stepIdx = wf.stepIndex ?? i;
    const appearStart = stepIdx / Math.max(1, totalSteps + 0.5);
    const localT = clamp01((progress - appearStart * 0.75) / 0.28);
    if (localT <= 0.01) continue;

    const ease = easeOutCubic(localT);
    const waveColor = wf.color || (i === 0 ? '#60a5fa' : i === 1 ? '#fbbf24' : '#34d399');

    ctx.save();
    ctx.globalAlpha = ease;

    // Oscilloscope card frame
    drawRoundedRect(ctx, wx, y, colW, h, 9);
    ctx.fillStyle = theme.waveBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Channel tag & label
    ctx.fillStyle = waveColor;
    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.fillText(`CH${i + 1}`, wx + 8, y + 13);

    ctx.fillStyle = theme.nodeText;
    ctx.font = '600 9.5px "DM Sans", sans-serif';
    ctx.fillText(wf.label, wx + 30, y + 13, colW - 38);

    const plotX = wx + 8;
    const plotY = y + 20;
    const plotW = colW - 16;
    const plotH = h - 26;
    const midY = plotY + plotH * 0.54;
    const amp = plotH * 0.38 * (wf.amplitude ?? 1);

    // Fine oscilloscope graticule grid
    ctx.strokeStyle = theme.waveGrid;
    ctx.lineWidth = 0.75;
    for (let gx = 1; gx < 6; gx++) {
      const lx = plotX + (plotW * gx) / 6;
      ctx.beginPath();
      ctx.moveTo(lx, plotY);
      ctx.lineTo(lx, plotY + plotH);
      ctx.stroke();
    }
    for (let gy = 0; gy <= 2; gy++) {
      const ly = plotY + (plotH * gy) / 2;
      ctx.beginPath();
      ctx.moveTo(plotX, ly);
      ctx.lineTo(plotX + plotW, ly);
      ctx.stroke();
    }

    // Center axis baseline
    ctx.strokeStyle = theme.waveAxis;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(plotX, midY);
    ctx.lineTo(plotX + plotW, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Compute live waveform path
    const freq = wf.frequency ?? 2.4;
    const samples = 48;
    const drawSamples = Math.max(2, Math.floor(samples * ease));

    // Soft area fill under waveform
    ctx.beginPath();
    ctx.moveTo(plotX, midY);
    for (let s = 0; s <= drawSamples; s++) {
      const frac = s / samples;
      const px = plotX + frac * plotW;
      const phase = frac * Math.PI * 2 * freq - timePhase * 1.65;
      const val = sampleWaveform(wf.kind, phase);
      ctx.lineTo(px, midY - val * amp);
    }
    ctx.lineTo(plotX + (drawSamples / samples) * plotW, midY);
    ctx.closePath();
    const fillGrad = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
    fillGrad.addColorStop(0, colorWithAlpha(waveColor, 0.2));
    fillGrad.addColorStop(1, colorWithAlpha(waveColor, 0.02));
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Crisp luminous scope trace
    ctx.strokeStyle = waveColor;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let s = 0; s <= drawSamples; s++) {
      const frac = s / samples;
      const px = plotX + frac * plotW;
      const phase = frac * Math.PI * 2 * freq - timePhase * 1.65;
      const val = sampleWaveform(wf.kind, phase);
      const py = midY - val * amp;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Glowing scope cursor dot
    const lastFrac = drawSamples / samples;
    const tipX = plotX + lastFrac * plotW;
    const tipY = midY - sampleWaveform(wf.kind, lastFrac * Math.PI * 2 * freq - timePhase * 1.65) * amp;
    ctx.fillStyle = waveColor;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
  }
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  // Top-right
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  // Bottom-left
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  // Bottom-right
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
  ctx.restore();
}

function quadPoint(
  p0x: number,
  p0y: number,
  cx: number,
  cy: number,
  p1x: number,
  p1y: number,
  t: number
): { x: number; y: number } {
  const mt = 1 - t;
  return {
    x: mt * mt * p0x + 2 * mt * t * cx + t * t * p1x,
    y: mt * mt * p0y + 2 * mt * t * cy + t * t * p1y,
  };
}

function quadTangentAngle(
  p0x: number,
  p0y: number,
  cx: number,
  cy: number,
  p1x: number,
  p1y: number,
  t: number
): number {
  const dx = 2 * (1 - t) * (cx - p0x) + 2 * t * (p1x - cx);
  const dy = 2 * (1 - t) * (cy - p0y) + 2 * t * (p1y - cy);
  return Math.atan2(dy, dx);
}

/**
 * Simple repulsion solver so AI-generated nodes never visually overlap.
 */
function resolveNodePositions(
  nodes: DiagramNode[],
  graphX: number,
  graphY: number,
  graphW: number,
  graphH: number,
  nodeW: number,
  nodeH: number
): Map<string, { nx: number; ny: number; node: DiagramNode }> {
  const placed = nodes.map((node, idx) => {
    const fallbackX = 0.16 + ((idx % 4) * 0.22);
    const fallbackY = idx % 2 === 0 ? 0.36 : 0.64;
    const rawX = Number.isFinite(node.x) ? node.x : fallbackX;
    const rawY = Number.isFinite(node.y) ? node.y : fallbackY;
    return {
      node,
      nx: graphX + Math.max(0.11, Math.min(0.89, rawX)) * graphW,
      ny: graphY + Math.max(0.18, Math.min(0.82, rawY)) * graphH,
    };
  });

  const minDx = nodeW * 1.12;
  const minDy = nodeH * 1.16;

  for (let iter = 0; iter < 10; iter++) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        const dx = b.nx - a.nx;
        const dy = b.ny - a.ny;
        const overlapX = minDx - Math.abs(dx);
        const overlapY = minDy - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapX < overlapY) {
            const push = overlapX * 0.35 * (dx >= 0 ? 1 : -1);
            a.nx -= push;
            b.nx += push;
          } else {
            const push = overlapY * 0.35 * (dy >= 0 ? 1 : -1);
            a.ny -= push;
            b.ny += push;
          }
        }
      }
    }
    for (const p of placed) {
      p.nx = Math.max(graphX + nodeW / 2 + 6, Math.min(graphX + graphW - nodeW / 2 - 6, p.nx));
      p.ny = Math.max(graphY + nodeH / 2 + 6, Math.min(graphY + graphH - nodeH / 2 - 6, p.ny));
    }
  }

  const map = new Map<string, { nx: number; ny: number; node: DiagramNode }>();
  placed.forEach((p) => map.set(p.node.id, p));
  return map;
}

export interface DrawDiagramOptions {
  /** Overall animation progress 0..1 */
  progress: number;
  /** Number of steps in the explanation */
  totalSteps: number;
  /** Current wall-clock seconds for subtle signal flow motion */
  timeSec: number;
  /** Visual theme */
  theme: 'blueprint' | 'notebook';
}

/**
 * Renders the upgraded animated technical diagram panel onto any Canvas 2D rect.
 */
export function drawAnimatedDiagram(
  ctx: CanvasRenderingContext2D,
  spec: DiagramSpec,
  x: number,
  y: number,
  w: number,
  h: number,
  options: DrawDiagramOptions
): void {
  const palette = options.theme === 'notebook' ? NOTEBOOK_THEME : BLUEPRINT_THEME;
  const totalSteps = Math.max(1, options.totalSteps || spec.nodes.length || 4);
  const progress = clamp01(options.progress);
  const activeStep = Math.min(totalSteps - 1, Math.floor(progress * totalSteps));

  ctx.save();

  // Blit cached outer frame, CAD grid, dot intersections, and corner brackets
  const bgCanvas = getDiagramBgCanvas(w, h, options.theme, palette);
  ctx.drawImage(bgCanvas, x, y, w, h);

  // Inner clip for dynamic elements
  ctx.save();
  drawRoundedRect(ctx, x + 1, y + 1, w - 2, h - 2, 15);
  ctx.clip();

  // Header strip with title & live step progress meter
  const padX = Math.max(18, Math.round(w * 0.04));
  const headerY = y + 27;

  ctx.fillStyle = palette.subtitleColor;
  ctx.font = '600 9.5px "JetBrains Mono", monospace';
  ctx.fillText(`DIAGRAM // ${(spec.type || 'concept').toUpperCase()}`, x + padX, headerY);

  // Right-side step progress counter
  const stepText = `STEP ${activeStep + 1} / ${totalSteps}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.subtitleColor;
  ctx.fillText(stepText, x + w - padX, headerY);
  ctx.textAlign = 'left';

  ctx.fillStyle = palette.titleColor;
  ctx.font = `600 ${Math.max(13, Math.min(18, Math.round(w * 0.032)))}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(spec.title || 'Visual Explanation', x + padX, headerY + 21, w - padX * 2);

  // Thin progress hairline under header
  const barY = headerY + 28;
  const barW = w - padX * 2;
  ctx.fillStyle = palette.gridLine;
  ctx.fillRect(x + padX, barY, barW, 2);
  ctx.fillStyle = palette.edgeActiveColor;
  ctx.fillRect(x + padX, barY, barW * progress, 2);

  // Layout bounds for graph, waveforms, annotations
  const hasWaves = Boolean(spec.waveforms && spec.waveforms.length > 0);
  const hasAnn = Boolean(spec.annotations && spec.annotations.length > 0);
  const waveH = hasWaves ? Math.max(76, Math.round(h * 0.27)) : 0;
  const annH = hasAnn ? 30 : 0;

  const graphX = x + 14;
  const graphY = barY + 8;
  const graphW = w - 28;
  const graphH = Math.max(110, h - (graphY - y) - waveH - annH - (hasWaves ? 18 : 10));

  const nodes = spec.nodes || [];
  const nodeW = Math.max(84, Math.min(126, Math.round(graphW * 0.225)));
  const nodeH = Math.max(48, Math.min(68, Math.round(graphH * 0.31)));

  const layoutKey = `${Math.round(graphX)}:${Math.round(graphY)}:${Math.round(graphW)}:${Math.round(graphH)}:${nodeW}:${nodeH}:${nodes.length}`;
  let resolvedMap = cachedLayoutMap;
  if (!resolvedMap || cachedLayoutSpec !== spec || cachedLayoutKey !== layoutKey) {
    resolvedMap = resolveNodePositions(nodes, graphX, graphY, graphW, graphH, nodeW, nodeH);
    cachedLayoutSpec = spec;
    cachedLayoutKey = layoutKey;
    cachedLayoutMap = resolvedMap;
  }

  // 1) Draw curved Bezier directed edges with multi-particle live streams
  const edges = spec.edges || [];
  edges.forEach((edge, idx) => {
    const a = resolvedMap.get(edge.from);
    const b = resolvedMap.get(edge.to);
    if (!a || !b) return;
    const sIdx = typeof edge.stepIndex === 'number' ? edge.stepIndex : idx;
    const appearStart = (sIdx / Math.max(1, totalSteps)) * 0.72;
    const t = easeOutCubic(clamp01((progress - appearStart) / 0.26));
    if (t <= 0.02) return;

    const isCurrent = sIdx === activeStep;
    const color = isCurrent ? palette.edgeActiveColor : palette.edgeColor;

    // Gentle orthogonal curve offset so parallel edges separate cleanly
    const dx = b.nx - a.nx;
    const dy = b.ny - a.ny;
    const dist = Math.hypot(dx, dy) || 1;
    const normX = -dy / dist;
    const normY = dx / dist;
    const bend = (idx % 2 === 0 ? 1 : -1) * Math.min(26, dist * 0.14);
    const ctrlX = (a.nx + b.nx) / 2 + normX * bend;
    const ctrlY = (a.ny + b.ny) / 2 + normY * bend;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = isCurrent ? 2.6 : 1.75;
    ctx.lineCap = 'round';

    // Animated draw-in curve (layered translucent halo instead of expensive shadowBlur)
    const segs = 22;
    const maxS = Math.max(1, Math.floor(segs * t));
    ctx.beginPath();
    ctx.moveTo(a.nx, a.ny);
    for (let s = 1; s <= maxS; s++) {
      const pt = quadPoint(a.nx, a.ny, ctrlX, ctrlY, b.nx, b.ny, s / segs);
      ctx.lineTo(pt.x, pt.y);
    }
    if (isCurrent) {
      ctx.save();
      ctx.strokeStyle = colorWithAlpha(palette.edgeActiveColor, 0.22);
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.restore();
    }
    ctx.stroke();

    // Mid-curve directional arrowhead + flowing particle stream
    if (t > 0.55) {
      const arrowT = 0.56;
      const midPt = quadPoint(a.nx, a.ny, ctrlX, ctrlY, b.nx, b.ny, arrowT);
      const ang = quadTangentAngle(a.nx, a.ny, ctrlX, ctrlY, b.nx, b.ny, arrowT);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(midPt.x + Math.cos(ang) * 8, midPt.y + Math.sin(ang) * 8);
      ctx.lineTo(midPt.x + Math.cos(ang + 2.45) * 7.5, midPt.y + Math.sin(ang + 2.45) * 7.5);
      ctx.lineTo(midPt.x + Math.cos(ang - 2.45) * 7.5, midPt.y + Math.sin(ang - 2.45) * 7.5);
      ctx.closePath();
      ctx.fill();

      // Multi-particle signal/current stream
      const streamCount = isCurrent ? 3 : 2;
      for (let p = 0; p < streamCount; p++) {
        const pf = (options.timeSec * 0.58 + idx * 0.19 + p / streamCount) % 1;
        const pp = quadPoint(a.nx, a.ny, ctrlX, ctrlY, b.nx, b.ny, pf);
        ctx.fillStyle = palette.pulseColor;
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, isCurrent ? 3.2 : 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crisp edge label badge
    if (edge.label && t > 0.72) {
      const labelPt = quadPoint(a.nx, a.ny, ctrlX, ctrlY, b.nx, b.ny, 0.5);
      const ly = labelPt.y - 13;
      ctx.font = '600 9.5px "DM Sans", sans-serif';
      const tw = ctx.measureText(edge.label).width;
      drawRoundedRect(ctx, labelPt.x - tw / 2 - 6, ly - 8.5, tw + 12, 16, 5);
      ctx.fillStyle =
        options.theme === 'notebook' ? 'rgba(255,255,255,0.95)' : 'rgba(6,11,22,0.92)';
      ctx.fill();
      ctx.strokeStyle = isCurrent ? palette.edgeActiveColor : palette.border;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = isCurrent ? palette.nodeText : color;
      ctx.textAlign = 'center';
      ctx.fillText(edge.label, labelPt.x, ly + 2.5);
      ctx.textAlign = 'left';
    }

    ctx.restore();
  });

  // 2) Draw layered schematic nodes
  nodes.forEach((node, idx) => {
    const entry = resolvedMap.get(node.id);
    if (!entry) return;
    const sIdx = typeof node.stepIndex === 'number' ? node.stepIndex : idx;
    const appearStart = (sIdx / Math.max(1, totalSteps)) * 0.7;
    const localT = clamp01((progress - appearStart) / 0.25);
    if (localT <= 0.01) return;

    const ease = easeOutCubic(localT);
    const isCurrent = sIdx === activeStep;
    const scale = 0.84 + 0.16 * ease;
    const hasSymbol =
      node.kind === 'source' ||
      node.kind === 'diode' ||
      node.kind === 'resistor' ||
      node.kind === 'capacitor' ||
      node.kind === 'ground';

    ctx.save();
    ctx.translate(entry.nx, entry.ny);
    ctx.scale(scale, scale);
    ctx.globalAlpha = ease;

    const cardGrad = ctx.createLinearGradient(0, -nodeH / 2, 0, nodeH / 2);
    cardGrad.addColorStop(0, palette.nodeFillTop);
    cardGrad.addColorStop(1, palette.nodeFillBottom);

    if (node.kind === 'decision') {
      ctx.beginPath();
      ctx.moveTo(0, -nodeH * 0.66);
      ctx.lineTo(nodeW * 0.57, 0);
      ctx.lineTo(0, nodeH * 0.66);
      ctx.lineTo(-nodeW * 0.57, 0);
      ctx.closePath();
      if (isCurrent) {
        ctx.save();
        ctx.strokeStyle = colorWithAlpha(palette.nodeActiveStroke, 0.24);
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = cardGrad;
      ctx.fill();
      ctx.strokeStyle = isCurrent ? palette.nodeActiveStroke : palette.nodeStroke;
      ctx.lineWidth = isCurrent ? 2.2 : 1.3;
      ctx.stroke();
    } else {
      const radius = node.kind === 'input' || node.kind === 'output' ? 16 : 10;
      drawRoundedRect(ctx, -nodeW / 2, -nodeH / 2, nodeW, nodeH, radius);
      if (isCurrent) {
        ctx.save();
        ctx.strokeStyle = colorWithAlpha(palette.nodeActiveStroke, 0.22);
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = cardGrad;
      ctx.fill();
      ctx.strokeStyle = isCurrent ? palette.nodeActiveStroke : palette.nodeStroke;
      ctx.lineWidth = isCurrent ? 2.2 : 1.3;
      ctx.stroke();

      // Top accent stripe
      if (isCurrent) {
        ctx.fillStyle = palette.nodeActiveStroke;
        ctx.fillRect(-nodeW / 2 + 12, -nodeH / 2, nodeW - 24, 2.5);
      }
    }

    if (hasSymbol) {
      drawNodeSymbol(
        ctx,
        node.kind,
        0,
        -nodeH * 0.16,
        isCurrent ? palette.nodeActiveStroke : palette.nodeSubtext,
        14.5,
        options.timeSec,
        isCurrent
      );
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.nodeText;
    ctx.font = `600 ${Math.max(10, Math.min(12.5, Math.round(nodeW * 0.11)))}px "DM Sans", sans-serif`;
    const labelY = hasSymbol ? 14 : node.sublabel ? -2 : 4;
    ctx.fillText(node.label, 0, labelY, nodeW - 14);

    if (node.sublabel) {
      ctx.fillStyle = palette.nodeSubtext;
      ctx.font = `500 9.5px "JetBrains Mono", monospace`;
      ctx.fillText(node.sublabel, 0, hasSymbol ? 26 : 13, nodeW - 14);
    }
    ctx.textAlign = 'left';

    ctx.restore();
  });

  // 3) Oscilloscope waveforms strip
  if (hasWaves && spec.waveforms) {
    drawWaveformsStrip(
      ctx,
      spec.waveforms,
      x + padX,
      y + h - waveH - annH - 10,
      w - padX * 2,
      waveH,
      progress,
      totalSteps,
      palette,
      options.timeSec
    );
  }

  // 4) Key numeric callout annotations bar
  if (hasAnn && spec.annotations) {
    let chipX = x + padX;
    const chipY = y + h - 22;
    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    for (const ann of spec.annotations.slice(0, 4)) {
      const tw = ctx.measureText(ann).width + 20;
      if (chipX + tw > x + w - padX) break;
      drawRoundedRect(ctx, chipX, chipY - 11, tw, 19, 5);
      ctx.fillStyle = palette.chipBg;
      ctx.fill();
      ctx.strokeStyle = palette.chipBorder;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = palette.edgeActiveColor;
      ctx.beginPath();
      ctx.arc(chipX + 7, chipY - 1.5, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette.chipText;
      ctx.fillText(ann, chipX + 13, chipY + 1.5);
      chipX += tw + 8;
    }
  }

  ctx.restore();
  ctx.restore();
}
