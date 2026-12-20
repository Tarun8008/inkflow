import {
  DocumentPage,
  HandwritingStyle,
  InkPreset,
  PaperTexturePreset,
  StudioSettings,
} from '../types';

// True A4 proportions: 210mm x 297mm
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const A4_ASPECT = A4_HEIGHT_MM / A4_WIDTH_MM; // 1.4142857

// Base logical canvas width used for layout math (scaled cleanly for display, PDF, and Video)
export const BASE_CANVAS_WIDTH = 900;
export const BASE_CANVAS_HEIGHT = Math.round(BASE_CANVAS_WIDTH * A4_ASPECT); // 1273

export const RECORD_SHEET_IMAGE_URL = '/assets/record-sheet-a4.jpg';

// Symbol-safe fallback stack so numbers & special characters never render as empty boxes
const SYMBOL_FALLBACK = '"DejaVu Sans", "Segoe UI Symbol", "Apple Symbols", sans-serif';

export const HANDWRITING_STYLES: HandwritingStyle[] = [
  {
    id: 'handlee',
    name: 'Clean Record Pen',
    label: 'Neat student ballpoint',
    fontFamily: `"Handlee", ${SYMBOL_FALLBACK}`,
    sampleText: 'AIM: Verify circuit output',
    sizeMultiplier: 1.0,
    lineHeightMultiplier: 1.02,
    defaultSlant: -1,
    defaultLetterSpacing: 0.2,
    defaultWeight: 400,
    baselineOffset: 0.82,
    wobbleScale: 0.7,
  },
  {
    id: 'badscript',
    name: 'Natural Slant Script',
    label: 'Smooth everyday cursive',
    fontFamily: `"Bad Script", ${SYMBOL_FALLBACK}`,
    sampleText: 'Procedure & observations',
    sizeMultiplier: 1.04,
    lineHeightMultiplier: 1.06,
    defaultSlant: -4,
    defaultLetterSpacing: 0.1,
    defaultWeight: 400,
    baselineOffset: 0.8,
    wobbleScale: 0.75,
  },
  {
    id: 'comingsoon',
    name: 'Tidy Print Hand',
    label: 'Crisp upright print',
    fontFamily: `"Coming Soon", ${SYMBOL_FALLBACK}`,
    sampleText: 'Expt #01 · 100% Exact',
    sizeMultiplier: 0.94,
    lineHeightMultiplier: 1.04,
    defaultSlant: 0,
    defaultLetterSpacing: 0.3,
    defaultWeight: 400,
    baselineOffset: 0.83,
    wobbleScale: 0.58,
  },
  {
    id: 'marck',
    name: 'Smooth Fountain Cursive',
    label: 'Flowing rounded ink',
    fontFamily: `"Marck Script", ${SYMBOL_FALLBACK}`,
    sampleText: 'Theory & final summary',
    sizeMultiplier: 1.18,
    lineHeightMultiplier: 1.04,
    defaultSlant: -5,
    defaultLetterSpacing: 0.0,
    defaultWeight: 400,
    baselineOffset: 0.8,
    wobbleScale: 0.68,
  },
  {
    id: 'justhand',
    name: 'Compact Exam Pen',
    label: 'Narrow fast student hand',
    fontFamily: `"Just Another Hand", ${SYMBOL_FALLBACK}`,
    sampleText: 'Lab #04: T = 27.5°C ± 0.2',
    sizeMultiplier: 1.32,
    lineHeightMultiplier: 0.96,
    defaultSlant: -2,
    defaultLetterSpacing: 0.3,
    defaultWeight: 400,
    baselineOffset: 0.84,
    wobbleScale: 0.72,
  },
  {
    id: 'gloria',
    name: 'Casual Notebook',
    label: 'Expressive ballpoint notes',
    fontFamily: `"Gloria Hallelujah", ${SYMBOL_FALLBACK}`,
    sampleText: 'Observation notes & readings',
    sizeMultiplier: 0.88,
    lineHeightMultiplier: 1.08,
    defaultSlant: 0,
    defaultLetterSpacing: 0.2,
    defaultWeight: 400,
    baselineOffset: 0.83,
    wobbleScale: 0.78,
  },
  {
    id: 'reenie',
    name: 'Fine Gel Script',
    label: 'Tall slender pen hand',
    fontFamily: `"Reenie Beanie", ${SYMBOL_FALLBACK}`,
    sampleText: 'FIG 2.1: 45° · 120 Ω ± 5%',
    sizeMultiplier: 1.4,
    lineHeightMultiplier: 0.94,
    defaultSlant: -3,
    defaultLetterSpacing: 0.2,
    defaultWeight: 400,
    baselineOffset: 0.82,
    wobbleScale: 0.82,
  },
  {
    id: 'nothing',
    name: 'Airy Margin Pen',
    label: 'Light sketchy cursive',
    fontFamily: `"Nothing You Could Do", ${SYMBOL_FALLBACK}`,
    sampleText: 'Formal record presentation',
    sizeMultiplier: 0.96,
    lineHeightMultiplier: 1.08,
    defaultSlant: -2,
    defaultLetterSpacing: 0.3,
    defaultWeight: 400,
    baselineOffset: 0.81,
    wobbleScale: 0.76,
  },
];

