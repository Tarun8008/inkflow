/**
 * Converts exact written answers containing numbers, formulas, units, and special characters
 * into natural, unambiguous spoken words so narration reads every character faithfully.
 */
const SYMBOL_MAP: Array<[RegExp, string]> = [
  [/≠/g, ' is not equal to '],
  [/≤/g, ' is less than or equal to '],
  [/≥/g, ' is greater than or equal to '],
  [/≈/g, ' is approximately '],
  [/±/g, ' plus or minus '],
  [/×/g, ' times '],
  [/÷/g, ' divided by '],
  [/√/g, ' square root of '],
  [/∑/g, ' sum of '],
  [/∫/g, ' integral of '],
  [/∞/g, ' infinity '],
  [/⇒/g, ' therefore '],
  [/→/g, ' gives '],
  [/↔/g, ' if and only if '],
  [/∈/g, ' belongs to '],
  [/°/g, ' degrees '],
  [/µ/g, ' micro '],
  [/λ/g, ' lambda '],
  [/β/g, ' beta '],
  [/α/g, ' alpha '],
  [/Δ/g, ' delta '],
  [/δ/g, ' delta '],
  [/θ/g, ' theta '],
  [/π/g, ' pi '],
  [/σ/g, ' sigma '],
  [/ω/g, ' omega '],
  [/Ω/g, ' ohms '],
  [/₹/g, ' rupees '],
  [/€/g, ' euros '],
  [/£/g, ' pounds '],
  [/\$/g, ' dollars '],
  [/%/g, ' percent '],
  [/&/g, ' and '],
  [/@/g, ' at '],
  [/#/g, ' hash '],
  [/\^2\b/g, ' squared '],
  [/\^3\b/g, ' cubed '],
  [/\^/g, ' to the power of '],
  [/=/g, ' equals '],
  [/\+/g, ' plus '],
  [/\*/g, ' times '],
  [/\//g, ' divided by '],
  [/</g, ' less than '],
  [/>/g, ' greater than '],
  [/\|/g, ' vertical bar '],
  [/~/g, ' approximately '],
  [/_/g, ' underscore '],
  [/\[/g, ' open bracket '],
  [/\]/g, ' close bracket '],
  [/\{/g, ' open brace '],
  [/\}/g, ' close brace '],
  [/\(/g, ', open parenthesis '],
  [/\)/g, ' close parenthesis, '],
];

/**
 * Formats written assignment text so TTS / browser speech synthesis reads
 * exact numbers, math operators, Greek letters, and special symbols accurately.
 */
export function formatExactTextForSpeech(rawText: string): string {
  let out = rawText
    .replace(/\r\n/g, '\n')
    // Handle negative numbers clearly before general hyphen replacement
    .replace(/(^|[\s=(,;:])-(\d+(?:\.\d+)?)/g, '$1 minus $2')
    // Handle subtraction between terms
    .replace(/\s-\s/g, ' minus ')
    // Preserve decimal numbers as clear spoken values
    .replace(/(\d+)\.(\d+)/g, '$1 point $2')
    // Handle superscript digits
    .replace(/²/g, ' squared ')
    .replace(/³/g, ' cubed ');

  for (const [pattern, spoken] of SYMBOL_MAP) {
    out = out.replace(pattern, spoken);
  }

  return out
    .replace(/\n+/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim();
}
