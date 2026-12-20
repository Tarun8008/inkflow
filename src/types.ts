export type AppTab = 'home' | 'studio' | 'import' | 'video' | 'export';

export type PaperTextureId =
  | 'record'
  | 'ruled'
  | 'blank'
  | 'college'
  | 'exam'
  | 'grid'
  | 'dotted'
  | 'parchment';

export interface HandwritingStyle {
  id: string;
  name: string;
  label: string;
  fontFamily: string;
  sampleText: string;
  sizeMultiplier: number;
  lineHeightMultiplier: number;
  defaultSlant: number;
  defaultLetterSpacing: number;
  defaultWeight: number;
  baselineOffset: number;
  wobbleScale: number;
}

export interface InkPreset {
  id: string;
  name: string;
  hex: string;
  bleed: number;
  opacity: number;
  nibHint: string;
}

export interface PaperTexturePreset {
  id: PaperTextureId;
  name: string;
  description: string;
  bgHex: string;
  lineColor: string;
  marginColor: string;
  headerBg: string;
  swatchAccent: string;
  imageUrl?: string;
}

export interface DocumentPage {
  id: string;
  title: string;
  text: string;
  sourceName?: string;
  sourcePageNumber?: number;
  included: boolean;
}

export interface HeaderMeta {
  enabled: boolean;
  exptNo: string;
  subject: string;
  studentName: string;
  date: string;
  rollNo: string;
}

export interface StudioSettings {
  styleId: string;
  inkId: string;
  inkColor: string; // Body / Paragraph ink (default Blue)
  headingInkColor: string; // Headings ink (default Black)
  dualInkMode: boolean; // When ON: Headings in black, paragraphs in blue
  inkOpacity: number;
  inkBleed: number;
  paperId: PaperTextureId;
  paperGrain: number;
  exactVerbatim: boolean; // Preserve exact numbers, #, -, *, and special characters
  showMarginLine: boolean;
  showBinderHoles: boolean;
  showPageNumbers: boolean;
  showPenCursor: boolean;
  // Typography & Humanization
  fontSizePx: number;
  lineSpacingPx: number;
  letterSpacingPx: number;
  wordSpacingPx: number;
  slantDeg: number;
  wobbleAmount: number; // 0 to 1
  pressureVariation: number; // 0 to 1
  // A4 Margins in millimeters (true A4 is 210 x 297 mm)
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  // Header metadata
  header: HeaderMeta;
  // Deterministic seed for natural variations
  randomSeed: number;
}

export type VideoSourceMode = 'page' | 'question' | 'upload';
export type VideoFormat = 'studio16x9' | 'portrait';
export type VideoResolution = '720p' | '1080p';
export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
export type VideoLanguage = 'english' | 'telugu' | 'hindi' | 'tamil' | 'kannada';

export interface ExplanationStep {
  label: string;
  writeChunk: string;
  spoken: string;
}

export type DiagramType =
  | 'circuit'
  | 'waveform'
  | 'flowchart'
  | 'block'
  | 'comparison'
  | 'cycle';

export type DiagramNodeKind =
  | 'source'
  | 'diode'
  | 'resistor'
  | 'capacitor'
  | 'ground'
  | 'process'
  | 'decision'
  | 'input'
  | 'output'
  | 'concept';

export type WaveformKind =
  | 'sine'
  | 'halfwave'
  | 'fullwave'
  | 'filtered_dc'
  | 'square'
  | 'triangle';

export interface DiagramNode {
  id: string;
  label: string;
  sublabel?: string;
  /** Normalized 0..1 position inside diagram box */
  x: number;
  y: number;
  kind?: DiagramNodeKind;
  stepIndex?: number;
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  stepIndex?: number;
}

export interface DiagramWaveform {
  label: string;
  kind: WaveformKind;
  color?: string;
  amplitude?: number;
  frequency?: number;
  stepIndex?: number;
}

export interface DiagramSpec {
  title: string;
  type: DiagramType;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  waveforms?: DiagramWaveform[];
  annotations?: string[];
}

export interface AIExplanationResult {
  title: string;
  handwrittenText: string;
  fullNarration: string;
  steps: ExplanationStep[];
  diagram?: DiagramSpec;
  maxDurationSec: number;
}

export interface VideoExportOptions {
  format: VideoFormat;
  resolution: VideoResolution;
  fps: 30 | 60;
  targetDurationSec: number; // strictly capped at 180s (3 min max)
  showPenCursor: boolean;
  showCaptions: boolean;
  showDiagrams: boolean;
  diagramTheme: 'blueprint' | 'notebook';
  includeVoiceAudio: boolean;
}

export interface ParseProgress {
  fileName: string;
  currentPage: number;
  totalPages: number;
  status: string;
}