export const INK_PRESETS: InkPreset[] = [
  {
    id: 'ballpoint-blue',
    name: 'Royal Blue',
    hex: '#193b8c',
    bleed: 0.25,
    opacity: 0.93,
    nibHint: 'Classic blue ballpoint',
  },
  {
    id: 'fountain-navy',
    name: 'Fountain Navy',
    hex: '#10244e',
    bleed: 0.42,
    opacity: 0.94,
    nibHint: 'Deep indigo sheen',
  },
  {
    id: 'gel-black',
    name: 'Jet Black',
    hex: '#12141a',
    bleed: 0.28,
    opacity: 0.96,
    nibHint: 'Crisp heading black',
  },
  {
    id: 'graphite',
    name: 'HB Graphite',
    hex: '#464a52',
    bleed: 0.15,
    opacity: 0.82,
    nibHint: 'Soft pencil texture',
  },
  {
    id: 'crimson',
    name: 'Crimson Ink',
    hex: '#92232c',
    bleed: 0.3,
    opacity: 0.92,
    nibHint: 'Marking & accents',
  },
  {
    id: 'forest',
    name: 'Forest Green',
    hex: '#184a36',
    bleed: 0.32,
    opacity: 0.91,
    nibHint: 'Archival botanical green',
  },
  {
    id: 'sepia',
    name: 'Warm Sepia',
    hex: '#4f3524',
    bleed: 0.4,
    opacity: 0.9,
    nibHint: 'Aged iron-gall brown',
  },
];

export const PAPER_TEXTURES: PaperTexturePreset[] = [
  {
    id: 'record',
    name: 'College Record Sheet',
    description: 'AITS Kadapa bordered lab record sheet',
    bgHex: '#ffffff',
    lineColor: 'rgba(92, 136, 190, 0.2)',
    marginColor: 'rgba(30, 108, 178, 0.72)',
    headerBg: 'rgba(30, 108, 178, 0.05)',
    swatchAccent: '#1e6cb2',
    imageUrl: RECORD_SHEET_IMAGE_URL,
  },
  {
    id: 'ruled',
    name: 'Lined A4',
    description: 'Clean horizontal rules with crimson margin',
    bgHex: '#f8f6f0',
    lineColor: 'rgba(92, 136, 190, 0.48)',
    marginColor: 'rgba(196, 74, 84, 0.62)',
    headerBg: 'rgba(104, 146, 194, 0.08)',
    swatchAccent: '#5c88be',
  },
  {
    id: 'blank',
    name: 'Plain A4',
    description: 'Crisp unlined white A4 bond paper',
    bgHex: '#fbfbf9',
    lineColor: 'rgba(180, 184, 190, 0.16)',
    marginColor: 'rgba(196, 74, 84, 0.55)',
    headerBg: 'rgba(120, 126, 136, 0.04)',
    swatchAccent: '#cbd5e1',
  },
  {
    id: 'college',
    name: 'College Notebook',
    description: 'Tight academic lines & subtle blue tint',
    bgHex: '#f5f6f8',
    lineColor: 'rgba(84, 128, 182, 0.48)',
    marginColor: 'rgba(202, 74, 84, 0.62)',
    headerBg: 'rgba(92, 134, 184, 0.09)',
    swatchAccent: '#5480b6',
  },
  {
    id: 'exam',
    name: 'Exam Answer Sheet',
    description: 'Formal lined sheet with header box & double margin',
    bgHex: '#f9f8f4',
    lineColor: 'rgba(98, 122, 145, 0.4)',
    marginColor: 'rgba(182, 68, 72, 0.58)',
    headerBg: 'rgba(54, 70, 92, 0.05)',
    swatchAccent: '#627a91',
  },
  {
    id: 'grid',
    name: 'Engineering Grid',
    description: '5mm precision graph paper for technical sketches',
    bgHex: '#f6f8f7',
    lineColor: 'rgba(72, 142, 130, 0.28)',
    marginColor: 'rgba(72, 142, 130, 0.48)',
    headerBg: 'rgba(72, 142, 130, 0.06)',
    swatchAccent: '#488e82',
  },
  {
    id: 'dotted',
    name: 'Dot Grid',
    description: 'Subtle 5mm dots for clean structured notes',
    bgHex: '#f7f5f0',
    lineColor: 'rgba(110, 114, 122, 0.45)',
    marginColor: 'rgba(166, 98, 92, 0.4)',
    headerBg: 'rgba(110, 114, 122, 0.05)',
    swatchAccent: '#787e8a',
  },
  {
    id: 'parchment',
    name: 'Warm Parchment',
    description: 'Tactile ivory cotton stock with soft fibers',
    bgHex: '#efe6d2',
    lineColor: 'rgba(146, 120, 88, 0.26)',
    marginColor: 'rgba(148, 76, 62, 0.42)',
    headerBg: 'rgba(146, 120, 88, 0.08)',
    swatchAccent: '#9b7b56',
  },
];

