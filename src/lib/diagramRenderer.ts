import { DiagramNode, DiagramSpec, DiagramWaveform, WaveformKind } from '../types';

export interface DiagramThemePalette {
  bgStart: string;
  bgEnd: string;
  gridDot: string;
  border: string;
  titleColor: string;
  subtitleColor: string;
  nodeFill: string;
  nodeStroke: string;
  nodeActiveStroke: string;
  nodeText: string;
  nodeSubtext: string;
  edgeColor: string;
  edgeActiveColor: string;
  pulseColor: string;
  chipBg: string;
  chipText: string;
  waveBg: string;
  waveAxis: string;
}

const BLUEPRINT_THEME: DiagramThemePalette = {
  bgStart: 'rgba(10, 16, 28, 0.94)',
  bgEnd: 'rgba(7, 11, 20, 0.96)',
  gridDot: 'rgba(147, 197, 253, 0.16)',
  border: 'rgba(147, 197, 253, 0.22)',
  titleColor: '#e2efff',
  subtitleColor: 'rgba(147, 197, 253, 0.78)',
  nodeFill: 'rgba(19, 30, 50, 0.92)',
  nodeStroke: 'rgba(148, 163, 184, 0.42)',
  nodeActiveStroke: '#7dd3fc',
  nodeText: '#f8fafc',
  nodeSubtext: '#93c5fd',
  edgeColor: 'rgba(148, 163, 184, 0.5)',
  edgeActiveColor: '#7dd3fc',
  pulseColor: '#bae6fd',
  chipBg: 'rgba(56, 189, 248, 0.12)',
  chipText: '#bae6fd',
  waveBg: 'rgba(5, 9, 17, 0.72)',
  waveAxis: 'rgba(148, 163, 184, 0.25)',
};

const NOTEBOOK_THEME: DiagramThemePalette = {
  bgStart: '#faf8f2',
  bgEnd: '#f2eee4',
  gridDot: 'rgba(56, 98, 152, 0.18)',
  border: 'rgba(30, 64, 124, 0.28)',
  titleColor: '#12141a',
  subtitleColor: '#1e40af',
  nodeFill: '#ffffff',
  nodeStroke: '#1e3a8a',
  nodeActiveStroke: '#111827',
  nodeText: '#111827',
  nodeSubtext: '#1d4ed8',
  edgeColor: 'rgba(25, 59, 140, 0.55)',
  edgeActiveColor: '#111827',
  pulseColor: '#1d4ed8',
  chipBg: 'rgba(25, 59, 140, 0.08)',
  chipText: '#1e3a8a',
  waveBg: '#ffffff',
  waveAxis: 'rgba(100, 116, 139, 0.35)',
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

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
 * so every video always shows rich visual diagrams even without running AI first.
 */
export function buildFallbackDiagram(title: string, text: string): DiagramSpec {
  const lower = `${title} ${text}`.toLowerCase();

  // Electronics / Rectifier / Diode / Circuit detection
  if (/rectifier|diode|1n4007|capacitor|resistor|cro|ripple|transformer/.test(lower)) {
    const isFullWave = /full[- ]wave|bridge/.test(lower);
    return {
      title: isFullWave ? 'Full-Wave Rectifier & Filter' : 'Half-Wave Rectifier & Filter',
      type: 'circuit',
      nodes: [
        { id: 'ac', label: 'AC Supply', sublabel: '230V · 50Hz', x: 0.14, y: 0.45, kind: 'source', stepIndex: 0 },
        { id: 'd1', label: 'Diode', sublabel: '1N4007', x: 0.39, y: 0.32, kind: 'diode', stepIndex: 1 },
        { id: 'cap', label: 'Filter Cap', sublabel: '470 µF', x: 0.63, y: 0.56, kind: 'capacitor', stepIndex: 2 },
        { id: 'load', label: 'Load RL', sublabel: '1 kΩ', x: 0.85, y: 0.45, kind: 'resistor', stepIndex: 2 },
      ],
      edges: [
        { from: 'ac', to: 'd1', label: 'AC Input', stepIndex: 0 },
        { from: 'd1', to: 'cap', label: 'Pulsating DC', stepIndex: 1 },
        { from: 'd1', to: 'load', label: 'Forward Bias', stepIndex: 1 },
        { from: 'cap', to: 'load', label: 'Smooth DC', stepIndex: 3 },
      ],
      waveforms: [
        { label: 'Input AC (Vm = 8.48 V)', kind: 'sine', color: '#60a5fa', stepIndex: 0 },
        {
          label: isFullWave ? 'Full-Wave Output' : 'Rectified (Vdc = 2.68 V)',
          kind: isFullWave ? 'fullwave' : 'halfwave',
          color: '#fbbf24',
          stepIndex: 1,
        },
        { label: 'Filtered DC (7.92 V)', kind: 'filtered_dc', color: '#34d399', stepIndex: 3 },
      ],
      annotations: ['RL = 1 kΩ', 'C = 470 µF', 'Ripple: 1.21 → 0.03'],
    };
  }

  // Programming / Algorithm / Flowchart detection
  if (/program|algorithm|step\s*1|array|loop|print|input|compile|output/.test(lower)) {
    return {
      title: title || 'Program Execution Flow',
      type: 'flowchart',
      nodes: [
        { id: 'in', label: 'Input Data', sublabel: 'Read N Values', x: 0.17, y: 0.35, kind: 'input', stepIndex: 0 },
        { id: 'proc', label: 'Process Loop', sublabel: 'Compute Sum', x: 0.5, y: 0.35, kind: 'process', stepIndex: 1 },
        { id: 'cond', label: 'Compare Max', sublabel: 'val > max?', x: 0.5, y: 0.72, kind: 'decision', stepIndex: 2 },
        { id: 'out', label: 'Output Result', sublabel: 'Avg & Peak', x: 0.83, y: 0.52, kind: 'output', stepIndex: 3 },
      ],
      edges: [
        { from: 'in', to: 'proc', label: 'Store Array', stepIndex: 0 },
        { from: 'proc', to: 'cond', label: 'Each Item', stepIndex: 1 },
        { from: 'cond', to: 'out', label: 'Done', stepIndex: 2 },
        { from: 'proc', to: 'out', label: 'avg = sum/N', stepIndex: 3 },
      ],
      annotations: ['Start → Input → Loop → Output'],
    };
  }

  // Generic lab record structure built from exact detected headings
  const detectedHeadings = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[A-Z][A-Z\s/0-9#]{2,20}:/.test(l))
    .map((l) => l.split(':')[0].trim())
    .slice(0, 4);

  const labels =
    detectedHeadings.length >= 3
      ? detectedHeadings
      : ['AIM', 'THEORY', 'PROCEDURE', 'RESULT'];

  const positions = [
    { x: 0.16, y: 0.5 },
    { x: 0.39, y: 0.38 },
    { x: 0.62, y: 0.62 },
    { x: 0.84, y: 0.48 },
  ];

  const nodes: DiagramNode[] = labels.map((lbl, idx) => ({
    id: `s${idx}`,
    label: lbl,
    sublabel: `Part ${idx + 1}`,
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
      label: `Step ${idx + 2}`,
      stepIndex: idx + 1,
    })),
    annotations: labels.map((l, i) => `${i + 1}. ${l}`),
  };
}

/**
 * Draws crisp vector electronic / flowchart symbol inside a node box.
 */
function drawNodeSymbol(
  ctx: CanvasRenderingContext2D,
  kind: DiagramNode['kind'],
  cx: number,
  cy: number,
  color: string,
  size: number
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'source') {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    // Sine wave inside circle
    ctx.beginPath();
    for (let i = -8; i <= 8; i++) {
      const px = cx + (i / 8) * size * 0.42;
      const py = cy - Math.sin((i / 8) * Math.PI) * size * 0.24;
      if (i === -8) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (kind === 'diode') {
    // Lead lines
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.85, cy);
    ctx.lineTo(cx - size * 0.35, cy);
    ctx.moveTo(cx + size * 0.35, cy);
    ctx.lineTo(cx + size * 0.85, cy);
    ctx.stroke();
    // Triangle
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.35, cy - size * 0.42);
    ctx.lineTo(cx + size * 0.35, cy);
    ctx.lineTo(cx - size * 0.35, cy + size * 0.42);
    ctx.closePath();
    ctx.stroke();
    // Cathode bar
    ctx.beginPath();
    ctx.moveTo(cx + size * 0.35, cy - size * 0.42);
    ctx.lineTo(cx + size * 0.35, cy + size * 0.42);
    ctx.stroke();
  } else if (kind === 'capacitor') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.72);
    ctx.lineTo(cx, cy - size * 0.14);
    ctx.moveTo(cx - size * 0.55, cy - size * 0.14);
    ctx.lineTo(cx + size * 0.55, cy - size * 0.14);
    ctx.moveTo(cx - size * 0.55, cy + size * 0.16);
    ctx.lineTo(cx + size * 0.55, cy + size * 0.16);
    ctx.moveTo(cx, cy + size * 0.16);
    ctx.lineTo(cx, cy + size * 0.72);
    ctx.stroke();
  } else if (kind === 'resistor') {
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.85, cy);
    ctx.lineTo(cx - size * 0.55, cy);
    ctx.lineTo(cx - size * 0.42, cy - size * 0.35);
    ctx.lineTo(cx - size * 0.18, cy + size * 0.35);
    ctx.lineTo(cx + size * 0.05, cy - size * 0.35);
    ctx.lineTo(cx + size * 0.28, cy + size * 0.35);
    ctx.lineTo(cx + size * 0.48, cy - size * 0.35);
    ctx.lineTo(cx + size * 0.58, cy);
    ctx.lineTo(cx + size * 0.85, cy);
    ctx.stroke();
  } else if (kind === 'ground') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.5);
    ctx.lineTo(cx, cy);
    ctx.moveTo(cx - size * 0.55, cy);
    ctx.lineTo(cx + size * 0.55, cy);
    ctx.moveTo(cx - size * 0.35, cy + size * 0.25);
    ctx.lineTo(cx + size * 0.35, cy + size * 0.25);
    ctx.moveTo(cx - size * 0.15, cy + size * 0.5);
    ctx.lineTo(cx + size * 0.15, cy + size * 0.5);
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
      // Realistic capacitor charge-discharge ripple waveform
      const rect = Math.abs(Math.sin(phase));
      return 0.78 + 0.12 * rect;
    }
    case 'square':
      return Math.sin(phase) >= 0 ? 0.82 : -0.82;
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

  const gap = 8;
  const colW = (w - gap * (count - 1)) / count;

  for (let i = 0; i < count; i++) {
    const wf = waveforms[i];
    const wx = x + i * (colW + gap);
    const stepIdx = wf.stepIndex ?? i;
    const appearStart = stepIdx / Math.max(1, totalSteps + 0.5);
    const localT = clamp01((progress - appearStart * 0.78) / 0.28);
    if (localT <= 0.01) continue;

    const ease = easeOutCubic(localT);
    const waveColor = wf.color || (i === 0 ? '#60a5fa' : i === 1 ? '#fbbf24' : '#34d399');

    ctx.save();
    ctx.globalAlpha = ease;
    drawRoundedRect(ctx, wx, y, colW, h, 8);
    ctx.fillStyle = theme.waveBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Label
    ctx.fillStyle = theme.nodeText;
    ctx.font = '600 10px "DM Sans", sans-serif';
    ctx.fillText(wf.label, wx + 8, y + 15, colW - 16);

    // Axis
    const midY = y + h * 0.62;
    const amp = h * 0.24 * (wf.amplitude ?? 1);
    const plotX = wx + 8;
    const plotW = colW - 16;

    ctx.strokeStyle = theme.waveAxis;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(plotX, midY);
    ctx.lineTo(plotX + plotW, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Live animated waveform path revealing left-to-right
    const freq = wf.frequency ?? 2.5;
    const drawSamples = Math.max(2, Math.floor(64 * ease));
    ctx.strokeStyle = waveColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let s = 0; s <= drawSamples; s++) {
      const frac = s / 64;
      const px = plotX + frac * plotW;
      const phase = frac * Math.PI * 2 * freq - timePhase * 1.4;
      const val = sampleWaveform(wf.kind, phase);
      const py = midY - val * amp;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Small active dot at wave tip
    const lastFrac = drawSamples / 64;
    const tipX = plotX + lastFrac * plotW;
    const tipY = midY - sampleWaveform(wf.kind, lastFrac * Math.PI * 2 * freq - timePhase * 1.4) * amp;
    ctx.fillStyle = waveColor;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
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
 * Renders the animated diagram panel directly onto any Canvas 2D rect.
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

  // Panel container
  drawRoundedRect(ctx, x, y, w, h, 16);
  const bgGrad = ctx.createLinearGradient(x, y, x + w, y + h);
  bgGrad.addColorStop(0, palette.bgStart);
  bgGrad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Clip inner content
  ctx.save();
  drawRoundedRect(ctx, x + 1, y + 1, w - 2, h - 2, 15);
  ctx.clip();

  // Subtle dot blueprint grid
  ctx.fillStyle = palette.gridDot;
  const dotStep = Math.max(18, Math.round(w / 24));
  for (let gx = x + dotStep; gx < x + w; gx += dotStep) {
    for (let gy = y + dotStep; gy < y + h; gy += dotStep) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Header strip
  const padX = Math.max(16, Math.round(w * 0.04));
  const headerY = y + 26;
  ctx.fillStyle = palette.subtitleColor;
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillText(`DIAGRAM · ${spec.type.toUpperCase()}`, x + padX, headerY);

  ctx.fillStyle = palette.titleColor;
  ctx.font = `600 ${Math.max(13, Math.min(17, Math.round(w * 0.032)))}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(spec.title || 'Visual Explanation', x + padX, headerY + 20, w - padX * 2);

  // Reserve space for waveforms & annotations at bottom
  const hasWaves = Boolean(spec.waveforms && spec.waveforms.length > 0);
  const hasAnn = Boolean(spec.annotations && spec.annotations.length > 0);
  const waveH = hasWaves ? Math.max(66, Math.round(h * 0.24)) : 0;
  const annH = hasAnn ? 28 : 0;

  const graphX = x + 12;
  const graphY = headerY + 34;
  const graphW = w - 24;
  const graphH = Math.max(110, h - (graphY - y) - waveH - annH - (hasWaves ? 18 : 10));

  const nodeMap = new Map<string, { nx: number; ny: number; node: DiagramNode; localT: number }>();
  const nodes = spec.nodes || [];

  // Precompute normalized node positions
  nodes.forEach((node, idx) => {
    const sIdx = typeof node.stepIndex === 'number' ? node.stepIndex : idx;
    const appearStart = (sIdx / Math.max(1, totalSteps)) * 0.72;
    const localT = clamp01((progress - appearStart) / 0.26);
    const nx = graphX + clamp01(node.x) * graphW;
    const ny = graphY + clamp01(node.y) * graphH;
    nodeMap.set(node.id, { nx, ny, node, localT });
  });

  // 1) Draw animated directed edges with arrowheads & live flowing signal dot
  const edges = spec.edges || [];
  edges.forEach((edge, idx) => {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) return;
    const sIdx = typeof edge.stepIndex === 'number' ? edge.stepIndex : idx;
    const appearStart = (sIdx / Math.max(1, totalSteps)) * 0.75;
    const t = easeOutCubic(clamp01((progress - appearStart) / 0.25));
    if (t <= 0.02) return;

    const isCurrent = sIdx === activeStep;
    const color = isCurrent ? palette.edgeActiveColor : palette.edgeColor;

    const endX = a.nx + (b.nx - a.nx) * t;
    const endY = a.ny + (b.ny - a.ny) * t;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = isCurrent ? 2.4 : 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.nx, a.ny);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Arrowhead at mid-destination offset so it stays visible outside node box
    if (t > 0.55) {
      const ang = Math.atan2(b.ny - a.ny, b.nx - a.nx);
      const midX = a.nx + (b.nx - a.nx) * 0.56;
      const midY = a.ny + (b.ny - a.ny) * 0.56;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(midX + Math.cos(ang) * 7, midY + Math.sin(ang) * 7);
      ctx.lineTo(midX + Math.cos(ang + 2.5) * 7, midY + Math.sin(ang + 2.5) * 7);
      ctx.lineTo(midX + Math.cos(ang - 2.5) * 7, midY + Math.sin(ang - 2.5) * 7);
      ctx.closePath();
      ctx.fill();

      // Animated signal pulse dot flowing along connection
      const pulseFrac = (options.timeSec * 0.65 + idx * 0.27) % 1;
      const px = a.nx + (b.nx - a.nx) * pulseFrac;
      const py = a.ny + (b.ny - a.ny) * pulseFrac;
      ctx.fillStyle = palette.pulseColor;
      ctx.beginPath();
      ctx.arc(px, py, isCurrent ? 3.4 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Edge label chip
    if (edge.label && t > 0.72) {
      const lx = (a.nx + b.nx) / 2;
      const ly = (a.ny + b.ny) / 2 - 12;
      ctx.font = '500 9.5px "DM Sans", sans-serif';
      const tw = ctx.measureText(edge.label).width;
      drawRoundedRect(ctx, lx - tw / 2 - 5, ly - 9, tw + 10, 15, 5);
      ctx.fillStyle = options.theme === 'notebook' ? 'rgba(255,255,255,0.92)' : 'rgba(9,14,25,0.88)';
      ctx.fill();
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(edge.label, lx, ly + 1.5);
      ctx.textAlign = 'left';
    }

    ctx.restore();
  });

  // 2) Draw animated nodes on top of edges
  const nodeW = Math.max(82, Math.min(118, Math.round(graphW * 0.22)));
  const nodeH = Math.max(46, Math.min(62, Math.round(graphH * 0.28)));

  nodes.forEach((node, idx) => {
    const entry = nodeMap.get(node.id);
    if (!entry || entry.localT <= 0.01) return;

    const ease = easeOutCubic(entry.localT);
    const sIdx = typeof node.stepIndex === 'number' ? node.stepIndex : idx;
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

    // Soft active glow ring
    if (isCurrent) {
      ctx.shadowColor = palette.nodeActiveStroke;
      ctx.shadowBlur = 18;
    }

    if (node.kind === 'decision') {
      // Diamond flowchart decision node
      ctx.beginPath();
      ctx.moveTo(0, -nodeH * 0.65);
      ctx.lineTo(nodeW * 0.56, 0);
      ctx.lineTo(0, nodeH * 0.65);
      ctx.lineTo(-nodeW * 0.56, 0);
      ctx.closePath();
      ctx.fillStyle = palette.nodeFill;
      ctx.fill();
      ctx.strokeStyle = isCurrent ? palette.nodeActiveStroke : palette.nodeStroke;
      ctx.lineWidth = isCurrent ? 2.2 : 1.3;
      ctx.stroke();
    } else {
      drawRoundedRect(ctx, -nodeW / 2, -nodeH / 2, nodeW, nodeH, node.kind === 'input' || node.kind === 'output' ? 16 : 10);
      ctx.fillStyle = palette.nodeFill;
      ctx.fill();
      ctx.strokeStyle = isCurrent ? palette.nodeActiveStroke : palette.nodeStroke;
      ctx.lineWidth = isCurrent ? 2.2 : 1.3;
      ctx.stroke();
    }

    ctx.shadowBlur = 0;

    if (hasSymbol) {
      drawNodeSymbol(
        ctx,
        node.kind,
        0,
        -nodeH * 0.16,
        isCurrent ? palette.nodeActiveStroke : palette.nodeSubtext,
        14
      );
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.nodeText;
    ctx.font = `600 ${Math.max(10, Math.min(12, Math.round(nodeW * 0.11)))}px "DM Sans", sans-serif`;
    const labelY = hasSymbol ? 13 : node.sublabel ? -3 : 4;
    ctx.fillText(node.label, 0, labelY, nodeW - 12);

    if (node.sublabel) {
      ctx.fillStyle = palette.nodeSubtext;
      ctx.font = `500 9.5px "JetBrains Mono", monospace`;
      ctx.fillText(node.sublabel, 0, hasSymbol ? 24 : 13, nodeW - 12);
    }
    ctx.textAlign = 'left';

    ctx.restore();
  });

  // 3) Live oscilloscope waveforms strip if present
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

  // 4) Concise key numeric annotations row
  if (hasAnn && spec.annotations) {
    let chipX = x + padX;
    const chipY = y + h - 22;
    ctx.font = '500 10px "JetBrains Mono", monospace';
    for (const ann of spec.annotations.slice(0, 4)) {
      const tw = ctx.measureText(ann).width + 12;
      if (chipX + tw > x + w - padX) break;
      drawRoundedRect(ctx, chipX, chipY - 11, tw, 18, 5);
      ctx.fillStyle = palette.chipBg;
      ctx.fill();
      ctx.fillStyle = palette.chipText;
      ctx.fillText(ann, chipX + 6, chipY + 1.5);
      chipX += tw + 7;
    }
  }

  ctx.restore();
  ctx.restore();
}