export const DEFAULT_SETTINGS: StudioSettings = {
  styleId: 'handlee',
  inkId: 'ballpoint-blue',
  inkColor: '#193b8c', // Blue ink for paragraphs
  headingInkColor: '#12141a', // Black ink for headings
  dualInkMode: true,
  inkOpacity: 0.93,
  inkBleed: 0.24,
  paperId: 'record',
  paperGrain: 0.15,
  exactVerbatim: true,
  showMarginLine: true,
  showBinderHoles: false,
  showPageNumbers: true,
  showPenCursor: true,
  fontSizePx: 23,
  lineSpacingPx: 36,
  letterSpacingPx: 0.2,
  wordSpacingPx: 2,
  slantDeg: -2,
  wobbleAmount: 0.36,
  pressureVariation: 0.3,
  marginTopMm: 22,
  marginBottomMm: 18,
  marginLeftMm: 24,
  marginRightMm: 16,
  header: {
    enabled: true,
    exptNo: '01',
    subject: 'Half-Wave Rectifier Characteristics',
    studentName: 'K. Tarun',
    date: '18/12/2026',
    rollNo: '24A91A0412',
  },
  randomSeed: 42,
};

export const INITIAL_PAGES: DocumentPage[] = [
  {
    id: 'page-1',
    title: 'Half-Wave Rectifier Characteristics',
    included: true,
    text: `AIM:
To study the input and output characteristics of a half-wave rectifier circuit with and without a capacitive filter, and to measure the ripple factor accurately.

APPARATUS:
1. Step-down Transformer (230 V / 6 V – 0 – 6 V)
2. Silicon PN Junction Diode (1N4007)
3. Load Resistor (RL = 1 kΩ, 1 W)
4. Electrolytic Capacitor (C = 470 µF, 25 V)
5. Digital Multimeter & Dual-Channel CRO

THEORY:
A half-wave rectifier converts alternating current (AC) into pulsating direct current (DC) by allowing current flow only during the positive half-cycle when the diode is forward biased.

During the negative half-cycle, the diode remains reverse biased and acts as an open switch. The average DC output voltage is Vdc = Vm ÷ π, while the RMS value equals Vm ÷ 2. Adding a shunt capacitor reduces voltage ripple across the load resistor.`,
  },
  {
    id: 'page-2',
    title: 'Procedure & Observations',
    included: true,
    text: `PROCEDURE:
1. Connect the transformer secondary winding, diode 1N4007, and load resistor RL = 1 kΩ in series as shown in the circuit diagram.
2. Switch on the 230 V, 50 Hz AC mains supply and observe the sinusoidal input waveform on Channel 1 of the CRO.
3. Measure the peak voltage Vm, RMS voltage Vrms, and DC output voltage Vdc across RL without any filter capacitor.
4. Connect the 470 µF filter capacitor in parallel across RL and note the smoothed output ripple voltage.

OBSERVATIONS:
Reading #1 (No Filter):
  Vm = 8.48 V,  Vdc = 2.68 V,  Vac = 3.24 V,  Ripple = 1.21

Reading #2 (With 470 µF Filter):
  Vm = 8.48 V,  Vdc = 7.92 V,  Vac = 0.24 V,  Ripple = 0.03

RESULT:
The half-wave rectifier waveforms were verified on the CRO. Adding the 470 µF filter reduced the ripple factor from 1.21 down to 0.03 (97.5% smoother DC output).`,
  },
  {
    id: 'page-3',
    title: 'Program Record Sample',
    included: true,
    text: `PROGRAM:
To write a clean C program that reads an array of N sensor temperatures, computes the average value, and identifies peak readings above 40.0°C.

ALGORITHM:
Step 1: Initialize variables N, sum = 0.0, max = -999.0.
Step 2: Read N values into array temp[0..N-1].
Step 3: Accumulate sum += temp[i] and update max if temp[i] > max.
Step 4: Compute avg = sum ÷ N and print exact results.

OUTPUT:
Total Readings: N = 5
Inputs: 28.5°C, 34.2°C, 41.8°C, 39.6°C, 43.1°C
Average Temperature = 37.44°C
Maximum Reading = 43.10°C (Alert Triggered)

CONCLUSION:
The program compiled cleanly with zero errors and verified all boundary cases accurately.`,
  },
];

export function getStyleById(id: string): HandwritingStyle {
  return HANDWRITING_STYLES.find((s) => s.id === id) || HANDWRITING_STYLES[0];
}

export function getInkById(id: string): InkPreset {
  return INK_PRESETS.find((i) => i.id === id) || INK_PRESETS[0];
}

export function getPaperById(id: string): PaperTexturePreset {
  return PAPER_TEXTURES.find((p) => p.id === id) || PAPER_TEXTURES[0];
}
